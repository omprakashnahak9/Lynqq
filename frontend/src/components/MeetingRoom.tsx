import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { apiUrl, getAccessToken, refreshSession, socketBaseUrl } from '../lib/api';
import { startClientCapture, type ClientCaptureHandle } from '../lib/clientCapture';
import {
  consultationStatusLabel,
  endConsultation,
  fetchSessionFeedback,
  getConsultation,
  joinConsultation,
  type Consultation,
  type IceServerConfig,
} from '../lib/consultations';
import { SessionFeedbackForm } from './SessionFeedbackForm';
import { Mic, MicOff, PhoneOff, ShieldCheck, Video, VideoOff, NotebookPen, ChevronDown, ChevronUp, Check, Clock, Loader2, X } from 'lucide-react';

interface MeetingRoomProps {
  consultation: Consultation;
  userId: string;
  userName: string;
  isMentor: boolean;
  onClose: () => void;
  onEnded?: (consultation: Consultation) => void;
}

interface PeerInfo {
  socketId: string;
  kind: 'user' | 'recorder';
  name: string;
}

interface SignalMessage {
  from: string;
  description: RTCSessionDescriptionInit | null;
  candidate: RTCIceCandidateInit | null;
}

interface PeerConnectionState {
  pc: RTCPeerConnection;
  pendingCandidates: RTCIceCandidateInit[];
}

interface AgentNote {
  at: string;
  text: string;
}

const FALLBACK_ICE: IceServerConfig[] = [{ urls: 'stun:stun.l.google.com:19302' }];

/**
 * Remote video that attaches its stream exactly once per stream object.
 * Inline ref callbacks re-run on every render (clock/billing updates) and
 * reassigning srcObject restarts playback — visible as flicker.
 */
function RemoteVideo({ stream }: { stream: MediaStream }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const element = videoRef.current;
    if (element && element.srcObject !== stream) {
      element.srcObject = stream;
      void element.play().catch(() => undefined);
    }
  }, [stream]);

  return <video ref={videoRef} autoPlay playsInline className="h-full w-full object-cover" />;
}

/**
 * Fetch with the current access token, refreshing once on 401. Raw capture
 * uploads (chunks/finalize/live notes) bypass the api client's automatic
 * refresh, so a call longer than the access-token TTL would otherwise lose
 * its recording at finalize time.
 */
