import { useState } from 'react';
import { Star } from 'lucide-react';
import { submitSessionFeedback } from '../lib/consultations';

interface SessionFeedbackFormProps {
  consultationId: string;
  mentorName: string;
  surface?: 'auto' | 'dark';
  onSubmitted: () => void;
}

const RATING_LABELS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

/**
 * Compulsory post-session feedback: the member picks a 1–5 star rating
 * (required) and may add a comment. Feeds the mentor's public average
 * rating and the admin review queue.
 */
export function SessionFeedbackForm({
  consultationId,
  mentorName,
  surface = 'auto',
  onSubmitted,
}: SessionFeedbackFormProps) {
  const [rating, setRating] = useState(0);
  const [hovered, setHovered] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (rating === 0) {
      setError('Please tap a star rating first.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await submitSessionFeedback(consultationId, rating, comment);
      onSubmitted();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Could not save your feedback. Please try again.',
      );
      setSubmitting(false);
    }
  };

  const shown = hovered || rating;
  const forceDark = surface === 'dark';

  const cardSurface = forceDark
    ? 'border-white/[0.12] ring-white/[0.08] bg-[#0A1122]/90 shadow-[0_28px_72px_-12px_rgba(0,0,0,0.75)]'
    : 'border-[#0A131A]/[0.09] dark:border-white/[0.12] ring-white/80 dark:ring-white/[0.08] bg-white/92 dark:bg-[#0A1122]/88 shadow-[0_24px_64px_-12px_rgba(10,19,26,0.2)] dark:shadow-[0_28px_72px_-12px_rgba(0,0,0,0.75)]';

  const titleColor = forceDark ? 'text-white' : 'text-[#0A131A] dark:text-white';
  const mutedColor = forceDark ? 'text-white/60' : 'text-[#0A131A]/60 dark:text-white/60';
  const subtleColor = forceDark ? 'text-white/45' : 'text-[#0A131A]/48 dark:text-white/45';
  const emptyStarColor = forceDark ? 'text-white/25' : 'text-[#0A131A]/20 dark:text-white/25';
  const labelColor = forceDark ? 'text-white/75' : 'text-[#0A131A]/75 dark:text-white/75';
  const textareaSurface = forceDark
    ? 'border-white/[0.11] bg-white/[0.05] text-white placeholder:text-white/38 focus:bg-[#0E162B] focus:border-[#73EBFF]/65 focus:ring-4 focus:ring-[#73EBFF]/12'
    : 'border-[#0A131A]/[0.1] dark:border-white/[0.11] bg-[#0A131A]/[0.03] dark:bg-white/[0.05] text-[#0A131A] dark:text-white placeholder:text-[#0A131A]/42 dark:placeholder:text-white/38 focus:bg-white dark:focus:bg-[#0E162B] focus:border-[#0070FF] dark:focus:border-[#73EBFF]/65 focus:ring-4 focus:ring-[#0070FF]/12 dark:focus:ring-[#73EBFF]/12';

  return (
    <div
      className={`relative w-full max-w-sm overflow-hidden rounded-[30px] border ring-1 ring-inset backdrop-blur-2xl backdrop-saturate-150 p-6 text-center ${cardSurface}`}
    >
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 h-24 ${
          forceDark
            ? 'bg-[radial-gradient(85%_100%_at_50%_0%,rgba(28,88,245,0.24),transparent_78%)]'
            : 'bg-[radial-gradient(85%_100%_at_50%_0%,rgba(0,112,255,0.1),transparent_78%)] dark:bg-[radial-gradient(85%_100%_at_50%_0%,rgba(28,88,245,0.24),transparent_78%)]'
        }`}
        aria-hidden="true"
      />

      <h2 className={`relative font-display text-lg font-bold tracking-[-0.02em] ${titleColor}`}>
        Rate your session
      </h2>
      <p className={`relative mt-1 text-sm ${mutedColor}`}>
        How was your session with {mentorName}?
      </p>

      <div
        className="relative mt-4 flex items-center justify-center gap-1.5"
        role="radiogroup"
        aria-label="Star rating"
      >
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={rating === value}
            aria-label={`${value} star${value > 1 ? 's' : ''} — ${RATING_LABELS[value]}`}
            onMouseEnter={() => setHovered(value)}
            onMouseLeave={() => setHovered(0)}
            onFocus={() => setHovered(value)}
            onBlur={() => setHovered(0)}
            onClick={() => setRating(value)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full cursor-pointer transition-transform hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]"
          >
            <Star
              className={`h-8 w-8 transition-colors ${
                value <= shown ? 'fill-amber-400 text-amber-400' : emptyStarColor
              }`}
              aria-hidden="true"
            />
          </button>
        ))}
      </div>
      <p
        className={`relative mt-1 h-5 text-xs font-semibold tabular-nums ${
          forceDark ? 'text-[#73EBFF]' : 'text-[#0070FF] dark:text-[#73EBFF]'
        }`}
      >
        {shown > 0 ? `${shown}/5 · ${RATING_LABELS[shown]}` : ''}
      </p>

      <label className="relative mt-3 block text-left">
        <span className={`text-xs font-semibold ${labelColor}`}>
          Anything the mentor should know? <span className="font-normal opacity-75">(optional)</span>
        </span>
        <textarea
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="What went well, what could be better…"
          className={`mt-1.5 w-full resize-none rounded-[20px] border px-3.5 py-2.5 text-sm leading-relaxed transition-all focus:outline-none ${textareaSurface}`}
        />
      </label>

      {error && (
        <p
          role="alert"
          className={`relative mt-3 text-xs font-medium ${
            forceDark ? 'text-rose-300' : 'text-rose-600 dark:text-rose-300'
          }`}
        >
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => void handleSubmit()}
        disabled={submitting}
        className="relative mt-4 min-h-[48px] w-full rounded-full bg-lynqq-cta-gradient ring-1 ring-inset ring-white/45 border border-[#0A131A]/15 dark:border-transparent font-display text-sm font-semibold text-[#0A131A] shadow-[0_8px_24px_rgba(91,140,255,0.25)] dark:shadow-[0_8px_26px_rgba(115,235,255,0.2)] hover:brightness-105 active:scale-[0.985] transition-all disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
      >
        {submitting ? 'Sending…' : 'Submit feedback'}
      </button>
      <p className={`relative mt-2.5 text-[11px] leading-relaxed ${subtleColor}`}>
        Your rating helps rank {mentorName} and keeps LYNQQ quality high.
      </p>
    </div>
  );
}
