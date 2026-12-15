import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Mail,
  MessageCircle,
  Phone,
  Wallet,
} from 'lucide-react';
import type { WalletTransaction } from './UserWalletPanel';
import { SITE_CONTACT } from '../data/siteInfo';

interface WalletSupportScreenProps {
  isOpen: boolean;
  userName: string;
  transactions: WalletTransaction[];
  onClose: () => void;
}

const REASONS = [
  'Money not added',
  'Incorrect deduction',
  'Refund request',
  'Booking issue',
  'Other',
] as const;

type SupportReason = (typeof REASONS)[number];

const SUPPORT_EMAIL = SITE_CONTACT.email;

const formatAmount = (amount: number) =>
  amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Customer care sheet for the member wallet. Lets members attach a recent
 * transaction to a support request before sending it to the support team.
 */
export const WalletSupportScreen: React.FC<WalletSupportScreenProps> = ({
  isOpen,
  userName,
  transactions,
  onClose,
}) => {
  const [reason, setReason] = useState<SupportReason>('Money not added');
  const [selectedTransactionId, setSelectedTransactionId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [reference, setReference] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setReason('Money not added');
      setSelectedTransactionId(null);
      setMessage('');
      setReference(null);
    }
  }, [isOpen]);

  const recentTransactions = useMemo(() => transactions.slice(0, 4), [transactions]);

  const mailtoHref = useMemo(() => {
    const subject = `Wallet support · ${reason}`;
    const body = [
      `Hi LYNQQ support,`,
      '',
      `I need help with my wallet.`,
      `Issue: ${reason}`,
      `Account: ${userName}`,
      selectedTransactionId
        ? `Transaction: ${selectedTransactionId}`
        : 'Transaction: not selected',
      message.trim() ? `Details: ${message.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }, [message, reason, selectedTransactionId, userName]);

  if (!isOpen) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const suffix = Date.now().toString().slice(-6);
    setReference(`LYN-${suffix}`);
  };

  if (reference) {
    return (
      <div
        className="safe-top fixed inset-0 z-[70] overflow-y-auto bg-[#F7F9FC] dark:bg-[#07090E] text-[#0A131A] dark:text-white"
        role="dialog"
        aria-modal="true"
        aria-label="Support request received"
      >
        <div className="min-h-dvh max-w-md mx-auto px-4 sm:px-5 pt-4 pb-6 pb-safe flex flex-col">
          <header className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back to wallet"
              className="w-11 h-11 rounded-full bg-white dark:bg-[#141720] border border-[#0A131A]/15 dark:border-white/[0.1] flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#1D212E] active:scale-95 transition-all cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <h1 className="font-display text-base sm:text-lg font-semibold tracking-tight truncate">
              Request received
            </h1>
            <span className="w-11" aria-hidden="true" />
          </header>

          <div className="flex-1 flex flex-col items-center justify-center text-center gap-4 py-10">
            <span className="w-20 h-20 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <CheckCircle2 className="w-10 h-10" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Customer care reference
              </p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums tracking-tight">
                {reference}
              </p>
            </div>
            <p className="max-w-xs text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Thanks, {userName.split(' ')[0]}. Our team has your {reason.toLowerCase()} request
              and will reply to your account email within 24 hours.
            </p>
          </div>

          <div className="space-y-2.5">
            <a
              href={mailtoHref}
              className="w-full min-h-[48px] rounded-full border border-[#0A131A]/20 dark:border-white/[0.12] bg-white dark:bg-[#141720] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-white/[0.06] transition-colors"
            >
              <Mail className="w-4 h-4" aria-hidden="true" />
              Also send by email
            </a>
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[52px] rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-sm font-semibold hover:brightness-105 cursor-pointer"
            >
              Back to wallet
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="safe-top fixed inset-0 z-[70] overflow-y-auto bg-[#F7F9FC] dark:bg-[#07090E] text-[#0A131A] dark:text-white transition-colors"
      role="dialog"
      aria-modal="true"
      aria-label="Contact customer care"
    >
      <form
        onSubmit={handleSubmit}
        className="min-h-dvh max-w-md mx-auto px-4 sm:px-5 pt-4 pb-6 pb-safe flex flex-col gap-4"
      >
        <header className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to wallet"
            className="w-11 h-11 rounded-full bg-white dark:bg-[#141720] border border-[#0A131A]/15 dark:border-white/[0.1] flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#1D212E] active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <h1 className="font-display text-base sm:text-lg font-semibold tracking-tight truncate">
            Customer care
          </h1>
          <span className="w-11" aria-hidden="true" />
        </header>

        <div className="flex items-start gap-3 rounded-2xl border border-[#0A131A]/12 dark:border-white/[0.1] bg-white dark:bg-[#141720] px-4 py-3.5">
          <span className="w-10 h-10 rounded-full bg-lynqq-cta-gradient text-[#0A131A] flex items-center justify-center shrink-0">
            <Headphones className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold">Need help with a transaction?</p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Tell us what happened and we&apos;ll look into top-ups, deductions, and refunds.
              Typical reply time is under 24 hours.
            </p>
          </div>
        </div>

        {/* Direct contact details (single source: SITE_CONTACT in siteInfo) */}
        <div>
          <p className="text-xs font-medium text-[#0A131A]/75 dark:text-white/80 mb-2">
            Reach us directly
          </p>
          <div className="space-y-2">
            <a
              href={SITE_CONTACT.phoneHref}
              className="w-full min-h-[56px] rounded-2xl border border-[#0A131A]/12 dark:border-white/[0.1] bg-white dark:bg-[#141720] px-3.5 py-2.5 flex items-center gap-3 hover:border-[#0070FF]/60 dark:hover:border-[#73EBFF]/60 transition-colors"
            >
              <span className="w-9 h-9 rounded-full bg-slate-100 dark:bg-white/[0.08] flex items-center justify-center shrink-0">
                <Phone className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold truncate">Call customer care</span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {SITE_CONTACT.phoneDisplay} · {SITE_CONTACT.grievanceContactName}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" aria-hidden="true" />
            </a>
            <a
              href={SITE_CONTACT.emailHref}
              className="w-full min-h-[56px] rounded-2xl border border-[#0A131A]/12 dark:border-white/[0.1] bg-white dark:bg-[#141720] px-3.5 py-2.5 flex items-center gap-3 hover:border-[#0070FF]/60 dark:hover:border-[#73EBFF]/60 transition-colors"
            >
              <span className="w-9 h-9 rounded-full bg-slate-100 dark:bg-white/[0.08] flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold truncate">Email customer care</span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {SITE_CONTACT.email}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div>
          <p className="text-xs font-medium text-[#0A131A]/75 dark:text-white/80 mb-2">
            What do you need help with?
          </p>
          <div className="flex flex-wrap gap-2">
            {REASONS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setReason(item)}
                aria-pressed={reason === item}
                className={`min-h-[38px] px-3.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${reason === item
                  ? 'border-[#0070FF] bg-[#0070FF]/10 text-[#0070FF] dark:border-[#73EBFF] dark:bg-[#73EBFF]/15 dark:text-[#73EBFF]'
                  : 'border-[#0A131A]/15 dark:border-white/[0.12] bg-white dark:bg-[#141720] text-slate-600 dark:text-slate-300 hover:border-[#0070FF]/60'
                  }`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        {recentTransactions.length > 0 && (
          <div>
            <p className="text-xs font-medium text-[#0A131A]/75 dark:text-white/80 mb-2">
              Related transaction <span className="font-normal text-slate-400">(optional)</span>
            </p>
            <div className="space-y-2">
              {recentTransactions.map((tx) => {
                const selected = selectedTransactionId === tx.id;
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => setSelectedTransactionId(selected ? null : tx.id)}
                    aria-pressed={selected}
                    className={`w-full min-h-[56px] rounded-2xl border px-3.5 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${selected
                      ? 'border-[#0070FF] bg-[#0070FF]/8 dark:bg-[#0070FF]/15'
                      : 'border-[#0A131A]/12 dark:border-white/[0.1] bg-white dark:bg-[#141720] hover:border-[#0A131A]/30 dark:hover:border-white/25'
                      }`}
                  >
                    <span className="w-9 h-9 rounded-full bg-slate-100 dark:bg-white/[0.08] flex items-center justify-center shrink-0">
                      <Wallet className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold truncate">{tx.title}</span>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {tx.date}
                      </span>
                    </span>
                    <span className="text-xs font-semibold tabular-nums shrink-0">
                      {tx.type === 'topup' ? '+' : '-'}Rs {formatAmount(tx.amount)}
                    </span>
                    <span
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${selected
                        ? 'border-[#0070FF] bg-[#0070FF] text-white'
                        : 'border-[#0A131A]/20 dark:border-white/25 text-transparent'
                        }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor="support-message"
            className="block text-xs font-medium text-[#0A131A]/75 dark:text-white/80 mb-2"
          >
            Describe the issue
          </label>
          <textarea
            id="support-message"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            rows={4}
            placeholder="e.g., I added Rs 1,000 but the balance did not update."
            className="w-full rounded-2xl border border-[#0A131A]/15 dark:border-white/[0.12] bg-white dark:bg-[#141720] px-4 py-3 text-sm placeholder:text-slate-400 focus:outline-none focus:border-[#0070FF] dark:focus:border-[#73EBFF] resize-none"
          />
        </div>

        <div className="mt-auto space-y-2.5">
          <button
            type="submit"
            className="w-full min-h-[52px] rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-sm font-semibold hover:brightness-105 cursor-pointer inline-flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-4 h-4" aria-hidden="true" />
            Send to customer care
          </button>
          <a
            href={mailtoHref}
            className="w-full min-h-[46px] rounded-full border border-[#0A131A]/15 dark:border-white/[0.12] bg-white dark:bg-[#141720] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-white/[0.06] transition-colors"
          >
            <Mail className="w-4 h-4" aria-hidden="true" />
            Email {SUPPORT_EMAIL}
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
          <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">
            Include your reference number if you contact us again.
          </p>
        </div>
      </form>
    </div>
  );
};
