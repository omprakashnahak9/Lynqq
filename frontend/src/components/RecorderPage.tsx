import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { apiUrl, socketBaseUrl } from '../lib/api';

interface PeerConnectionState {
  pc: RTCPeerConnection;
  pendingCandidates: RTCIceCandidateInit[];
}

interface SignalMessage {
  from: string;
  description: RTCSessionDescriptionInit | null;
  candidate: RTCIceCandidateInit | null;
}

interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

function pickMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  return (
    candidates.find((type) => {
      try {
        return MediaRecorder.isTypeSupported(type);
      } catch {
        return false;
      }
    }) ?? 'video/webm'
  );
}

/** Linear resample of mono float samples (browser rate, usually 48 kHz -> 16 kHz). */
function downsample(input: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return input;
  const ratio = from / to;
  const length = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const start = Math.round(i * ratio);
    const end = Math.min(input.length, Math.round((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      sum += input[j] ?? 0;
      count += 1;
    }
    output[i] = count > 0 ? sum / count : 0;
  }
  return output;
}

function rootMeanSquare(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const value = samples[i] ?? 0;
    sum += value * value;
  }
  return samples.length > 0 ? Math.sqrt(sum / samples.length) : 0;
}

/** Encodes mono float samples as 16-bit PCM WAV (what Gemini accepts). */
function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, value: string): void => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }
  return new Blob([view], { type: 'audio/wav' });
}

/**
 * Headless recording surface used by the Playwright agent. It joins the room
 * with a recorder-scoped token, composites every participant onto a canvas,
 * mixes their audio, then uploads the WebM when the session ends.
 */
