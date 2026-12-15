/**
 * Client-side recording agent.
 *
 * Replaces the headless-Chromium bot: the mentor's own browser composites the
 * call onto a canvas, mixes audio and (a) uploads MediaRecorder chunks to the
 * backend every ~10s so a closed tab loses at most the last slice, and
 * (b) streams ~2s WAV excerpts for Gemini Live transcription (agent notes).
 * No server-side browser is involved.
 */

export interface ClientCaptureHandle {
  /** Stops capture, flushes the final chunk/excerpt. Resolves with duration. */
  stop: () => Promise<{ durationSeconds: number; mimeType: string }>;
}

export interface ClientCaptureOptions {
  /** Supplies the current local + remote streams; polled for new peers. */
  getStreams: () => MediaStream[];
  onChunk: (chunk: Blob) => void;
  onLiveNote: (wav: Blob) => void;
  onReady?: () => void;
  onError?: (message: string) => void;
}

const LIVE_CHUNK_SECONDS = 2;
const LIVE_SAMPLE_RATE = 16_000;
// 5s slices (~0.8 MB each at the balanced bitrate): smaller requests
// survive slow phone uplinks / cold Render responses far better than
// 10s ones — a single timed-out 10s chunk previously failed whole
// recordings by leaving a gap in the staged file.
const RECORDING_CHUNK_MS = 5_000;

function pickMimeType(): string {
  // MP4 last-resort: Safari (iPhone/iPad) MediaRecorder has no WebM at all,
  // and passing an unsupported mimeType throws — MP4 at least records.
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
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
    sum += samples[i] ?? 0;
  }
  return samples.length > 0 ? Math.sqrt(sum / samples.length) : 0;
}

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
  view.setUint16(20, 1, true);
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

