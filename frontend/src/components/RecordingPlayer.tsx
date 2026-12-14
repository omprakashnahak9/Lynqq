import { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { getConsultation } from '../lib/consultations';
import { apiUrl } from '../lib/api';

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
  // recording.url is now a relative media-token stream path (never the raw
  // Cloudinary signed URL) — resolve it against the API origin.
  const resolveSrc = (value: string): string =>
    /^https?:\/\//i.test(value) ? value : apiUrl(value);

  const [src, setSrc] = useState(() => resolveSrc(initialUrl));
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const retriedRef = useRef(false);

  useEffect(() => {
    setSrc(resolveSrc(initialUrl));
    setReady(false);
    setFailed(false);
    retriedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
          setSrc(resolveSrc(fresh.recording.url));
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
      className="fixed inset-0 z-[85] flex items-center justify-center bg-[#030408]/82 backdrop-blur-xl p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Session recording"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl overflow-hidden rounded-[30px] border border-white/[0.12] ring-1 ring-inset ring-white/[0.08] bg-[#0A1122]/90 backdrop-blur-2xl backdrop-saturate-150 p-4 sm:p-5 shadow-[0_32px_80px_-12px_rgba(0,0,0,0.82)] space-y-3.5"
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-[radial-gradient(85%_100%_at_50%_0%,rgba(28,88,245,0.22),transparent_78%)]"
          aria-hidden="true"
        />

        <div className="relative flex items-center justify-between gap-3 px-1 text-white">
          <p className="font-display text-sm font-bold tracking-[-0.015em]">
            Private session recording
          </p>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-white/[0.08] hover:bg-white/[0.15] active:scale-95 transition-all cursor-pointer"
            aria-label="Close recording"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="relative overflow-hidden rounded-[22px] border border-white/[0.1] bg-black select-none">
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
            <div className="absolute inset-0 flex items-center justify-center bg-[#030408]/70 backdrop-blur-sm text-white">
              <Loader2 className="h-7 w-7 animate-spin text-[#73EBFF]" aria-hidden="true" />
              <span className="ml-2.5 text-sm font-medium">Loading recording…</span>
            </div>
          )}
          {failed && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#030408]/80 px-6 text-center text-sm text-rose-200">
              This recording could not be loaded. Please close and try again in a moment.
            </div>
          )}
        </div>

        <p className="relative text-center text-[11px] text-white/50">
          Watermarked for {userEmail ?? 'your account'} · Private to session participants ·
          Downloading or redistributing is not permitted
        </p>
      </div>
    </div>
  );
}