async function captureFetch(url: string, init: RequestInit): Promise<Response> {
  const withToken = (token: string | null): RequestInit => ({
    ...init,
    headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${token ?? ''}` },
  });
  let response = await fetch(url, withToken(getAccessToken()));
  if (response.status === 401) {
    const session = await refreshSession().catch(() => null);
    if (session?.accessToken) {
      response = await fetch(url, withToken(session.accessToken));
    }
  }
  return response;
}

export function MeetingRoom({
  consultation: initialConsultation,
  userId,
  userName,
  isMentor,
  onClose,
  onEnded,
}: MeetingRoomProps) {
  const [consultation, setConsultation] = useState(initialConsultation);
  const [status, setStatus] = useState<'connecting' | 'live' | 'ended' | 'error'>('connecting');
  const [error, setError] = useState('');
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [recordingState, setRecordingState] = useState<string>(
    initialConsultation.recording.status,
  );
  const [recordingError, setRecordingError] = useState<string | null>(
    initialConsultation.recording.error ?? null,
  );
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [blackout, setBlackout] = useState(false);
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString());
  const [nowTs, setNowTs] = useState(() => Date.now());
  const liveSinceRef = useRef<number | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (status === 'live' && liveSinceRef.current === null) {
      liveSinceRef.current = Date.now();
    }
  }, [status]);

  const [meetingStartedAt, setMeetingStartedAt] = useState<string | null>(
    initialConsultation.startedAt ?? null,
  );
  const meetingStartedAtFetchedRef = useRef(false);
  const meetingAnchorMs = meetingStartedAt
    ? new Date(meetingStartedAt).getTime()
    : consultation.startedAt
      ? new Date(consultation.startedAt).getTime()
      : (liveSinceRef.current ?? nowTs);
  const elapsedSeconds = Math.max(0, Math.floor((nowTs - meetingAnchorMs) / 1000));
  const elapsedLabel = `${Math.floor(elapsedSeconds / 3600)}:${String(
    Math.floor((elapsedSeconds % 3600) / 60),
  ).padStart(2, '0')}:${String(elapsedSeconds % 60).padStart(2, '0')}`;
  const [billing, setBilling] = useState({
    billedMinutes: initialConsultation.billedMinutes,
    charge: initialConsultation.charge,
    ratePerMinute: initialConsultation.ratePerMinute,
  });
  const [endedReason, setEndedReason] = useState<string>('');
  const [demoClipStatus, setDemoClipStatus] = useState<string>(
    initialConsultation.recording.demoClipStatus ?? 'none',
  );
  const [demoClipError, setDemoClipError] = useState<string | null>(
    initialConsultation.recording.demoClipError ?? null,
  );
  // Member's compulsory feedback gates the Close button on the ended overlay.
  const [feedbackDone, setFeedbackDone] = useState<boolean>(
    Boolean(initialConsultation.feedbackSubmitted),
  );
  // Live notes the recording agent streams into the room. Both participants
  // see the same overlay, updating without a refresh.
  const [agentNotes, setAgentNotes] = useState<AgentNote[]>(
    initialConsultation.recording.notes ?? [],
  );
  const [agentPresent, setAgentPresent] = useState(false);
  const [captureActive, setCaptureActive] = useState(false);
  const [showNotes, setShowNotes] = useState(true);
  // Client-side capture agent (mentor browser): replaces the headless bot.
  const captureRef = useRef<ClientCaptureHandle | null>(null);
  const captureFinalizedRef = useRef(false);
  const chunkUploadChainRef = useRef<Promise<unknown>>(Promise.resolve());

  const socketRef = useRef<Socket | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const connectionsRef = useRef<Map<string, PeerConnectionState>>(new Map());
  // One stable MediaStream object per peer: ontrack fires per track, and
  // swapping in a fresh stream object each time re-attaches (and flickers)
  // the remote video. Tracks are merged into this object instead.
  const remoteStreamObjsRef = useRef<Map<string, MediaStream>>(new Map());
  const iceRef = useRef<IceServerConfig[]>(FALLBACK_ICE);
  const startedRef = useRef(false);
  const recorderIdsRef = useRef<Set<string>>(new Set());
  const notesEndRef = useRef<HTMLDivElement | null>(null);

  // Lock background scroll while the meeting room is open.
  useEffect(() => {
    const previousBodyOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
    };
  }, []);

  const cleanup = useCallback(() => {
    // Stop client capture first and finalize the recording upload in the
    // background (chunks are already on the server; this ships the rest).
    const capture = captureRef.current;
    if (capture && !captureFinalizedRef.current) {
      captureFinalizedRef.current = true;
      captureRef.current = null;
      const consultationId = initialConsultation.id;
      void capture
        .stop()
        .then(async ({ durationSeconds, mimeType }) => {
          await chunkUploadChainRef.current.catch(() => undefined);
          await captureFetch(apiUrl(`/consultations/${consultationId}/recording/finalize`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ durationSeconds, mimeType }),
            signal: AbortSignal.timeout(120_000),
          }).catch(() => undefined);
        })
        .catch(() => undefined);
    }
    connectionsRef.current.forEach(({ pc }) => pc.close());
    connectionsRef.current.clear();
    remoteStreamObjsRef.current.clear();
    socketRef.current?.disconnect();
    socketRef.current = null;
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
  }, []);

  // Stable identity: an inline ref callback changes every render, making
  // React detach/reattach the node and restart the local preview (flicker).
  const localVideoRefCallback = useCallback((element: HTMLVideoElement | null) => {
    localVideoRef.current = element;
    if (element && localStreamRef.current && element.srcObject !== localStreamRef.current) {
      element.srcObject = localStreamRef.current;
    }
  }, []);

  const attachLocalStream = useCallback((stream: MediaStream) => {
    localStreamRef.current = stream;
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }
  }, []);

  const closePeer = useCallback((socketId: string) => {
    const entry = connectionsRef.current.get(socketId);
    if (entry) {
      entry.pc.close();
      connectionsRef.current.delete(socketId);
    }
    remoteStreamObjsRef.current.delete(socketId);
    setRemoteStreams((current) => {
      if (!(socketId in current)) return current;
      const next = { ...current };
      delete next[socketId];
      return next;
    });
    setPeers((current) => current.filter((peer) => peer.socketId !== socketId));
  }, []);

  const ensurePeer = useCallback(
    (peerId: string): PeerConnectionState => {
      const existing = connectionsRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceRef.current });
      const entry: PeerConnectionState = { pc, pendingCandidates: [] };
      connectionsRef.current.set(peerId, entry);

      localStreamRef.current?.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socketRef.current?.emit('signal', { to: peerId, candidate: event.candidate });
        }
      };
      pc.ontrack = (event) => {
        let stream = remoteStreamObjsRef.current.get(peerId);
        if (!stream) {
          stream = new MediaStream();
          remoteStreamObjsRef.current.set(peerId, stream);
          setRemoteStreams((current) => ({ ...current, [peerId]: stream! }));
        }
        if (!stream.getTracks().includes(event.track)) {
          stream.addTrack(event.track);
        }
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeer(peerId);
        }
      };

      return entry;
    },
    [closePeer],
  );

  const makeOffer = useCallback(
    async (peerId: string) => {
      const entry = ensurePeer(peerId);
      try {
        const offer = await entry.pc.createOffer();
        await entry.pc.setLocalDescription(offer);
        socketRef.current?.emit('signal', { to: peerId, description: offer });
      } catch (caught) {
        console.warn('Could not create WebRTC offer', (caught instanceof Error ? caught.message : String(caught)));
      }
    },
    [ensurePeer],
  );

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    let cancelled = false;

    const run = async () => {
      try {
        const joined = await joinConsultation(initialConsultation.id);
        if (cancelled) return;
        iceRef.current = joined.iceServers.length > 0 ? joined.iceServers : FALLBACK_ICE;
        setConsultation(joined.consultation);
        setRecordingState(joined.consultation.recording.status);
        setRecordingError(joined.consultation.recording.error ?? null);
        setAgentNotes(joined.consultation.recording.notes ?? []);

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 24, max: 30 },
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        attachLocalStream(stream);

        const token = getAccessToken();
        if (!token) throw new Error('Your session expired. Please sign in again.');

        const socket = io(`${socketBaseUrl()}/meeting`, {
          auth: { token, kind: 'user', consultationId: initialConsultation.id },
          transports: ['websocket', 'polling'],
          reconnectionAttempts: 3,
          timeout: 15_000,
        });
        socketRef.current = socket;

        socket.on('connect', () => setStatus('live'));
        socket.on('connect_error', (socketError) => {
          setError(socketError.message || 'Could not join the meeting room.');
          setStatus('error');
        });

        socket.on('peers', ({ peers: list }: { peers: PeerInfo[] }) => {
          setPeers(list.filter((peer) => peer.kind === 'user'));
          const recorderIds = list
            .filter((peer) => peer.kind === 'recorder')
            .map((peer) => peer.socketId);
          recorderIdsRef.current = new Set(recorderIds);
          setAgentPresent(recorderIds.length > 0);
          for (const peer of list) {
            void makeOffer(peer.socketId);
          }
        });

        socket.on('peer-joined', (peer: PeerInfo) => {
          if (peer.kind === 'recorder') {
            recorderIdsRef.current.add(peer.socketId);
            setAgentPresent(true);
            return;
          }
          if (peer.kind === 'user') {
            setPeers((current) =>
              current.some((item) => item.socketId === peer.socketId)
                ? current
                : [...current, peer],
            );
          }
        });

        socket.on('peer-left', ({ socketId }: { socketId: string }) => {
          if (recorderIdsRef.current.delete(socketId)) {
            setAgentPresent(recorderIdsRef.current.size > 0);
          }
          closePeer(socketId);
        });

        socket.on('agent-note', (note: AgentNote) => {
          if (!note || typeof note.text !== 'string' || !note.text.trim()) return;
          setAgentNotes((current) => {
            const existingIndex = current.findIndex((item) => item.at === note.at);
            if (existingIndex >= 0) {
              // Coalesced update from the backend: replace that note's text
              // in place instead of appending a fragment.
              if (current[existingIndex].text === note.text) return current;
              const next = [...current];
              next[existingIndex] = { at: note.at, text: note.text };
              return next;
            }
            return [...current, { at: note.at, text: note.text }].slice(-400);
          });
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
            console.warn('WebRTC signal failed', (caught instanceof Error ? caught.message : String(caught)));
          }
        });

        socket.on(
          'recording-state',
          ({ status: recordingStatus, reason }: { status: string; reason?: string | null }) => {
            setRecordingState(recordingStatus);
            setRecordingError(reason ?? null);
          },
        );

        socket.on(
          'billing-update',
          (payload: { billedMinutes: number; charge: number; ratePerMinute: number }) => {
            setBilling(payload);
            // First billing tick means the member joined and billing started:
            // refresh the timer anchor from the server so elapsed time and
            // billed minutes stay perfectly in step on both screens.
            if (!meetingStartedAtFetchedRef.current) {
              meetingStartedAtFetchedRef.current = true;
              void getConsultation(initialConsultation.id)
                .then((fresh) => {
                  if (fresh.startedAt) setMeetingStartedAt(fresh.startedAt);
                })
                .catch(() => undefined);
            }
          },
        );

        socket.on('meeting-ended', ({ reason }: { reason?: string } = {}) => {
          setEndedReason(reason ?? '');
          // The session is over; the recorder is now saving/uploading its file.
          setRecordingState((current) =>
            current === 'ready' || current === 'failed' ? current : 'processing',
          );
          setStatus('ended');
          cleanup();
        });

        socket.on('disconnect', () => {
          if (!cancelled) setStatus((current) => (current === 'ended' ? current : 'error'));
        });
      } catch (caught) {
        if (cancelled) return;
        setError(
          caught instanceof Error
            ? caught.message
            : 'Could not start the meeting. Check your camera and microphone permissions.',
        );
        setStatus('error');
      }
    };

    void run();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [attachLocalStream, cleanup, closePeer, ensurePeer, initialConsultation.id, makeOffer]);

  // Client-side capture agent: the mentor's browser records the composite and
  // streams live-note excerpts. No headless bot joins the room any more.
  useEffect(() => {
    if (!isMentor || status !== 'live' || captureRef.current || captureFinalizedRef.current) {
      return;
    }
    if (!localStreamRef.current) return;
    const consultationId = initialConsultation.id;
    const handle = startClientCapture({
      getStreams: () =>
        [localStreamRef.current, ...remoteStreamObjsRef.current.values()].filter(
          (stream): stream is MediaStream => Boolean(stream),
        ),
      onChunk: (chunk) => {
        chunkUploadChainRef.current = chunkUploadChainRef.current
          .catch(() => undefined)
          .then(async () => {
            await captureFetch(apiUrl(`/consultations/${consultationId}/recording/chunk`), {
              method: 'POST',
              headers: { 'Content-Type': (chunk.type || 'video/webm').split(';')[0] },
              body: chunk,
              signal: AbortSignal.timeout(30_000),
            }).catch(() => undefined);
          });
      },
      onLiveNote: (wav) => {
        void captureFetch(apiUrl(`/consultations/${consultationId}/live-notes/client`), {
          method: 'POST',
          headers: { 'Content-Type': 'audio/wav' },
          body: wav,
          signal: AbortSignal.timeout(10_000),
        }).catch(() => undefined);
      },
      onReady: () => setCaptureActive(true),
      onError: (message) => {
        setCaptureActive(false);
        setRecordingError(message);
      },
    });
    captureRef.current = handle;
    if (!handle) setCaptureActive(false);
  }, [isMentor, status, initialConsultation.id]);

  // Deterrence: hide the call the moment the tab loses focus, so casual screen
  // capture does not capture the room. OS-level capture cannot be blocked.
  useEffect(() => {
    const hide = () => setBlackout(true);
    const show = () => setBlackout(false);
    const onVisibility = () => setBlackout(document.visibilityState === 'hidden');
    window.addEventListener('blur', hide);
    window.addEventListener('focus', show);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', hide);
      window.removeEventListener('focus', show);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(
      () => setClock(new Date().toLocaleTimeString()),
      30_000,
    );
    return () => window.clearInterval(timer);
  }, []);

  // Keep the newest note visible as the agent streams more.
  useEffect(() => {
    if (showNotes) notesEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [agentNotes.length, showNotes]);

  const toggleMute = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !muted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
    setMuted(next);
  };

  const toggleCamera = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !cameraOff;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !next;
    });
    setCameraOff(next);
  };

  const handleLeave = () => {
    // Both sides get the ended overlay: the mentor sees the earnings card,
    // the member sees the compulsory feedback form. Settlement runs in the
    // background either way; Close dismisses once feedback is submitted
    // (member) or immediately (mentor).
    socketRef.current?.emit('leave-meeting');
    cleanup();
    setStatus('ended');
    void endConsultation(consultation.id, isMentor ? 'mentor-left' : 'member-left')
      .then((updated) => {
        setBilling({
          billedMinutes: updated.billedMinutes,
          charge: updated.charge,
          ratePerMinute: updated.ratePerMinute,
        });
        onEnded?.(updated);
      })
      .catch(() => {
        // Presence handling settles billing server-side; the ended effect
        // below re-reads the final numbers.
      });
  };

  // Once ended, re-read the consultation so both sides show final settled
  // numbers (the mentor's earnings card in particular must not show the
  // stale pre-settlement charge from the last billing tick).
  const endedFetchedRef = useRef(false);
  useEffect(() => {
    if (status !== 'ended' || endedFetchedRef.current) return;
    endedFetchedRef.current = true;
    void getConsultation(initialConsultation.id)
      .then((updated) => {
        setBilling({
          billedMinutes: updated.billedMinutes,
          charge: updated.charge,
          ratePerMinute: updated.ratePerMinute,
        });
        if (updated.feedbackSubmitted) setFeedbackDone(true);
        setRecordingState(updated.recording.status);
        setDemoClipStatus(updated.recording.demoClipStatus ?? 'none');
        setDemoClipError(updated.recording.demoClipError ?? null);
      })
      .catch(() => undefined);
    if (!isMentor) {
      void fetchSessionFeedback(initialConsultation.id)
        .then((feedback) => {
          if (feedback) setFeedbackDone(true);
        })
        .catch(() => undefined);
    }
  }, [status, initialConsultation.id, isMentor]);

  // Mentor ended overlay: poll until the recording upload + demo clip finish
  // so the progress steps advance live without a manual refresh.
  useEffect(() => {
    if (!isMentor || status !== 'ended') return;
    if (recordingState === 'ready' && (demoClipStatus === 'ready' || demoClipStatus === 'failed')) {
      return;
    }
    const timer = window.setInterval(() => {
      void getConsultation(initialConsultation.id)
        .then((updated) => {
          setRecordingState(updated.recording.status);
          setDemoClipStatus(updated.recording.demoClipStatus ?? 'none');
          setDemoClipError(updated.recording.demoClipError ?? null);
          setBilling({
            billedMinutes: updated.billedMinutes,
            charge: updated.charge,
            ratePerMinute: updated.ratePerMinute,
          });
        })
        .catch(() => undefined);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isMentor, status, recordingState, demoClipStatus, initialConsultation.id]);

  // Mentor cannot close the ended overlay until the recording upload and
  // demo-clip pipeline have both reached a terminal state.
  const mentorProcessingDone =
    recordingState === 'failed' ||
    (recordingState === 'ready' &&
      (demoClipStatus === 'ready' || demoClipStatus === 'failed'));

  // Agent presence: legacy recorder peer, this browser's capture (mentor), or
  // the server reporting an active recording (member side).
  const agentEffective =
    status !== 'ended' && (agentPresent || captureActive || recordingState === 'recording');

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col bg-[#030408] text-white"
      onContextMenu={(event) => event.preventDefault()}
    >
      {blackout && (
        <div className="absolute inset-0 z-[90] flex flex-col items-center justify-center gap-3 bg-black px-8 text-center">
          <ShieldCheck className="h-10 w-10 text-[#73EBFF]" aria-hidden="true" />
          <p className="font-display text-lg font-bold">Session hidden</p>
          <p className="max-w-sm text-sm text-white/60">
            This private session is watermarked and monitored. Return to this tab to continue.
          </p>
        </div>
      )}

      {status === 'ended' && (
        <div className="absolute inset-0 z-[95] flex flex-col items-center justify-center gap-3 bg-black/95 px-8 text-center">
          <p className="font-display text-lg font-bold">Session ended</p>
          <p className="max-w-sm text-sm text-white/60">
            {endedReason === 'wallet-empty'
              ? 'Your wallet could not cover the next minute, so the session stopped.'
              : endedReason === 'member-left'
                ? 'The member left the session. Billing stopped at this point.'
                : endedReason === 'mentor-left'
                  ? 'The mentor ended the session. Billing stopped at this point.'
                  : 'The recording will be saved privately. The summary appears on your session card when it is ready.'}
          </p>
          {isMentor && (
            <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-white/[0.06] px-5 py-4 text-left">
              {(() => {
                const uploaded = recordingState === 'ready';
                const clipping = uploaded && demoClipStatus === 'processing';
                const clipDone = demoClipStatus === 'ready';
                const clipFailed = demoClipStatus === 'failed';
                const progress = clipDone ? 100 : uploaded ? (clipFailed ? 55 : 75) : 35;
                const Step = ({
                  done,
                  active,
                  failed: stepFailed,
                  label,
                }: {
                  done: boolean;
                  active: boolean;
                  failed?: boolean;
                  label: string;
                }) => (
                  <p
                    className={`flex items-center gap-2 text-sm ${
                      done
                        ? 'text-emerald-300'
                        : stepFailed
                          ? 'text-rose-300'
                          : active
                            ? 'font-semibold text-white'
                            : 'text-white/45'
                    }`}
                  >
                    {done ? (
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : stepFailed ? (
                      <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : active ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                    ) : (
                      <span className="h-4 w-4 shrink-0 rounded-full border border-current" aria-hidden="true" />
                    )}
                    {label}
                  </p>
                );
                return (
                  <>
                    <div className="space-y-2">
                      <Step
                        done={uploaded}
                        active={!uploaded}
                        failed={recordingState === 'failed'}
                        label={
                          uploaded
                            ? 'Recording uploaded'
                            : recordingState === 'failed'
                              ? 'Recording upload failed'
                              : 'Uploading your recording…'
                        }
                      />
                      <Step
                        done={clipDone}
                        active={clipping}
                        failed={clipFailed}
                        label={clipDone
                          ? 'Clip added to your Demo Consulting Videos'
                          : clipFailed
                            ? 'Demo clip could not be created'
                            : 'Clipping your highlight for Demo Consulting Videos…'}
                      />
                    </div>
                    <div
                      className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"
                      role="progressbar"
                      aria-valuenow={progress}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Recording and demo clip progress"
                    >
                      <div
                        className={`h-full rounded-full transition-[width] duration-700 ${
                          clipFailed ? 'bg-rose-400' : 'bg-gradient-to-r from-[#0070FF] to-[#73EBFF]'
                        }`}
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    {clipFailed && (
                      <p className="mt-2 text-xs text-white/50">
                        Your recording is safe in your sessions — only the demo clip failed.
                        {demoClipError ? (
                          <span className="mt-1 block break-words font-mono text-[10px] leading-relaxed text-rose-200/70">
                            {demoClipError.slice(0, 220)}
                          </span>
                        ) : null}
                      </p>
                    )}
                  </>
                );
              })()}
            </div>
          )}
          {isMentor ? (
            <div className="w-full max-w-sm rounded-3xl border border-emerald-400/30 bg-emerald-400/10 px-6 py-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300/80">
                You earned
              </p>
              <p className="mt-1 text-4xl font-bold tabular-nums text-emerald-300">
                Rs {billing.charge.toFixed(2)}
              </p>
              <p className="mt-2 text-xs text-emerald-200/70">
                {billing.billedMinutes} min · Rs {billing.ratePerMinute}/min · credited to your
                wallet
              </p>
            </div>
          ) : (
            <p className="text-sm font-semibold tabular-nums text-[#73EBFF]">
              {billing.billedMinutes} min · Rs {billing.charge.toFixed(2)}
            </p>
          )}
          <p className="max-w-sm text-xs text-white/45">
            The agent left the room. Its notes and the full transcript will be available on your
            session card once processing finishes.
          </p>
          {!isMentor && !feedbackDone && (
            <SessionFeedbackForm
              consultationId={initialConsultation.id}
              mentorName={consultation.mentor.name}
              onSubmitted={() => {
                setFeedbackDone(true);
                void getConsultation(initialConsultation.id)
                  .then((updated) => onEnded?.(updated))
                  .catch(() => undefined);
              }}
            />
          )}
          {!isMentor && feedbackDone && (
            <p className="text-sm font-semibold text-emerald-300">Thanks for your feedback!</p>
          )}
          {isMentor && !mentorProcessingDone ? (
            <p className="mt-2 inline-flex items-center gap-2 text-sm text-white/60">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Finishing your recording &amp; demo clip…
            </p>
          ) : (
            <button
              type="button"
              onClick={onClose}
              disabled={!isMentor && !feedbackDone}
              title={!isMentor && !feedbackDone ? 'Please submit your feedback first' : undefined}
              className="mt-2 inline-flex min-h-11 items-center rounded-full bg-white px-6 text-xs font-bold text-[#0A131A] hover:bg-white/90 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Close
            </button>
          )}
        </div>
      )}

      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0">
          <h1 className="truncate font-display text-sm font-bold sm:text-base">
            {consultation.topic}
          </h1>
          <p className="truncate text-xs text-white/55">
            {consultation.mentor.name} · Rs {billing.ratePerMinute}/min ·{' '}
            {consultationStatusLabel(consultation.status)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {status === 'live' && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold tabular-nums text-white"
              aria-label={`Meeting elapsed time ${elapsedLabel}`}
            >
              <Clock className="h-3.5 w-3.5 text-[#73EBFF]" aria-hidden="true" />
              {elapsedLabel}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-3 py-1 text-[11px] font-semibold tabular-nums text-emerald-300">
            {billing.billedMinutes} min · Rs {billing.charge.toFixed(2)}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${
              recordingState === 'recording'
                ? 'bg-rose-500/15 text-rose-300'
                : 'bg-white/10 text-white/70'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                recordingState === 'recording' ? 'animate-pulse bg-rose-400' : 'bg-white/50'
              }`}
            />
            {recordingState === 'recording'
              ? 'Recording'
              : recordingState === 'processing'
                ? 'Saving recording'
                : 'Secure room'}
          </span>
          <span className="hidden rounded-full bg-white/5 px-3 py-1 text-[11px] text-white/60 sm:inline">
            {clock}
          </span>
          <button
            type="button"
            onClick={() => setShowNotes((current) => !current)}
            aria-pressed={showNotes}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#73EBFF]/15 px-3 py-1 text-[11px] font-semibold text-[#73EBFF] transition hover:bg-[#73EBFF]/25"
          >
            <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Agent notes</span>
            {agentNotes.length > 0 && (
              <span className="rounded-full bg-[#73EBFF]/20 px-1.5 tabular-nums">
                {agentNotes.length}
              </span>
            )}
            {showNotes ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <main className="relative flex-1 overflow-hidden p-3 sm:p-4">
        <div className="grid h-full gap-3 sm:grid-cols-2">
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black">
            <video
              ref={localVideoRefCallback}
              autoPlay
              muted
              playsInline
              className="h-full w-full object-cover"
            />
            <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium">
              {userName} (you)
            </span>
            {cameraOff && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-sm text-white/60">
                Camera off
              </div>
            )}
          </div>

          {peers.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] px-6 text-center">
              <span className="text-sm font-semibold text-white/80">
                {status === 'connecting' ? 'Connecting to the secure room…' : 'Waiting for the other participant'}
              </span>
              <span className="text-xs text-white/50">
                The automatic recording agent joins when the call begins.
              </span>
            </div>
          )}

          {peers.map((peer) => {
            const stream = remoteStreams[peer.socketId];
            return (
              <div
                key={peer.socketId}
                className="relative overflow-hidden rounded-2xl border border-white/10 bg-black"
              >
                {stream ? (
                  <RemoteVideo stream={stream} />
                ) : (
                  <div className="flex h-full min-h-40 items-center justify-center text-xs text-white/50">
                    Connecting video…
                  </div>
                )}
                <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium">
                  {peer.name}
                </span>
              </div>
            );
          })}
        </div>

        {showNotes && (
          <aside className="absolute inset-x-3 bottom-3 z-20 flex max-h-[45%] flex-col overflow-hidden rounded-2xl border border-[#73EBFF]/20 bg-[#0A131A]/95 shadow-2xl backdrop-blur sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-4 sm:max-h-[calc(100%-2rem)] sm:w-[21rem]">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="relative flex h-2 w-2 shrink-0">
                  {agentEffective && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#73EBFF]/70" />
                  )}
                  <span
                    className={`relative inline-flex h-2 w-2 rounded-full ${
                      agentEffective ? 'bg-[#73EBFF]'
                        : recordingState === 'failed'
                          ? 'bg-rose-400'
                          : 'bg-white/35'
                    }`}
                  />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold">LYNQQ Agent</p>
                  <p className="truncate text-[10px] text-white/55">
                    {agentEffective
                      ? 'In the room · taking notes live'
                      : status === 'ended'
                        ? 'Left the room · notes saved to your session'
                        : recordingState === 'failed'
                          ? 'Agent unavailable · recording could not start'
                          : status === 'live'
                            ? 'Agent connecting to the room…'
                            : 'Joining the room…'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNotes(false)}
                className="rounded-full p-1.5 text-white/50 transition hover:bg-white/10 hover:text-white"
                aria-label="Hide agent notes"
              >
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
              {agentNotes.length === 0 ? (
                <p className="text-[11px] leading-relaxed text-white/45">
                  {agentEffective
                    ? 'Listening… notes appear here every few seconds, visible to both of you.'
                    : status === 'ended'
                      ? 'The call has ended. The recording is being processed.'
                      : recordingState === 'failed'
                        ? 'The recording agent could not start, so live notes are unavailable for this call.'
                        : 'The agent will display the conversation notes here as soon as it connects.'}
                  {!agentEffective && recordingState === 'failed' && recordingError && (
                    <span className="mt-2 block break-words rounded-md border border-rose-400/20 bg-rose-400/5 px-2 py-1.5 font-mono text-[10px] leading-relaxed text-rose-200/80">
                      {recordingError.slice(0, 300)}
                    </span>
                  )}
                </p>
              ) : (
                agentNotes.map((note, index) => (
                  <div key={`${note.at}-${index}`} className="flex gap-2.5">
                    <span className="mt-0.5 shrink-0 text-[10px] font-medium tabular-nums text-[#73EBFF]/70">
                      {new Date(note.at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <p className="min-w-0 text-[11px] leading-relaxed text-white/80">
                      {note.text}
                    </p>
                  </div>
                ))
              )}
              <div ref={notesEndRef} />
            </div>

            <p className="border-t border-white/10 px-4 py-2.5 text-[10px] leading-relaxed text-white/40">
              Notes are shared with both participants and saved with the full transcript on
              your session card after the call.
            </p>
          </aside>
        )}

        {/* Deterrence watermark: carries the participant id and a timestamp. */}
        <div className="pointer-events-none absolute inset-0 flex items-end justify-end p-5">
          <span className="rotate-[-12deg] text-[10px] font-semibold tracking-widest text-white/25">
            LYNQQ · {userId.slice(-6)} · {clock}
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="absolute inset-x-4 bottom-4 rounded-2xl border border-rose-500/30 bg-rose-500/15 px-4 py-3 text-xs text-rose-100"
          >
            {error}
          </div>
        )}
      </main>

      <footer className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 px-4 py-4 pb-safe">
        <button
          type="button"
          onClick={toggleMute}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 text-xs font-semibold hover:bg-white/10"
        >
          {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          {muted ? 'Unmute' : 'Mute'}
        </button>
        <button
          type="button"
          onClick={toggleCamera}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 text-xs font-semibold hover:bg-white/10"
        >
          {cameraOff ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
          {cameraOff ? 'Start video' : 'Stop video'}
        </button>
        <button
          type="button"
          onClick={() => void handleLeave()}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-rose-500 px-5 text-xs font-bold text-white hover:bg-rose-600"
        >
          <PhoneOff className="h-4 w-4" />
          {isMentor ? 'End & wrap up' : 'Leave session'}
        </button>
      </footer>

      <p className="px-4 pb-3 text-center text-[10px] leading-relaxed text-white/35">
        This session is recorded by the LYNQQ agent for both participants and is watermarked with
        your account id. Screen recording or sharing is not permitted.
      </p>
    </div>
  );
}