export function startClientCapture(options: ClientCaptureOptions): ClientCaptureHandle | null {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const context = canvas.getContext('2d');
  if (!context) {
    options.onError?.('Canvas is unavailable in this browser.');
    return null;
  }
  if (typeof MediaRecorder === 'undefined') {
    options.onError?.('MediaRecorder is unavailable in this browser.');
    return null;
  }

  const audioContext = new AudioContext();
  const audioDestination = audioContext.createMediaStreamDestination();
  const videos = new Map<string, HTMLVideoElement>();
  const videoByStream = new Map<MediaStream, HTMLVideoElement>();
  const audioSources = new Map<string, MediaStreamAudioSourceNode>();
  let recorder: MediaRecorder | null = null;
  let mimeType = 'video/webm';
  let startedAt = 0;
  let stopped = false;
  let drawHandle = 0;
  let stopResolve: ((value: { durationSeconds: number; mimeType: string }) => void) | null = null;

  // --- live notes (mixed audio -> 2s WAV excerpts) ---
  let liveSource: MediaStreamAudioSourceNode | null = null;
  let liveProcessor: ScriptProcessorNode | null = null;
  let liveGain: GainNode | null = null;
  let liveParts: Float32Array[] = [];
  let liveSamples = 0;

  const flushLiveNotes = (final = false): void => {
    if (liveSamples === 0) return;
    const minimum = audioContext.sampleRate * (final ? 1 : LIVE_CHUNK_SECONDS);
    if (liveSamples < minimum) return;
    const merged = new Float32Array(liveSamples);
    let offset = 0;
    for (const part of liveParts) {
      merged.set(part, offset);
      offset += part.length;
    }
    liveParts = [];
    liveSamples = 0;
    const samples = downsample(merged, audioContext.sampleRate, LIVE_SAMPLE_RATE);
    const rms = rootMeanSquare(samples);
    if (rms < 0.003) return;
    // Automatic gain: lift quiet/distant speech toward a healthy level so
    // the transcription model hears it clearly (Wispr-Flow-style levelling),
    // capped by the loudest peak to avoid clipping.
    if (rms < 0.08) {
      let peak = 0;
      for (let i = 0; i < samples.length; i += 1) {
        peak = Math.max(peak, Math.abs(samples[i] ?? 0));
      }
      const gain = Math.min(0.08 / rms, peak > 0 ? 0.9 / peak : 1);
      if (gain > 1) {
        for (let i = 0; i < samples.length; i += 1) {
          samples[i] = Math.max(-1, Math.min(1, (samples[i] ?? 0) * gain));
        }
      }
    }
    options.onLiveNote(encodeWav(samples, LIVE_SAMPLE_RATE));
  };

  // An AudioContext created without a user gesture starts suspended, which
  // silently starves both the recorder mix and the live-notes processor.
  // Resume on the first interactions and keep retrying until it runs.
  const resumeAudio = (): void => {
    if (audioContext.state !== 'running') {
      void audioContext.resume().catch(() => undefined);
    }
  };
  const resumeTimer = window.setInterval(resumeAudio, 2000);
  const resumeOnGesture = (): void => resumeAudio();
  window.addEventListener('pointerdown', resumeOnGesture);
  window.addEventListener('keydown', resumeOnGesture);

  const startLiveNotes = (): void => {
    try {
      resumeAudio();
      liveSource = audioContext.createMediaStreamSource(audioDestination.stream);
      liveProcessor = audioContext.createScriptProcessor(4096, 1, 1);
      liveGain = audioContext.createGain();
      liveGain.gain.value = 0;
      liveSource.connect(liveProcessor);
      liveProcessor.connect(liveGain);
      liveGain.connect(audioContext.destination);
      liveProcessor.onaudioprocess = (event) => {
        if (stopped) return;
        const channel = event.inputBuffer.getChannelData(0);
        liveParts.push(new Float32Array(channel));
        liveSamples += channel.length;
        if (liveSamples >= audioContext.sampleRate * LIVE_CHUNK_SECONDS) {
          flushLiveNotes();
        }
      };
    } catch {
      // Live notes are best-effort; recording continues without them.
    }
  };

  const discoverStreams = (): void => {
    for (const stream of options.getStreams()) {
      if (!videoByStream.has(stream) && stream.getVideoTracks().length > 0) {
        const video = document.createElement('video');
        video.autoplay = true;
        video.muted = true;
        video.playsInline = true;
        video.style.cssText = 'position:fixed;left:-9999px;width:320px;height:180px';
        video.srcObject = stream;
        document.body.appendChild(video);
        void video.play().catch(() => undefined);
        videoByStream.set(stream, video);
        videos.set(stream.id, video);
      }
      for (const track of stream.getAudioTracks()) {
        if (audioSources.has(track.id)) continue;
        try {
          const source = audioContext.createMediaStreamSource(new MediaStream([track]));
          // Voice cleanup chain per participant: high-pass cuts rumble/room
          // noise, compressor evens out loud/quiet moments, makeup gain
          // lifts soft speech. This feeds BOTH the recording mix and the
          // live-notes stream, so the agent hears like a dictation app.
          const highpass = audioContext.createBiquadFilter();
          highpass.type = 'highpass';
          highpass.frequency.value = 90;
          const compressor = audioContext.createDynamicsCompressor();
          compressor.threshold.value = -32;
          compressor.knee.value = 24;
          compressor.ratio.value = 6;
          compressor.attack.value = 0.004;
          compressor.release.value = 0.18;
          const makeup = audioContext.createGain();
          makeup.gain.value = 1.6;
          source.connect(highpass);
          highpass.connect(compressor);
          compressor.connect(makeup);
          makeup.connect(audioDestination);
          audioSources.set(track.id, source);
        } catch {
          // Audio track not usable in this context; keep recording video.
        }
      }
    }
  };

  const draw = (): void => {
    context.fillStyle = '#030408';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const visible = [...videos.values()].filter((v) => v.readyState >= 2 && v.videoWidth > 0);
    const count = visible.length;
    const columns = count > 1 ? 2 : 1;
    const rows = Math.max(1, Math.ceil(count / columns));
    const cellWidth = canvas.width / columns;
    const cellHeight = canvas.height / rows;
    visible.forEach((video, index) => {
      const x = (index % columns) * cellWidth;
      const y = Math.floor(index / columns) * cellHeight;
      const scale = Math.min(cellWidth / video.videoWidth, cellHeight / video.videoHeight);
      const w = video.videoWidth * scale;
      const h = video.videoHeight * scale;
      context.drawImage(video, x + (cellWidth - w) / 2, y + (cellHeight - h) / 2, w, h);
    });
    if (!stopped) drawHandle = window.requestAnimationFrame(draw);
  };

  const startRecorder = (): void => {
    discoverStreams();
    const canvasStream = canvas.captureStream(25);
    const videoTrack = canvasStream.getVideoTracks()[0];
    const audioTrack = audioDestination.stream.getAudioTracks()[0];
    if (!videoTrack) {
      options.onError?.('Could not capture the recording surface.');
      return;
    }
    mimeType = pickMimeType();
    try {
      recorder = new MediaRecorder(new MediaStream(audioTrack ? [videoTrack, audioTrack] : [videoTrack]), {
        mimeType,
        // Balanced profile: 720p talking-head video at 1.2 Mbps and
        // 64 kbps speech audio ≈ 9 MB/min (was ~20 MB/min at 2.5 Mbps/128k),
        // which roughly halves upload time without hurting intelligibility.
        videoBitsPerSecond: 1_200_000,
        audioBitsPerSecond: 64_000,
      });
    } catch (caught) {
      options.onError?.(caught instanceof Error ? caught.message : 'MediaRecorder is unavailable.');
      return;
    }
    startedAt = Date.now();
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) options.onChunk(event.data);
    };
    recorder.onstop = () => {
      const durationSeconds = startedAt > 0 ? Math.round((Date.now() - startedAt) / 1000) : 0;
      stopResolve?.({ durationSeconds, mimeType: mimeType.split(';')[0] ?? 'video/webm' });
      stopResolve = null;
    };
    recorder.start(RECORDING_CHUNK_MS);
    startLiveNotes();
    options.onReady?.();
  };

  draw();
  const discoverTimer = window.setInterval(discoverStreams, 1000);
  startRecorder();

  return {
    stop: () =>
      new Promise((resolve) => {
        if (stopped) {
          resolve({ durationSeconds: 0, mimeType });
          return;
        }
        stopped = true;
        stopResolve = resolve;
        window.clearInterval(resumeTimer);
        window.removeEventListener('pointerdown', resumeOnGesture);
        window.removeEventListener('keydown', resumeOnGesture);
        window.clearInterval(discoverTimer);
        flushLiveNotes(true);
        if (liveProcessor) {
          liveProcessor.onaudioprocess = null;
          liveProcessor.disconnect();
          liveProcessor = null;
        }
        liveSource?.disconnect();
        liveSource = null;
        liveGain?.disconnect();
        liveGain = null;
        window.cancelAnimationFrame(drawHandle);
        if (recorder && recorder.state !== 'inactive') {
          recorder.stop();
        } else {
          resolve({
            durationSeconds: startedAt > 0 ? Math.round((Date.now() - startedAt) / 1000) : 0,
            mimeType: mimeType.split(';')[0] ?? 'video/webm',
          });
        }
        videos.forEach((video) => video.remove());
        audioSources.forEach((source) => source.disconnect());
        void audioContext.close().catch(() => undefined);
        // Safety: never leave the caller waiting on a stuck MediaRecorder.
        window.setTimeout(() => {
          if (stopResolve) {
            stopResolve({
              durationSeconds: startedAt > 0 ? Math.round((Date.now() - startedAt) / 1000) : 0,
              mimeType: mimeType.split(';')[0] ?? 'video/webm',
            });
            stopResolve = null;
          }
        }, 5000);
      }),
  };
}
