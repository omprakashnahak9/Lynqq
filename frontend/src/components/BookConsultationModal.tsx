import React, { useState, useEffect } from 'react';
import { X, Video, Calendar, Clock, Zap, Loader2 } from 'lucide-react';
import { bookConsultation } from '../lib/consultations';
import { apiUrl, ApiError } from '../lib/api';

/** Turns a 422's per-field details into "topic: …, scheduledAt: …" lines. */
function fieldErrors(err: unknown): Record<string, string> {
  if (err instanceof ApiError && err.details) {
    return Object.fromEntries(
      Object.entries(err.details).filter(([, v]) => typeof v === 'string'),
    ) as Record<string, string>;
  }
  return {};
}

function errorText(err: unknown, fallback: string): string {
  const fields = fieldErrors(err);
  const lines = Object.values(fields);
  if (lines.length > 0) return lines.join('\n');
  return err instanceof Error ? err.message : fallback;
}

interface Mentor {
  id: string;
  name: string;
  roleTitle: string;
  company: string;
  avatarUrl: string | null;
  bio: string | null;
  hourlyRate: number;
  availabilitySlots: string[];
  isOnline: boolean;
}

interface BookConsultationModalProps {
  mentor: Mentor;
  isOpen: boolean;
  onClose: () => void;
  onBooked: (consultationId: string) => void;
  onInstantConnect: (consultationId: string) => void;
}

type BookingMode = 'choose' | 'instant' | 'scheduled';

