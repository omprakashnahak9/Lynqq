import { useState } from 'react';
import { Star } from 'lucide-react';
import { submitSessionFeedback } from '../lib/consultations';

interface SessionFeedbackFormProps {
  consultationId: string;
  mentorName: string;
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

  return (
    <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#0D1526] p-6 text-center shadow-xl">
      <h2 className="font-display text-lg font-bold text-white">Rate your session</h2>
      <p className="mt-1 text-sm text-white/60">
        How was your session with {mentorName}?
      </p>

      <div className="mt-4 flex items-center justify-center gap-1.5" role="radiogroup" aria-label="Star rating">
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
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full cursor-pointer transition-transform hover:scale-110 active:scale-95"
          >
            <Star
              className={`h-8 w-8 transition-colors ${
                value <= shown ? 'fill-amber-400 text-amber-400' : 'text-white/30'
              }`}
              aria-hidden="true"
            />
          </button>
        ))}
      </div>
      <p className="mt-1 h-5 text-sm font-medium text-amber-300">
        {shown > 0 ? `${shown}/5 · ${RATING_LABELS[shown]}` : ''}
      </p>

      <label className="mt-3 block text-left">
        <span className="text-xs font-semibold text-white/60">
          Anything the mentor should know? <span className="font-normal">(optional)</span>
        </span>
        <textarea
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="What went well, what could be better…"
          className="mt-1.5 w-full resize-none rounded-2xl border border-white/15 bg-white/[0.06] px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-[#73EBFF]/50 focus:outline-none"
        />
      </label>

      {error && (
        <p role="alert" className="mt-3 text-sm text-rose-300">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => void handleSubmit()}
        disabled={submitting}
        className="mt-4 min-h-[44px] w-full rounded-full bg-[#0070FF] text-sm font-semibold text-white hover:bg-[#005fd6] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
      >
        {submitting ? 'Sending…' : 'Submit feedback'}
      </button>
      <p className="mt-2 text-[11px] text-white/40">
        Your rating helps rank {mentorName} and keeps LYNQQ quality high.
      </p>
    </div>
  );
}