export function RecorderPage() {
  const [status, setStatus] = useState('Starting recorder…');
  const [error, setError] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const token = params.get('token') ?? '';
    const consultationId = params.get('consultationId') ?? '';

    if (!token || !consultationId) {
      setError('Missing recorder credentials.');
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) {
      setError('Canvas is unavailable in this browser.');
      return;
    }

    const socket: Socket = io(`${socketBaseUrl()}/meeting`, {
      auth: { token, kind: 'recorder', consultationId },
      transports: ['websocket', 'polling'],
      // A transient drop must not end the recording: reconnect and keep
      // capturing. Authorisation failures still exhaust the attempts quickly.
      reconnection: true,
      reconnectionAttempts: 8,
      reconnectionDelay: 1000,
      timeout: 20_000,
    });

    const connections = new Map<string, PeerConnectionState>();
    const videos = new Map<string, HTMLVideoElement>();
    const streams = new Map<string, MediaStream>();
    const audioSources = new Map<string, MediaStreamAudioSourceNode>();
    let iceServers: IceServerConfig[] = [{ urls: 'stun:stun.l.google.com:19302' }];

    const audioContext = new AudioContext();
    const audioDestination = audioContext.createMediaStreamDestination();
    let recorder: MediaRecorder | null = null;
    let chunks: Blob[] = [];
    let startedAt = 0;
    let started = false;
    let finished = false;
    let stopTimer: number | null = null;
    let drawHandle = 0;

    // Live notes: the mixed call audio is captured in ~2s windows, encoded as
    // WAV and streamed to the backend's Gemini Live transcription session,
    // which pushes finalized text to both participants' in-room agent overlay.
    const LIVE_CHUNK_SECONDS = 2;
    const LIVE_SAMPLE_RATE = 16_000;
    let liveSource: MediaStreamAudioSourceNode | null = null;
    let liveProcessor: ScriptProcessorNode | null = null;
    let liveGain: GainNode | null = null;
    let liveParts: Float32Array[] = [];
    let liveSamples = 0;
    let liveSending = false;
    let liveStarted = false;

    const flushLiveNotes = async (final = false): Promise<void> => {
      if (!liveStarted) return;
      if (liveSending || liveSamples === 0) return;
      const minimumSamples = audioContext.sampleRate * (final ? 1 : LIVE_CHUNK_SECONDS);
      if (liveSamples < minimumSamples) return;

      const merged = new Float32Array(liveSamples);
      let offset = 0;
      for (const part of liveParts) {
        merged.set(part, offset);
        offset += part.length;
      }
      liveParts = [];
      liveSamples = 0;

      const samples = downsample(merged, audioContext.sampleRate, LIVE_SAMPLE_RATE);
      // Skip silence/noise so the model is never asked to "transcribe" an
      // empty room (which invites hallucinated text).
      if (rootMeanSquare(samples) < 0.004) return;

      liveSending = true;
      try {
        await fetch(apiUrl(`/consultations/${consultationId}/live-notes`), {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'audio/wav',
          },
          body: encodeWav(samples, LIVE_SAMPLE_RATE),
          // Never let one stalled upload grow the local audio buffer.
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        // Best-effort: a dropped excerpt must not affect the recording.
      } finally {
        liveSending = false;
      }
    };

    const startLiveNotes = (): void => {
      if (liveStarted) return;
      liveStarted = true;
      try {
        liveSource = audioContext.createMediaStreamSource(audioDestination.stream);
        liveProcessor = audioContext.createScriptProcessor(4096, 1, 1);
        // ScriptProcessor only fires while connected; route it through a muted
        // gain so the meeting audio is not played back twice.
        liveGain = audioContext.createGain();
        liveGain.gain.value = 0;
        liveSource.connect(liveProcessor);
        liveProcessor.connect(liveGain);
        liveGain.connect(audioContext.destination);
        liveProcessor.onaudioprocess = (event) => {
          if (finished) return;
          const channel = event.inputBuffer.getChannelData(0);
          liveParts.push(new Float32Array(channel));
          liveSamples += channel.length;
          if (liveSamples >= audioContext.sampleRate * LIVE_CHUNK_SECONDS) {
            void flushLiveNotes();
          }
        };
      } catch {
        liveStarted = false;
      }
    };

    const stopLiveNotes = (): void => {
      void flushLiveNotes(true);
      if (liveProcessor) {
        liveProcessor.onaudioprocess = null;
        liveProcessor.disconnect();
        liveProcessor = null;
      }
      liveSource?.disconnect();
      liveSource = null;
      liveGain?.disconnect();
      liveGain = null;
    };

    const markDone = (): void => {
      (window as unknown as { __LYNQQ_RECORDER_DONE__?: boolean }).__LYNQQ_RECORDER_DONE__ =
        true;
    };

    const finish = (reason: string): void => {
      if (finished) return;
      finished = true;
      setStatus(`Finishing (${reason})…`);
      // Flush the last partial excerpt before tearing the room down so the
      // final words still reach the notes email.
      stopLiveNotes();
      connections.forEach(({ pc }) => pc.close());
      connections.clear();
      socket.emit('recorder-finished');

      if (recorder && recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        markDone();
      }
    };

    const upload = async (blob: Blob): Promise<void> => {
      if (blob.size === 0) {
        setError('The recorder produced an empty file.');
        markDone();
        return;
      }
      setStatus('Uploading the session recording…');
      const durationSeconds = startedAt > 0 ? Math.round((Date.now() - startedAt) / 1000) : 0;
      // Strip codec parameters ("video/webm;codecs=vp9,opus" -> "video/webm"):
      // the bare media type is what the upload filter and storage expect, and
      // the container is unchanged.
      const mediaType = (blob.type || 'video/webm').split(';')[0].trim().toLowerCase();
      const uploadBlob = new Blob([blob], { type: mediaType });

      const attemptUpload = async (): Promise<void> => {
        const form = new FormData();
        form.append('recording', uploadBlob, `${consultationId}.webm`);
        form.append('durationSeconds', String(durationSeconds));
        form.append('mimeType', mediaType);
        const response = await fetch(apiUrl(`/consultations/${consultationId}/recording`), {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
        if (!response.ok) {
          const text = await response.text().catch(() => '');
          throw new Error(
            `Upload failed (${response.status})${text ? `: ${text.slice(0, 200)}` : ''}`,
          );
        }
      };

      try {
        try {
          await attemptUpload();
        } catch {
          // One retry absorbs a transient network/server hiccup.
          await new Promise((resolve) => window.setTimeout(resolve, 2000));
          await attemptUpload();
        }
        setStatus('Recording saved.');
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Recording upload failed.');
      } finally {
        markDone();
        socket.disconnect();
        window.setTimeout(() => window.close(), 500);
      }
    };

    const startRecorder = (): void => {
      if (started) return;
      started = true;
      startedAt = Date.now();

      void audioContext.resume().catch(() => undefined);

      const canvasStream = canvas.captureStream(25);
      const videoTrack = canvasStream.getVideoTracks()[0];
      const audioTrack = audioDestination.stream.getAudioTracks()[0];
      if (!videoTrack) {
        setError('Could not capture the recording surface.');
        finish('capture-failed');
        return;
      }

      const combined = new MediaStream(
        audioTrack ? [videoTrack, audioTrack] : [videoTrack],
      );
      const mimeType = pickMimeType();
      try {
        recorder = new MediaRecorder(combined, {
          mimeType,
          videoBitsPerSecond: 2_500_000,
          audioBitsPerSecond: 128_000,
        });
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'MediaRecorder is unavailable.');
        finish('recorder-failed');
        return;
      }

      chunks = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: recorder?.mimeType || mimeType });
        void upload(blob);
      };
      recorder.start(1000);
      setStatus('Recording');
      startLiveNotes();
      socket.emit('recorder-ready');
    };

    const scheduleStart = (): void => {
      if (started || stopTimer !== null) return;
      stopTimer = window.setTimeout(() => {
        stopTimer = null;
        startRecorder();
      }, 1500);
    };

    const connectAudio = (peerId: string, stream: MediaStream): void => {
      if (audioSources.has(peerId) || stream.getAudioTracks().length === 0) return;
      try {
        const source = audioContext.createMediaStreamSource(stream);
        source.connect(audioDestination);
        audioSources.set(peerId, source);
      } catch {
        // A stream without usable audio is normal while a participant joins.
      }
    };

    const ensurePeer = (peerId: string): PeerConnectionState => {
      const existing = connections.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers });
      const entry: PeerConnectionState = { pc, pendingCandidates: [] };
      connections.set(peerId, entry);

      pc.addTransceiver('audio', { direction: 'recvonly' });
      pc.addTransceiver('video', { direction: 'recvonly' });

      pc.onicecandidate = (event) => {
        if (event.candidate) socket.emit('signal', { to: peerId, candidate: event.candidate });
      };
      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (!stream) return;
        streams.set(peerId, stream);
        connectAudio(peerId, stream);

        let video = videos.get(peerId);
        if (!video) {
          video = document.createElement('video');
          video.autoplay = true;
          video.muted = true;
          video.playsInline = true;
          video.style.position = 'fixed';
          video.style.left = '-9999px';
          video.style.width = '320px';
          video.style.height = '180px';
          document.body.appendChild(video);
          videos.set(peerId, video);
        }
        if (video.srcObject !== stream) {
          video.srcObject = stream;
          void video.play().catch(() => undefined);
        }
        scheduleStart();
      };

      return entry;
    };

    const makeOffer = async (peerId: string): Promise<void> => {
      const entry = ensurePeer(peerId);
      try {
        const offer = await entry.pc.createOffer();
        await entry.pc.setLocalDescription(offer);
        socket.emit('signal', { to: peerId, description: offer });
      } catch (caught) {
        console.warn('recorder offer failed', (caught instanceof Error ? caught.message : String(caught)));
      }
    };

    const closePeer = (peerId: string): void => {
      const entry = connections.get(peerId);
      if (entry) {
        entry.pc.close();
        connections.delete(peerId);
      }
      const video = videos.get(peerId);
      if (video) {
        video.remove();
        videos.delete(peerId);
      }
      const source = audioSources.get(peerId);
      if (source) {
        source.disconnect();
        audioSources.delete(peerId);
      }
      streams.delete(peerId);
    };

    socket.on('connect', () => {
      setStatus('Recorder connected');
      setError('');
    });
    socket.on('connect_error', (socketError) => {
      // Keep trying; the room may still be waking up on a cold start.
      setStatus('Recorder reconnecting…');
      setError(socketError.message || 'Recorder could not join the room.');
    });
    socket.io.on('reconnect_failed', () => finish('connect-error'));
    socket.on('ice-servers', ({ iceServers: servers }: { iceServers: IceServerConfig[] }) => {
      if (Array.isArray(servers) && servers.length > 0) iceServers = servers;
    });
    socket.on('peers', ({ peers }: { peers: Array<{ socketId: string; kind: string }> }) => {
      for (const peer of peers) {
        if (peer.kind === 'user') void makeOffer(peer.socketId);
      }
    });
    socket.on('peer-left', ({ socketId }: { socketId: string }) => closePeer(socketId));
    socket.on('stop-recording', () => finish('session-ended'));
    socket.on('disconnect', (reason) => {
      if (socket.active) {
        // Socket.IO is already retrying; keep the recorder alive.
        setStatus('Recorder reconnecting…');
        return;
      }
      finish(reason === 'io server disconnect' ? 'session-ended' : 'disconnected');
    });
    socket.on('signal', async (message: SignalMessage) => {
      const entry = ensurePeer(message.from);
      try {
        if (message.description) {
          await entry.pc.setRemoteDescription(message.description);
          for (const candidate of entry.pendingCandidates.splice(0)) {
            await entry.pc.addIceCandidate(candidate).catch(() => undefined);
          }
          if (message.description.type === 'offer') {
            const answer = await entry.pc.createAnswer();
            await entry.pc.setLocalDescription(answer);
            socket.emit('signal', { to: message.from, description: answer });
          }
        }
        if (message.candidate) {
          if (entry.pc.remoteDescription) {
            await entry.pc.addIceCandidate(message.candidate).catch(() => undefined);
          } else {
            entry.pendingCandidates.push(message.candidate);
          }
        }
      } catch (caught) {
        console.warn('recorder signal failed', (caught instanceof Error ? caught.message : String(caught)));
      }
    });

    const draw = (): void => {
      context.fillStyle = '#030408';
      context.fillRect(0, 0, canvas.width, canvas.height);

      const visible = [...videos.entries()].filter(
        ([, video]) => video.readyState >= 2 && video.videoWidth > 0,
      );
      const count = visible.length;
      const columns = count > 1 ? 2 : 1;
      const rows = Math.max(1, Math.ceil(count / columns));
      const cellWidth = canvas.width / columns;
      const cellHeight = canvas.height / rows;

      visible.forEach(([peerId, video], index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        const x = column * cellWidth;
        const y = row * cellHeight;

        const scale = Math.min(cellWidth / video.videoWidth, cellHeight / video.videoHeight);
        const drawWidth = video.videoWidth * scale;
        const drawHeight = video.videoHeight * scale;
        context.drawImage(
          video,
          x + (cellWidth - drawWidth) / 2,
          y + (cellHeight - drawHeight) / 2,
          drawWidth,
          drawHeight,
        );

        context.fillStyle = 'rgba(0,0,0,0.55)';
        context.fillRect(x + 12, y + cellHeight - 34, 130, 22);
        context.fillStyle = '#ffffff';
        context.font = '12px sans-serif';
        context.fillText(peerId.slice(-8), x + 20, y + cellHeight - 18);
      });

      context.fillStyle = 'rgba(255,255,255,0.35)';
      context.font = '12px sans-serif';
      context.fillText(
        `LYNQQ secure recording · ${new Date().toISOString()}`,
        16,
        canvas.height - 16,
      );

      drawHandle = window.requestAnimationFrame(draw);
    };
    draw();

    const safety = window.setTimeout(() => finish('maximum-duration'), 2 * 60 * 60 * 1000);

    return () => {
      window.clearTimeout(safety);
      if (stopTimer !== null) window.clearTimeout(stopTimer);
      window.cancelAnimationFrame(drawHandle);
      stopLiveNotes();
      socket.disconnect();
      connections.forEach(({ pc }) => pc.close());
      videos.forEach((video) => video.remove());
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      void audioContext.close().catch(() => undefined);
    };
    // The page is a single-shot recorder; rerunning it for every render would
    // tear down the live peer connections.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-[#030408] p-6 text-white">
      <canvas
        ref={canvasRef}
        width={1280}
        height={720}
        className="w-full max-w-3xl rounded-2xl border border-white/10 bg-black"
      />
      <p className="text-sm text-white/70">{status}</p>
      {error && <p className="max-w-xl text-center text-xs text-rose-300">{error}</p>}
    </div>
  );
}