export function BookConsultationModal({
  mentor,
  isOpen,
  onClose,
  onBooked,
  onInstantConnect,
}: BookConsultationModalProps) {
  const [mode, setMode] = useState<BookingMode>('choose');
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [topic, setTopic] = useState('');
  const [duration, setDuration] = useState<30 | 60>(30);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      console.log('📋 BookConsultationModal opened with mentor:', {
        name: mentor.name,
        isOnline: mentor.isOnline,
        availabilitySlots: mentor.availabilitySlots.length,
      });
      setMode('choose');
      setSelectedSlot('');
      setTopic('');
      setDuration(30);
      setError('');
      setErrors({});
    }
  }, [isOpen, mentor]);

  if (!isOpen) return null;

  const handleInstantConnect = async () => {
    if (!topic.trim()) {
      setError('Please enter a topic for the consultation');
      return;
    }

    setIsLoading(true);
    setError('');
    setErrors({});

    try {
      // Create consultation with immediate scheduled time
      const consultation = await bookConsultation({
        mentorId: mentor.id,
        topic: topic.trim(),
        durationMinutes: duration,
        scheduledAt: new Date(), // Instant = now
        instant: true,
      });

      // Trigger instant connect notification via socket with consultation ID
      onInstantConnect(consultation.id);
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorText(err, 'Failed to send instant connect request'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleScheduledBooking = async () => {
    if (!topic.trim()) {
      setError('Please enter a topic for the consultation');
      return;
    }

    if (!selectedSlot) {
      setError('Please select a time slot');
      return;
    }

    setIsLoading(true);
    setError('');
    setErrors({});

    try {
      const scheduledAt = new Date(selectedSlot);
      const consultation = await bookConsultation({
        mentorId: mentor.id,
        topic: topic.trim(),
        durationMinutes: duration,
        scheduledAt,
      });

      onBooked(consultation.id);
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorText(err, 'Failed to book consultation'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 p-6 flex items-start justify-between">
          <div className="flex items-center gap-4">
            {mentor.avatarUrl ? (
              <img
                src={apiUrl(mentor.avatarUrl)}
                alt={mentor.name}
                className="w-16 h-16 rounded-full object-cover"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center text-white text-2xl font-bold">
                {mentor.name.charAt(0)}
              </div>
            )}
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                Book with {mentor.name}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {mentor.roleTitle} at {mentor.company}
              </p>
              {mentor.isOnline && (
                <div className="flex items-center gap-1.5 mt-1">
                  <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                  <span className="text-xs text-green-600 dark:text-green-400 font-medium">
                    Online now
                  </span>
                </div>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isLoading}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 disabled:opacity-50"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Choose Mode */}
          {mode === 'choose' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Choose how you'd like to connect:
              </p>

              {/* Instant Connect Option */}
              {mentor.isOnline && (
                <button
                  onClick={() => setMode('instant')}
                  className="w-full p-6 rounded-xl border-2 border-green-500 bg-green-50 dark:bg-green-900/20 hover:bg-green-100 dark:hover:bg-green-900/30 transition-colors text-left group"
                >
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-full bg-green-500 flex items-center justify-center flex-shrink-0">
                      <Zap className="w-6 h-6 text-white" />
                    </div>
                    <div className="flex-1">
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        Instant Connect
                        <span className="px-2 py-0.5 rounded-full bg-green-500 text-white text-xs font-medium">
                          Available Now
                        </span>
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                        Connect immediately if the mentor accepts your request. Perfect for urgent
                        questions or when inspiration strikes.
                      </p>
                      <p className="text-xs text-green-700 dark:text-green-400 mt-2 font-medium">
                        ⚡ Get notified instantly when mentor accepts
                      </p>
                    </div>
                  </div>
                </button>
              )}

              {/* Scheduled Booking Option */}
              <button
                onClick={() => setMode('scheduled')}
                className="w-full p-6 rounded-xl border-2 border-blue-500 bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors text-left group"
              >
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-full bg-blue-500 flex items-center justify-center flex-shrink-0">
                    <Calendar className="w-6 h-6 text-white" />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                      Schedule for Later
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                      Choose from available time slots and book in advance. Great for planned
                      sessions and busy schedules.
                    </p>
                    <p className="text-xs text-blue-700 dark:text-blue-400 mt-2 font-medium">
                      📅 {mentor.availabilitySlots.length} slots available
                    </p>
                  </div>
                </div>
              </button>
            </div>
          )}

          {/* Instant Connect Form */}
          {mode === 'instant' && (
            <div className="space-y-4">
              <button
                onClick={() => setMode('choose')}
                className="text-sm text-blue-600 dark:text-blue-400 hover:underline"
              >
                ← Back to options
              </button>

              <div className="p-4 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800">
                <div className="flex items-center gap-2 text-green-700 dark:text-green-400">
                  <Zap className="w-5 h-5" />
                  <p className="text-sm font-medium">
                    {mentor.name} will receive an instant notification
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                  What would you like to discuss?
                </label>
                <textarea
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="E.g., Need advice on product strategy for my startup..."
                  rows={3}
                  aria-invalid={!!errors.topic}
                  className={`w-full px-4 py-3 rounded-lg border bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 ${errors.topic ? 'border-red-500 focus:ring-red-500' : 'border-slate-300 dark:border-slate-600 focus:ring-green-500'}`}
                  disabled={isLoading}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                  Duration
                </label>
                <div className="flex gap-3">
                  <button
                    onClick={() => setDuration(30)}
                    className={`flex-1 px-4 py-3 rounded-lg border-2 font-medium transition-colors ${duration === 30
                      ? 'border-green-500 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400'
                      : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:border-green-500'
                      }`}
                    disabled={isLoading}
                  >
                    30 minutes
                  </button>
                  <button
                    onClick={() => setDuration(60)}
                    className={`flex-1 px-4 py-3 rounded-lg border-2 font-medium transition-colors ${duration === 60
                      ? 'border-green-500 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400'
                      : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:border-green-500'
                      }`}
                    disabled={isLoading}
                  >
                    60 minutes
                  </button>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-400 whitespace-pre-line">
                  {error}
                </div>
              )}

              <button
                onClick={handleInstantConnect}
                disabled={isLoading || !topic.trim()}
                className="w-full px-6 py-3 rounded-lg bg-green-600 hover:bg-green-700 text-white font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Sending request...
                  </>
                ) : (
                  <>
                    <Zap className="w-5 h-5" />
                    Send Instant Connect Request
                  </>
                )}
              </button>
            </div>
          )}

          {/* Scheduled Booking Form */}
          {mode === 'scheduled' && (
            <div className="space-y-4">
              <button
                onClick={() => setMode('choose')}
                className="text-sm text-blue-600 dark:text-blue-400 hover:underline"
              >
                ← Back to options
              </button>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                  What would you like to discuss?
                </label>
                <textarea
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="E.g., Need advice on product strategy for my startup..."
                  rows={3}
                  className="w-full px-4 py-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  disabled={isLoading}
                />
              </div>

              <div>
                <label className={`block text-sm font-medium mb-2 ${errors.scheduledAt ? 'text-red-600 dark:text-red-400' : 'text-slate-700 dark:text-slate-300'}`}>
                  Choose a time slot{errors.scheduledAt ? ' — pick a time at least 5 minutes from now' : ''}
                </label>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {mentor.availabilitySlots.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400 p-4 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
                      No availability slots set. Try instant connect instead!
                    </p>
                  ) : (
                    mentor.availabilitySlots.map((slot) => {
                      const slotDate = new Date(slot);
                      const isSelected = selectedSlot === slot;
                      const isPast = slotDate < new Date();

                      return (
                        <button
                          key={slot}
                          onClick={() => setSelectedSlot(slot)}
                          disabled={isPast || isLoading}
                          className={`w-full px-4 py-3 rounded-lg border-2 text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${isSelected
                            ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                            : 'border-slate-300 dark:border-slate-600 hover:border-blue-500'
                            }`}
                        >
                          <div className="flex items-center gap-3">
                            <Clock className="w-5 h-5 text-slate-400" />
                            <div>
                              <p className="font-medium text-slate-900 dark:text-white">
                                {slotDate.toLocaleDateString('en-US', {
                                  weekday: 'short',
                                  month: 'short',
                                  day: 'numeric',
                                })}
                              </p>
                              <p className="text-sm text-slate-600 dark:text-slate-400">
                                {slotDate.toLocaleTimeString('en-US', {
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}
                              </p>
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                  Duration
                </label>
                <div className="flex gap-3">
                  <button
                    onClick={() => setDuration(30)}
                    className={`flex-1 px-4 py-3 rounded-lg border-2 font-medium transition-colors ${duration === 30
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400'
                      : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:border-blue-500'
                      }`}
                    disabled={isLoading}
                  >
                    30 minutes
                  </button>
                  <button
                    onClick={() => setDuration(60)}
                    className={`flex-1 px-4 py-3 rounded-lg border-2 font-medium transition-colors ${duration === 60
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400'
                      : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:border-blue-500'
                      }`}
                    disabled={isLoading}
                  >
                    60 minutes
                  </button>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-400 whitespace-pre-line">
                  {error}
                </div>
              )}

              <button
                onClick={handleScheduledBooking}
                disabled={isLoading || !topic.trim() || !selectedSlot}
                className="w-full px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Booking...
                  </>
                ) : (
                  <>
                    <Calendar className="w-5 h-5" />
                    Book Consultation
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
