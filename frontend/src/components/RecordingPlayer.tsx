import { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { getConsultation } from '../lib/consultations';

interface RecordingPlayerProps {
  consultationId: string;
  /** Fresh signed Cloudinary URL (streams progressively, no full download). */
  initialUrl: string;
  userEmail?: string | null;
  onClose: () => void;
  onRefreshed?: (url: string) => void;
}

const WATERMARK_POSITIONS = [
  { top: '12%', left: '6%' },
  { top: '30%', left: '38%' },
  { top: '48%', left: '10%' },
  { top: '62%', left: '55%' },
  { top: '80%', left: '22%' },
  { top: '22%', left: '68%' },
];

/**
 * Private recording player shared by member + mentor.
 *
 * - Streams the signed Cloudinary URL directly (progressive playback starts
 *   in ~1s instead of downloading the whole file first).
 * - Download is blocked in the UI: no download control, no picture-in-
 *   picture, right-click menu suppressed. (Browser dev-tools can always
 *   extract media — the deterrent is the watermark below, not DRM.)
 * - A repeating diagonal watermark carries the viewer's email + LYNQQ, so
 *   any screen recording/photos are traceable to the account that leaked.
 */
export function RecordingPlayer({
  consultationId,
  initialUrl,
  userEmail,
  onClose,
  onRefreshed,
}: RecordingPlayerProps) {
  const [src, setSrc] = useState(initialUrl);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const retriedRef = useRef(false);

  useEffect(() => {
    setSrc(initialUrl);
    setReady(false);
    setFailed(false);
    retriedRef.current = false;
  }, [initialUrl, consultationId]);

  const handleError = () => {
    if (retriedRef.current) {
      setFailed(true);
      return;
    }
    retriedRef.current = true;
    // Signed URLs expire after an hour; fetch a fresh one and swap the src.
    void getConsultation(consultationId)
      .then((fresh) => {
        if (fresh.recording.url) {
          setSrc(fresh.recording.url);
          onRefreshed?.(fresh.recording.url);
        } else {
          setFailed(true);
        }
      })
      .catch(() => setFailed(true));
  };

  const watermark = userEmail ? `LYNQQ · ${userEmail}` : 'LYNQQ';

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Session recording"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl space-y-3"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between text-white">
          <p className="text-sm font-semibold">Private session recording</p>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
            aria-label="Close recording"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-black select-none">
          <video
            key={src}
            src={src}
            controls
            autoPlay
            preload="metadata"
            playsInline
            controlsList="nodownload"
            disablePictureInPicture
            onContextMenu={(event) => event.preventDefault()}
            onCanPlay={() => setReady(true)}
            onError={handleError}
            className="w-full block"
          />
          {/* Watermark layer: viewer email stamped diagonally across the frame */}
          <div
            className="pointer-events-none absolute inset-0 overflow-hidden"
            aria-hidden="true"
          >
            {WATERMARK_POSITIONS.map((pos, index) => (
              <span
                key={index}
                className="absolute -rotate-[24deg] whitespace-nowrap text-sm font-bold tracking-wide text-white/25"
                style={pos}
              >
                {watermark}
              </span>
            ))}
          </div>
          {!ready && !failed && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-white">
              <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
              <span className="ml-2 text-sm">Loading recording…</span>
            </div>
          )}
          {failed && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/70 px-6 text-center text-sm text-rose-200">
              This recording could not be loaded. Please close and try again in a moment.
            </div>
          )}
        </div>

        <p className="text-center text-[11px] text-white/50">
          Watermarked for {userEmail ?? 'your account'} · This recording is private to the session
          participants. Downloading or redistributing it is not permitted.
        </p>
      </div>
    </div>
  );
}
