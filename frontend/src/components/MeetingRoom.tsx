import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { AnimatePresence, motion } from 'motion/react';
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
import { LynqqLogo } from './LynqqLogo';
import {
  Check,
  Columns2,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  NotebookPen,
  PhoneOff,
  ShieldCheck,
  Video,
  VideoOff,
  X,
} from 'lucide-react';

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

type StageLayout = 'spotlight' | 'split';

const FALLBACK_ICE: IceServerConfig[] = [{ urls: 'stun:stun.l.google.com:19302' }];

function initialsFor(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'LQ';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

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
    headers: {
      ...(init.headers as Record<string, string> | undefined),
      Authorization: `Bearer ${token ?? ''}`,
    },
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
  // TEMP diagnostics: surfaced on-screen in the PWA so upload failures can
  // be read off the phone directly. REMOVE once recording uploads are
  // confirmed fixed on mobile.
  const [uploadDebug, setUploadDebug] = useState<string[]>([]);
  const pushUploadDebug = useCallback((message: string) => {
    const stamp = new Date().toLocaleTimeString();
    setUploadDebug((prev) => [...prev.slice(-14), `${stamp} ${message}`]);
  }, []);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [blackout, setBlackout] = useState(false);
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString());
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [stageLayout, setStageLayout] = useState<StageLayout>('spotlight');
  const [spotlightSelf, setSpotlightSelf] = useState(false);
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
  const elapsedHours = Math.floor(elapsedSeconds / 3600);
  const elapsedLabel =
    elapsedHours > 0
      ? `${elapsedHours}:${String(Math.floor((elapsedSeconds % 3600) / 60)).padStart(2, '0')}:${String(
          elapsedSeconds % 60,
        ).padStart(2, '0')}`
      : `${String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:${String(
          elapsedSeconds % 60,
        ).padStart(2, '0')}`;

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
  // see the same panel, updating without a refresh.
  const [agentNotes, setAgentNotes] = useState<AgentNote[]>(
    initialConsultation.recording.notes ?? [],
  );
  const [agentPresent, setAgentPresent] = useState(false);
  const [captureActive, setCaptureActive] = useState(false);
  // Open side panel by default on desktop; keep mobile stage unobstructed until tapped.
  const [showNotes, setShowNotes] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  // Client-side capture agent (mentor browser): replaces the headless bot.
  const captureRef = useRef<ClientCaptureHandle | null>(null);
  const captureFinalizedRef = useRef(false);
  // Parallel chunk uploads: up to 3 in flight, each tagged with a sequence
  // number (x-chunk-seq); the server appends parts in order.
  const chunkSeqRef = useRef(0);
  const chunkQueueRef = useRef<Array<{ seq: number; chunk: Blob }>>([]);
  const chunkActiveRef = useRef(0);
  const chunkPendingRef = useRef<Set<Promise<void>>>(new Set());
  // Chunks that exhausted live retries are RETAINED and re-sent during the
  // finalize drain — a missing sequence corrupts the recording, so gaps
  // must be recovered, not just logged.
  const chunkFailedRef = useRef<Array<{ seq: number; chunk: Blob }>>([]);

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

  const pumpChunkUploads = useCallback(() => {
    const consultationId = initialConsultation.id;
    while (chunkActiveRef.current < 2 && chunkQueueRef.current.length > 0) {
      const item = chunkQueueRef.current.shift()!;
      chunkActiveRef.current += 1;
      const task = (async () => {
        // Retry with backoff: a silently dropped chunk leaves a GAP in the
        // staged WebM and Cloudinary rejects the corrupt file at finalize
        // ("Recording upload failed") — longer sessions hit this more. The
        // same seq is re-sent, and the server overwrites the part file, so
        // retries are idempotent. 60s per attempt covers Render cold starts.
        let lastError: unknown = null;
        for (let attempt = 0; attempt < 4; attempt += 1) {
          try {
            const res = await captureFetch(apiUrl(`/consultations/${consultationId}/recording/chunk`), {
              method: 'POST',
              headers: {
                'Content-Type': (item.chunk.type || 'video/webm').split(';')[0],
                'x-chunk-seq': String(item.seq),
              },
              body: item.chunk,
              signal: AbortSignal.timeout(60_000),
            });
            if (!res.ok) throw new Error(`chunk upload HTTP ${res.status}`);
            lastError = null;
            break;
          } catch (error) {
            lastError = error;
            if (attempt < 3) await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
          }
        }
        if (lastError) {
          console.warn(`Recording chunk ${item.seq} upload failed after retries; will re-send at finalize`, lastError);
          chunkFailedRef.current.push(item);
          pushUploadDebug(
            `chunk ${item.seq} FAILED x4 (${item.chunk.size}B, ${item.chunk.type || '?'}): ${lastError instanceof Error ? `${lastError.name}: ${lastError.message}` : String(lastError)}`,
          );
        }
      })().finally(() => {
        chunkActiveRef.current -= 1;
        chunkPendingRef.current.delete(task);
        pumpChunkUploads();
      });
      chunkPendingRef.current.add(task);
    }
  }, [initialConsultation.id, pushUploadDebug]);

  const drainChunkUploads = useCallback(async () => {
    while (chunkPendingRef.current.size > 0 || chunkQueueRef.current.length > 0) {
      pumpChunkUploads();
      await Promise.allSettled([...chunkPendingRef.current]);
    }
    // Recovery pass: re-send any chunks that exhausted live retries,
    // sequentially with generous timeouts, BEFORE finalize assembles the
    // file. Chunks that still fail stay missing (server logs the gap).
    const consultationId = initialConsultation.id;
    const failed = chunkFailedRef.current.splice(0).sort((a, b) => a.seq - b.seq);
    for (const item of failed) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const res = await captureFetch(apiUrl(`/consultations/${consultationId}/recording/chunk`), {
            method: 'POST',
            headers: {
              'Content-Type': (item.chunk.type || 'video/webm').split(';')[0],
              'x-chunk-seq': String(item.seq),
            },
            body: item.chunk,
            signal: AbortSignal.timeout(120_000),
          });
          if (!res.ok) throw new Error(`chunk upload HTTP ${res.status}`);
          pushUploadDebug(`chunk ${item.seq} recovered at finalize`);
          break;
        } catch (error) {
          if (attempt === 1) {
            console.warn(`Recording chunk ${item.seq} could not be recovered at finalize`);
            pushUploadDebug(
              `chunk ${item.seq} UNRECOVERED: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`,
            );
          }
        }
      }
    }
    pushUploadDebug(`drain done: ${chunkSeqRef.current} chunks captured, ${failed.length} needed recovery`);
  }, [initialConsultation.id, pumpChunkUploads, pushUploadDebug]);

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
          pushUploadDebug(`capture stopped: ${durationSeconds}s, mime=${mimeType}`);
          await drainChunkUploads();
          try {
            const res = await captureFetch(apiUrl(`/consultations/${consultationId}/recording/finalize`), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ durationSeconds, mimeType }),
              // Finalize includes the server→Cloudinary upload, which on the
              // free tier can take minutes; the UI also updates via the
              // recording-state socket broadcast when it lands.
              signal: AbortSignal.timeout(600_000),
            });
            if (!res.ok) {
              const text = await res.text().catch(() => '');
              pushUploadDebug(`finalize HTTP ${res.status}: ${text.slice(0, 200)}`);
              setRecordingError(`Finalize failed (HTTP ${res.status}): ${text.slice(0, 200)}`);
            } else {
              pushUploadDebug('finalize OK');
            }
          } catch (error) {
            pushUploadDebug(
              `finalize threw: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`,
            );
          }
        })
        .catch((error: unknown) => {
          pushUploadDebug(
            `capture stop/drain threw: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`,
          );
        });
    }
    connectionsRef.current.forEach(({ pc }) => pc.close());
    connectionsRef.current.clear();
    remoteStreamObjsRef.current.clear();
    socketRef.current?.disconnect();
    socketRef.current = null;
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
  }, [initialConsultation.id, drainChunkUploads]);

  // Stable identity: an inline ref callback changes every render, making
  // React detach/reattach the node and restart the local preview (flicker).
  const localVideoRefCallback = useCallback((element: HTMLVideoElement | null) => {
    localVideoRef.current = element;
    if (element && localStreamRef.current && element.srcObject !== localStreamRef.current) {
      element.srcObject = localStreamRef.current;
      void element.play().catch(() => undefined);
    }
  }, []);

  const attachLocalStream = useCallback((stream: MediaStream) => {
    localStreamRef.current = stream;
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
      void localVideoRef.current.play().catch(() => undefined);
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
        console.warn(
          'Could not create WebRTC offer',
          caught instanceof Error ? caught.message : String(caught),
        );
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
            console.warn(
              'WebRTC signal failed',
              caught instanceof Error ? caught.message : String(caught),
            );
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
        chunkQueueRef.current.push({ seq: chunkSeqRef.current, chunk });
        chunkSeqRef.current += 1;
        pumpChunkUploads();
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
        pushUploadDebug(`capture error: ${message}`);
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
    const timer = window.setInterval(() => setClock(new Date().toLocaleTimeString()), 30_000);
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
    if (recordingState === 'ready' && (demoClipStatus === 'ready' || demoClipStatus === 'failed' || demoClipStatus === 'skipped')) {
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
      (demoClipStatus === 'ready' || demoClipStatus === 'failed' || demoClipStatus === 'skipped'));

  // Agent presence: legacy recorder peer, this browser's capture (mentor), or
  // the server reporting an active recording (member side).
  const agentEffective =
    status !== 'ended' && (agentPresent || captureActive || recordingState === 'recording');

  const counterpartName = isMentor ? consultation.member.name : consultation.mentor.name;
  const primaryPeer = peers[0] ?? null;
  const extraPeers = peers.slice(1);
  const useSpotlight = stageLayout === 'spotlight' && peers.length === 1;

  const renderLocalPreview = (compact: boolean) => (
    <div
      className={
        compact
          ? 'relative h-full w-full overflow-hidden rounded-[22px] border border-white/[0.18] ring-1 ring-inset ring-white/[0.1] bg-[#070B16] shadow-[0_18px_44px_rgba(0,0,0,0.68)]'
          : 'relative h-full w-full overflow-hidden rounded-[28px] border border-white/[0.11] ring-1 ring-inset ring-white/[0.06] bg-[#070B16] shadow-[0_18px_48px_rgba(0,0,0,0.45)]'
      }
    >
      <video
        ref={localVideoRefCallback}
        autoPlay
        muted
        playsInline
        className={`h-full w-full -scale-x-100 object-cover transition-opacity duration-200 ${
          cameraOff ? 'opacity-0' : 'opacity-100'
        }`}
      />
      {cameraOff && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[radial-gradient(circle_at_50%_28%,rgba(28,88,245,0.28),rgba(7,11,22,0.98)_72%)] px-4 text-center">
          <span
            className={`${
              compact ? 'h-10 w-10 text-xs rounded-[14px]' : 'h-16 w-16 text-lg rounded-[22px]'
            } flex items-center justify-center bg-lynqq-cta-gradient ring-1 ring-white/25 font-display font-bold text-[#0A131A] shadow-[0_10px_28px_rgba(115,235,255,0.22)]`}
            aria-hidden="true"
          >
            {initialsFor(userName)}
          </span>
          {!compact && <p className="text-xs font-medium text-white/60">Camera is off</p>}
        </div>
      )}

      {/* Subtle bottom legibility scrim */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#030408]/75 via-[#030408]/20 to-transparent"
        aria-hidden="true"
      />
      <div
        className={`absolute ${
          compact ? 'bottom-2.5 left-2.5 right-2.5' : 'bottom-3.5 left-3.5 right-3.5'
        } flex items-center justify-between gap-2`}
      >
        <span className="inline-flex max-w-[85%] items-center gap-1 truncate rounded-full border border-white/[0.1] bg-[#050914]/55 px-2.5 py-1 text-xs font-medium text-white/95 backdrop-blur-md">
          <span className="truncate">{userName}</span>
          <span className="shrink-0 text-white/55">(You)</span>
        </span>
        {muted && (
          <span
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-rose-300/30 bg-[#FF3B30]/90 text-white backdrop-blur-md shadow-sm"
            aria-label="Microphone muted"
          >
            <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        )}
      </div>
    </div>
  );

  const renderRemoteTile = (peer: PeerInfo, compact: boolean) => {
    const stream = remoteStreams[peer.socketId];
    return (
      <div
        key={peer.socketId}
        className={
          compact
            ? 'relative h-full w-full overflow-hidden rounded-[22px] border border-white/[0.18] ring-1 ring-inset ring-white/[0.1] bg-[#070B16] shadow-[0_18px_44px_rgba(0,0,0,0.68)]'
            : 'relative h-full w-full overflow-hidden rounded-[28px] border border-white/[0.11] ring-1 ring-inset ring-white/[0.06] bg-[#070B16] shadow-[0_18px_48px_rgba(0,0,0,0.45)]'
        }
      >
        {stream ? (
          <RemoteVideo stream={stream} />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[radial-gradient(circle_at_50%_28%,rgba(28,88,245,0.28),rgba(7,11,22,0.98)_72%)] px-4 text-center">
            <span
              className={`${
                compact ? 'h-10 w-10 text-xs rounded-[14px]' : 'h-16 w-16 text-lg rounded-[22px]'
              } flex items-center justify-center bg-lynqq-cta-gradient ring-1 ring-white/25 font-display font-bold text-[#0A131A] shadow-[0_10px_28px_rgba(115,235,255,0.22)]`}
              aria-hidden="true"
            >
              {initialsFor(peer.name)}
            </span>
            {!compact && (
              <p className="inline-flex items-center gap-2 text-xs font-medium text-white/65">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#73EBFF]" aria-hidden="true" />
                Connecting video…
              </p>
            )}
          </div>
        )}

        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#030408]/75 via-[#030408]/20 to-transparent"
          aria-hidden="true"
        />
        <div
          className={`absolute ${
            compact ? 'bottom-2.5 left-2.5 right-2.5' : 'bottom-3.5 left-3.5 right-3.5'
          } flex items-center gap-2`}
        >
          <span
            className={`truncate rounded-full border border-white/[0.1] bg-[#050914]/55 px-3 py-1 font-display backdrop-blur-md ${
              compact ? 'text-xs' : 'text-xs sm:text-[13px]'
            } font-semibold text-white`}
          >
            {peer.name}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col bg-[#030408] text-white"
      style={{
        backgroundImage:
          'radial-gradient(80% 42% at 50% 0%, rgba(22, 72, 216, 0.28) 0%, rgba(7, 19, 62, 0.14) 44%, rgba(3, 4, 8, 0) 78%)',
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {/* TEMP upload diagnostics — REMOVE after mobile recording fixes confirmed */}
      {isMentor && uploadDebug.length > 0 && (
        <div className="absolute inset-x-2 top-2 z-[95] max-h-[45%] overflow-y-auto rounded-xl border border-red-400/40 bg-black/85 p-3 font-mono text-[11px] leading-relaxed text-red-200">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="font-sans text-xs font-bold text-red-300">
              TEMP upload diagnostics (screenshot &amp; send)
            </span>
            <button
              type="button"
              className="rounded bg-white/10 px-2 py-0.5 font-sans text-[11px] text-white"
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(uploadDebug.join('\n'))
                  .catch(() => undefined);
              }}
            >
              Copy
            </button>
          </div>
          {uploadDebug.map((line, i) => (
            <div key={i} className="break-words">{line}</div>
          ))}
          {recordingError && <div className="mt-1 break-words font-bold">server: {recordingError}</div>}
        </div>
      )}

      {/* Privacy Blackout Overlay */}
      {blackout && (
        <div className="absolute inset-0 z-[90] flex items-center justify-center bg-[#030408]/95 px-6 text-center backdrop-blur-2xl">
          <div className="relative w-full max-w-sm overflow-hidden rounded-[32px] border border-white/[0.12] ring-1 ring-inset ring-white/[0.08] bg-[#0A1122]/90 p-7 backdrop-blur-2xl shadow-[0_32px_80px_-12px_rgba(0,0,0,0.82)]">
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[radial-gradient(85%_100%_at_50%_0%,rgba(28,88,245,0.28),transparent_78%)]"
              aria-hidden="true"
            />
            <span className="relative mx-auto flex h-12 w-12 items-center justify-center rounded-[16px] bg-[#73EBFF]/12 ring-1 ring-[#73EBFF]/25 text-[#73EBFF]">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </span>
            <p className="relative mt-4 font-display text-lg font-bold tracking-[-0.02em] text-white">
              Session hidden
            </p>
            <p className="relative mt-1.5 text-sm leading-relaxed text-white/60">
              This private consultation is watermarked and monitored. Return to this tab to
              continue.
            </p>
          </div>
        </div>
      )}

      {/* Session Ended Overlay */}
      {status === 'ended' && (
        <div className="absolute inset-0 z-[95] flex items-center justify-center overflow-y-auto bg-[#030408]/92 px-5 py-8 backdrop-blur-2xl">
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="flex w-full max-w-md flex-col items-center gap-4 text-center"
          >
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#73EBFF]">LYNQQ Session</p>
              <h2 className="font-display text-2xl font-bold tracking-[-0.025em] text-white">
                Session ended
              </h2>
              <p className="mx-auto max-w-sm text-sm leading-relaxed text-white/65">
                {endedReason === 'wallet-empty'
                  ? 'Your wallet could not cover the next minute, so the session stopped.'
                  : endedReason === 'member-left'
                    ? 'The member left the session. Billing stopped at this point.'
                    : endedReason === 'mentor-left'
                      ? 'The mentor ended the session. Billing stopped at this point.'
                      : 'Your recording is saved privately. The summary will appear on your session card once ready.'}
              </p>
            </div>

            {isMentor ? (
              <div className="relative w-full overflow-hidden rounded-[30px] border border-white/[0.12] ring-1 ring-inset ring-white/[0.08] bg-[#0A1122]/90 backdrop-blur-2xl p-5 sm:p-6 text-left shadow-[0_28px_72px_-12px_rgba(0,0,0,0.75)] space-y-5">
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[radial-gradient(85%_100%_at_50%_0%,rgba(28,88,245,0.24),transparent_78%)]"
                  aria-hidden="true"
                />
                {/* Mentor Earnings Readout */}
                <div className="relative text-center pb-4 border-b border-white/[0.08]">
                  <p className="text-xs font-medium text-white/55">Session earnings</p>
                  <p className="mt-1 font-display text-4xl font-bold tracking-[-0.03em] tabular-nums text-[#73EBFF]">
                    Rs {billing.charge.toFixed(2)}
                  </p>
                  <p className="mt-1.5 text-xs text-white/55 tabular-nums">
                    {billing.billedMinutes} min · Rs {billing.ratePerMinute}/min · Credited to
                    wallet
                  </p>
                </div>

                {/* Recording & Demo Clip Pipeline Progress */}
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
                      className={`flex items-center gap-2.5 text-xs sm:text-sm ${
                        done
                          ? 'text-[#73EBFF]'
                          : stepFailed
                            ? 'text-rose-300'
                            : active
                              ? 'font-medium text-white'
                              : 'text-white/45'
                      }`}
                    >
                      {done ? (
                        <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : stepFailed ? (
                        <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : active ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#73EBFF]" aria-hidden="true" />
                      ) : (
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full border border-current"
                          aria-hidden="true"
                        />
                      )}
                      <span>{label}</span>
                    </p>
                  );

                  return (
                    <div className="relative">
                      <div className="space-y-2.5">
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
                          done={clipDone || demoClipStatus === 'skipped'}
                          active={clipping}
                          failed={clipFailed}
                          label={
                            clipDone
                              ? 'Clip added to Demo Consulting Videos'
                              : demoClipStatus === 'skipped'
                                ? 'Demo clip not shared (member chose not to share)'
                                : clipFailed
                                  ? 'Demo clip could not be created'
                                  : 'Preparing highlight clip…'
                          }
                        />
                      </div>

                      <div
                        className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/[0.08]"
                        role="progressbar"
                        aria-valuenow={progress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label="Recording and demo clip progress"
                      >
                        <div
                          className={`h-full rounded-full transition-[width] duration-700 ${
                            clipFailed ? 'bg-rose-400' : 'bg-lynqq-cta-gradient'
                          }`}
                          style={{ width: `${progress}%` }}
                        />
                      </div>

                      {clipFailed && (
                        <p className="mt-2.5 text-xs leading-relaxed text-white/55">
                          Your recording is safe in your sessions — only the demo clip failed.
                          {demoClipError ? (
                            <span className="mt-1 block break-words font-mono text-[10px] leading-relaxed text-rose-200/75">
                              {demoClipError.slice(0, 220)}
                            </span>
                          ) : null}
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>
            ) : (
              <p className="text-sm font-semibold tabular-nums text-[#73EBFF]">
                {billing.billedMinutes} min · Rs {billing.charge.toFixed(2)}
              </p>
            )}

            {!isMentor && !feedbackDone && (
              <SessionFeedbackForm
                consultationId={initialConsultation.id}
                mentorName={consultation.mentor.name}
                surface="dark"
                onSubmitted={() => {
                  setFeedbackDone(true);
                  void getConsultation(initialConsultation.id)
                    .then((updated) => onEnded?.(updated))
                    .catch(() => undefined);
                }}
              />
            )}

            {!isMentor && feedbackDone && (
              <p className="text-sm font-semibold text-[#73EBFF]">Thanks for your feedback!</p>
            )}

            <p className="max-w-sm text-xs leading-relaxed text-white/45">
              Notes and the full transcript will appear on your session card once processing
              completes.
            </p>

            {isMentor && !mentorProcessingDone ? (
              <p className="inline-flex items-center gap-2 text-xs font-medium text-white/65">
                <Loader2 className="h-4 w-4 animate-spin text-[#73EBFF]" aria-hidden="true" />
                Finishing your recording &amp; demo clip…
              </p>
            ) : (
              <button
                type="button"
                onClick={onClose}
                disabled={!isMentor && !feedbackDone}
                title={!isMentor && !feedbackDone ? 'Please submit your feedback first' : undefined}
                className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-lynqq-cta-gradient ring-1 ring-inset ring-white/35 px-9 font-display text-sm font-semibold text-[#0A131A] shadow-[0_8px_26px_rgba(115,235,255,0.22)] hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Done
              </button>
            )}
          </motion.div>
        </div>
      )}

      {/* Studio Top Bar */}
      <header className="flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#060B18]/72 px-4 sm:px-6 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pb-3 backdrop-blur-2xl backdrop-saturate-150 shrink-0">
        <div className="flex min-w-0 items-center gap-3.5">
          <LynqqLogo className="hidden h-4 w-auto shrink-0 text-white/90 sm:block" />
          <span className="hidden h-5 w-px bg-white/[0.12] sm:block" aria-hidden="true" />
          <div className="min-w-0">
            <h1 className="truncate font-display text-sm font-bold tracking-[-0.015em] text-white sm:text-[15px]">
              {consultation.topic}
            </h1>
            <p className="mt-0.5 truncate text-xs text-white/55 tabular-nums">
              {counterpartName} · Rs {billing.ratePerMinute}/min ·{' '}
              {consultationStatusLabel(consultation.status)}
            </p>
          </div>
        </div>

        {/* Clean Unboxed Session Readout */}
        <div className="flex shrink-0 items-center gap-3 sm:gap-4 text-xs tabular-nums">
          <div className="flex items-center gap-2 text-white/80">
            {recordingState === 'recording' ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-rose-300">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" aria-hidden="true" />
                <span className="hidden sm:inline">REC</span>
              </span>
            ) : (
              <span className="hidden sm:inline-flex items-center gap-1 font-medium text-white/55">
                <ShieldCheck className="h-3.5 w-3.5 text-[#73EBFF]/80" aria-hidden="true" />
                <span>{recordingState === 'processing' ? 'Saving' : 'Encrypted'}</span>
              </span>
            )}
            <span className="hidden text-white/25 sm:inline" aria-hidden="true">
              ·
            </span>
            {status === 'live' && (
              <span
                className="font-semibold text-white"
                aria-label={`Meeting elapsed time ${elapsedLabel}`}
              >
                {elapsedLabel}
              </span>
            )}
            {status === 'live' && (
              <span className="hidden text-white/25 sm:inline" aria-hidden="true">
                ·
              </span>
            )}
            <span className="hidden font-semibold text-[#73EBFF] sm:inline">
              {billing.billedMinutes} min · Rs {billing.charge.toFixed(2)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowNotes((current) => !current)}
            aria-pressed={showNotes}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold backdrop-blur-md transition-all active:scale-95 cursor-pointer whitespace-nowrap ${
              showNotes
                ? 'border-[#73EBFF]/40 bg-[#73EBFF]/14 text-[#73EBFF]'
                : 'border-white/[0.12] bg-white/[0.06] text-white/85 hover:bg-white/[0.12] hover:text-white'
            }`}
          >
            <NotebookPen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Notes</span>
            {agentNotes.length > 0 && (
              <span className="text-[11px] opacity-85 tabular-nums">({agentNotes.length})</span>
            )}
          </button>
        </div>
      </header>

      {/* Main Conversation Stage + Docked Notes Drawer */}
      <main className="relative flex flex-1 min-h-0 gap-3.5 overflow-hidden p-3 sm:p-4 lg:p-5">
        {/* Video Stage */}
        <section
          className="relative flex-1 min-w-0 min-h-0 overflow-hidden"
          aria-label="Video conversation"
        >
          {peers.length === 0 ? (
            /* Waiting for counterpart: local camera fills stage cleanly with refined waiting banner */
            <div className="relative h-full w-full">
              {renderLocalPreview(false)}

              <div className="pointer-events-none absolute inset-x-4 top-4 sm:top-6 flex justify-center">
                <div className="pointer-events-auto inline-flex max-w-md items-center gap-3 rounded-[24px] border border-white/[0.13] ring-1 ring-inset ring-white/[0.07] bg-[#0A1122]/82 px-4 py-3 backdrop-blur-2xl backdrop-saturate-150 shadow-[0_18px_44px_rgba(0,0,0,0.58)]">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-lynqq-cta-gradient ring-1 ring-white/25 font-display text-xs font-bold text-[#0A131A]"
                    aria-hidden="true"
                  >
                    {initialsFor(counterpartName)}
                  </span>
                  <div className="min-w-0 text-left">
                    <p className="truncate font-display text-xs sm:text-sm font-semibold text-white">
                      {status === 'connecting'
                        ? 'Connecting to secure room…'
                        : `Waiting for ${counterpartName}`}
                    </p>
                    <p className="truncate text-[11px] text-white/55">
                      {status === 'connecting'
                        ? 'Preparing encrypted audio and video'
                        : 'Session starts as soon as they join'}
                    </p>
                  </div>
                  <Loader2
                    className="h-4 w-4 shrink-0 animate-spin text-[#73EBFF]"
                    aria-hidden="true"
                  />
                </div>
              </div>
            </div>
          ) : useSpotlight && primaryPeer ? (
            /* 1-on-1 Spotlight Focus: Primary video fills stage, secondary floats in tap-to-swap PiP */
            <div className="relative h-full w-full">
              {spotlightSelf ? renderLocalPreview(false) : renderRemoteTile(primaryPeer, false)}

              <button
                type="button"
                onClick={() => setSpotlightSelf((prev) => !prev)}
                title="Swap main video"
                aria-label="Swap main video and self-view"
                className="absolute bottom-3.5 right-3.5 z-10 w-32 sm:w-48 lg:w-52 aspect-[4/3] rounded-[22px] text-left transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#73EBFF]"
              >
                {spotlightSelf ? renderRemoteTile(primaryPeer, true) : renderLocalPreview(true)}
              </button>
            </div>
          ) : (
            /* Side-by-side Split Grid (or 3+ participants) */
            <div className="grid h-full w-full gap-3.5 sm:grid-cols-2">
              {primaryPeer && renderRemoteTile(primaryPeer, false)}
              {extraPeers.map((peer) => renderRemoteTile(peer, false))}
              {renderLocalPreview(false)}
            </div>
          )}

          {/* Discreet deterrence watermark */}
          <div className="pointer-events-none absolute top-4 left-4 z-10">
            <span className="text-[10px] font-medium tracking-[0.14em] text-white/25 tabular-nums select-none">
              LYNQQ · {userId.slice(-6)} · {clock}
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="absolute inset-x-4 bottom-4 z-20 mx-auto max-w-md rounded-[22px] border border-rose-500/35 bg-[#1B0B14]/90 px-4 py-3 text-xs font-medium text-rose-100 backdrop-blur-xl shadow-xl"
            >
              {error}
            </div>
          )}
        </section>

        {/* Live Session Notes Drawer (Docked Side Panel on Desktop, Floating Sheet on Mobile) */}
        <AnimatePresence initial={false}>
          {showNotes && (
            <motion.aside
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              aria-label="Live session notes"
              className="absolute inset-x-3 bottom-3 z-20 flex max-h-[52%] flex-col overflow-hidden rounded-[28px] border border-white/[0.11] ring-1 ring-inset ring-white/[0.07] bg-[#0A1122]/84 shadow-[0_24px_60px_rgba(0,0,0,0.72)] backdrop-blur-2xl backdrop-saturate-150 lg:relative lg:inset-auto lg:max-h-none lg:w-[336px] lg:shrink-0 lg:shadow-[0_18px_44px_rgba(0,0,0,0.42)]"
            >
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-[radial-gradient(85%_100%_at_50%_0%,rgba(28,88,245,0.22),transparent_78%)]"
                aria-hidden="true"
              />
              <div className="relative flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-display text-sm font-bold tracking-[-0.015em] text-white">
                      Live Notes
                    </p>
                    {agentEffective && (
                      <span className="text-[11px] font-semibold text-[#73EBFF]">· Live</span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-white/55">
                    {agentEffective
                      ? 'Capturing notes automatically'
                      : status === 'ended'
                        ? 'Saved to your session'
                        : recordingState === 'failed'
                          ? 'Live notes unavailable'
                          : status === 'live'
                            ? 'Connecting note-taker…'
                            : 'Preparing note-taker…'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNotes(false)}
                  aria-label="Hide session notes"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.07] text-white/65 transition-all hover:bg-white/[0.14] hover:text-white active:scale-95 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Compact Session Context Strip */}
              <div className="relative border-b border-white/[0.07] bg-white/[0.025] px-5 py-3 text-xs">
                <p className="font-medium text-white/90 truncate">{consultation.topic}</p>
                <p className="mt-0.5 text-[11px] text-white/50 tabular-nums">
                  With {counterpartName} · Rs {billing.ratePerMinute}/min
                </p>
              </div>

              <div className="relative flex-1 overflow-y-auto px-5 py-4">
                {agentNotes.length === 0 ? (
                  <div className="flex h-full min-h-[160px] flex-col items-center justify-center text-center px-2">
                    <span
                      className="flex h-11 w-11 items-center justify-center rounded-[15px] bg-[#73EBFF]/12 ring-1 ring-[#73EBFF]/20 text-[#73EBFF]"
                      aria-hidden="true"
                    >
                      <NotebookPen className="h-4.5 w-4.5" />
                    </span>
                    <p className="mt-3 font-display text-xs font-semibold text-white/85">
                      {agentEffective
                        ? 'Listening to your conversation'
                        : status === 'ended'
                          ? 'Processing session recording'
                          : recordingState === 'failed'
                            ? 'Live notes unavailable'
                            : 'Waiting for session audio'}
                    </p>
                    <p className="mt-1 max-w-[240px] text-xs leading-relaxed text-white/45">
                      {agentEffective
                        ? 'Key takeaways will appear here automatically and remain visible to both of you.'
                        : status === 'ended'
                          ? 'Your summary and transcript will appear on your session card.'
                          : recordingState === 'failed'
                            ? 'The note-taker could not connect for this call.'
                            : 'Takeaways stream here automatically once the call starts.'}
                    </p>
                    {!agentEffective && recordingState === 'failed' && recordingError && (
                      <p className="mt-3 w-full break-words rounded-[16px] border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2 text-left font-mono text-[10px] leading-relaxed text-rose-200/80">
                        {recordingError.slice(0, 300)}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {agentNotes.map((note, index) => (
                      <div
                        key={`${note.at}-${index}`}
                        className="border-b border-white/[0.06] pb-3 last:border-b-0 last:pb-0"
                      >
                        <span className="block text-[11px] font-medium tabular-nums text-[#73EBFF]/80">
                          {new Date(note.at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <p className="mt-1 text-xs leading-relaxed text-white/85">{note.text}</p>
                      </div>
                    ))}
                  </div>
                )}
                <div ref={notesEndRef} />
              </div>

              <div className="relative border-t border-white/[0.08] px-5 py-3">
                <p className="text-[11px] leading-relaxed text-white/45">
                  Shared with both participants and saved with your transcript after the call.
                </p>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </main>

      {/* Floating Studio Control Dock */}
      <footer className="flex flex-col items-center gap-2 px-4 pt-1 pb-[calc(0.9rem+env(safe-area-inset-bottom,0px))] shrink-0">
        {/* Compact mobile billing readout */}
        <p className="text-[11px] font-medium tabular-nums text-white/60 sm:hidden">
          {billing.billedMinutes} min · Rs {billing.charge.toFixed(2)}
        </p>

        <div className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full border border-white/[0.13] ring-1 ring-inset ring-white/[0.08] bg-[#0A1122]/82 p-1.5 sm:p-2 backdrop-blur-2xl backdrop-saturate-150 shadow-[0_20px_54px_rgba(0,0,0,0.68)]">
          <button
            type="button"
            onClick={toggleMute}
            aria-pressed={muted}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border px-3.5 sm:px-4 text-xs font-semibold transition-all active:scale-[0.96] cursor-pointer whitespace-nowrap ${
              muted
                ? 'border-rose-400/40 bg-rose-500/22 text-rose-100 hover:bg-rose-500/30'
                : 'border-white/[0.1] bg-white/[0.07] text-white hover:bg-white/[0.13]'
            }`}
          >
            {muted ? (
              <MicOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{muted ? 'Unmute' : 'Mute'}</span>
          </button>

          <button
            type="button"
            onClick={toggleCamera}
            aria-pressed={cameraOff}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border px-3.5 sm:px-4 text-xs font-semibold transition-all active:scale-[0.96] cursor-pointer whitespace-nowrap ${
              cameraOff
                ? 'border-rose-400/40 bg-rose-500/22 text-rose-100 hover:bg-rose-500/30'
                : 'border-white/[0.1] bg-white/[0.07] text-white hover:bg-white/[0.13]'
            }`}
          >
            {cameraOff ? (
              <VideoOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Video className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{cameraOff ? 'Start video' : 'Stop video'}</span>
          </button>

          {peers.length === 1 && (
            <button
              type="button"
              onClick={() =>
                setStageLayout((current) => (current === 'spotlight' ? 'split' : 'spotlight'))
              }
              aria-label={
                stageLayout === 'spotlight'
                  ? 'Switch to side-by-side view'
                  : 'Switch to spotlight view'
              }
              title={
                stageLayout === 'spotlight' ? 'Side-by-side view' : 'Spotlight view'
              }
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.07] px-3 sm:px-4 text-xs font-semibold text-white transition-all hover:bg-white/[0.13] active:scale-[0.96] cursor-pointer whitespace-nowrap"
            >
              {stageLayout === 'spotlight' ? (
                <Columns2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span className="hidden md:inline">
                {stageLayout === 'spotlight' ? 'Split' : 'Focus'}
              </span>
            </button>
          )}

          <span className="mx-0.5 h-6 w-px bg-white/[0.12]" aria-hidden="true" />

          <button
            type="button"
            onClick={() => void handleLeave()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#FF3B30] px-5 font-display text-xs sm:text-sm font-semibold text-white shadow-[0_6px_22px_rgba(255,59,48,0.34)] transition-all hover:bg-[#E5342A] active:scale-[0.96] cursor-pointer whitespace-nowrap"
          >
            <PhoneOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isMentor ? 'End session' : 'Leave'}</span>
          </button>
        </div>

        <p className="hidden text-center text-[11px] text-white/35 sm:block">
          Private session recorded and watermarked for both participants · Screen sharing or
          recording is prohibited
        </p>
      </footer>
    </div>
  );
}
