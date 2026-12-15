import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  CheckCircle2,
  ChevronLeft,
  Delete,
  Loader2,
  ShieldCheck,
} from 'lucide-react';

interface AddMoneyScreenProps {
  isOpen: boolean;
  userName: string;
  balance: number;
  onClose: () => void;
  /** Creates a Razorpay order, opens checkout, and resolves after verification. */
  onConfirmAdd: (amount: number) => Promise<void>;
}

const QUICK_AMOUNTS = [500, 1000, 2000, 5000] as const;
const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const MAX_TOPUP = 100_000;

/**
 * Full-screen add-money flow for the member wallet. The amount is charged
 * through Razorpay Checkout (test mode) and only credited after the server
 * verifies the payment signature.
 */
export const AddMoneyScreen: React.FC<AddMoneyScreenProps> = ({
  isOpen,
  userName,
  balance,
  onClose,
  onConfirmAdd,
}) => {
  const [amountInput, setAmountInput] = useState('');
  const [error, setError] = useState('');
  const [processing, setProcessing] = useState(false);
  const [successAmount, setSuccessAmount] = useState<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setAmountInput('');
      setError('');
      setProcessing(false);
      setSuccessAmount(null);
    }
  }, [isOpen]);

  const parsedAmount = useMemo(() => {
    if (!amountInput || amountInput === '.') return 0;
    const value = Number(amountInput);
    return Number.isFinite(value) ? value : 0;
  }, [amountInput]);

  if (!isOpen) return null;

  const appendChar = (char: string) => {
    setError('');
    setAmountInput((prev) => {
      if (char === '.') {
        if (prev.includes('.')) return prev;
        return prev === '' ? '0.' : `${prev}.`;
      }
      if (prev === '0') return char === '0' ? '0' : char;
      if (prev.replace('.', '').length >= 7) return prev;
      return `${prev}${char}`;
    });
  };

  const handleDelete = () => {
    setError('');
    setAmountInput((prev) => prev.slice(0, -1));
  };

  // Physical-keyboard entry (PC): sanitize typed/pasted text with the same
  // rules the on-screen keypad enforces (single dot, ≤6 whole digits,
  // ≤2 decimal places, no leading-zero runs).
  const handleAmountTextInput = (raw: string) => {
    setError('');
    const cleaned = raw.replace(/[^0-9.]/g, '');
    if (!cleaned) {
      setAmountInput('');
      return;
    }
    const [wholePart = '', decimalsPart] = cleaned.split('.');
    const whole = wholePart.replace(/^0+(?=\d)/, '').slice(0, 6) || '0';
    const next =
      decimalsPart !== undefined ? `${whole}.${decimalsPart.slice(0, 2)}` : whole;
    setAmountInput(next);
  };

  const handleAddMoney = async () => {
    if (processing) return;
    if (parsedAmount < 1) {
      setError('Enter an amount of at least Rs 1.');
      return;
    }
    if (parsedAmount > MAX_TOPUP) {
      setError(`You can add up to Rs ${MAX_TOPUP.toLocaleString('en-US')} at a time.`);
      return;
    }

    setError('');
    setProcessing(true);
    try {
      await onConfirmAdd(parsedAmount);
      setSuccessAmount(parsedAmount);
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : 'Could not complete the payment. Please try again.',
      );
    } finally {
      setProcessing(false);
    }
  };

  if (successAmount !== null) {
    return (
      <div
        className="safe-top fixed inset-0 z-[70] overflow-y-auto bg-[#F7F9FC] dark:bg-[#07090E] text-[#0A131A] dark:text-white"
        role="dialog"
        aria-modal="true"
        aria-label="Money added successfully"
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
              Payment successful
            </h1>
            <span className="w-11" aria-hidden="true" />
          </header>

          <div className="flex-1 flex flex-col items-center justify-center text-center gap-4 py-10">
            <span className="w-20 h-20 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <CheckCircle2 className="w-10 h-10" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Added to your wallet
              </p>
              <p className="mt-1 font-display text-3xl font-bold tabular-nums">
                Rs {successAmount.toLocaleString('en-US')}
              </p>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              New balance:{' '}
              <span className="font-semibold tabular-nums">Rs {balance.toLocaleString('en-US')}</span>
            </p>
            <p className="max-w-xs text-xs text-slate-500 dark:text-slate-400">
              Payment verified by Razorpay. A receipt is available in your transaction history.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[52px] rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-sm font-semibold hover:brightness-105 cursor-pointer"
          >
            Back to wallet
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="safe-top fixed inset-0 z-[70] overflow-y-auto bg-[#F7F9FC] dark:bg-[#07090E] text-[#0A131A] dark:text-white transition-colors"
      role="dialog"
      aria-modal="true"
      aria-label="Add money to wallet"
    >
      <div className="min-h-dvh max-w-md mx-auto px-4 sm:px-5 pt-4 pb-6 pb-safe flex flex-col justify-between gap-4">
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
            Add money
          </h1>

          <span className="min-h-[36px] px-3 rounded-full bg-white dark:bg-[#141720] border border-[#0A131A]/15 dark:border-white/[0.1] inline-flex items-center gap-1 text-xs font-semibold tabular-nums shrink-0">
            <ArrowDownToLine className="w-3.5 h-3.5" aria-hidden="true" />
            Rs {balance.toLocaleString('en-US')}
          </span>
        </header>

        <div className="space-y-5">
          <div className="flex items-start gap-3 rounded-2xl border border-[#0A131A]/12 dark:border-white/[0.1] bg-white dark:bg-[#141720] px-4 py-3.5">
            <span className="w-10 h-10 rounded-full bg-lynqq-cta-gradient text-[#0A131A] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold">Secure payment with Razorpay</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                UPI, cards, netbanking, and wallets. You&apos;ll confirm the payment in Razorpay
                test mode.
              </p>
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-[#0A131A]/75 dark:text-white/80 mb-1.5">
              Amount
            </p>
            <div className="flex items-baseline gap-0.5 font-display text-[2.65rem] sm:text-[3rem] font-bold tracking-tight leading-none tabular-nums">
              <span className={amountInput ? 'text-[#0A131A] dark:text-white' : 'text-[#0A131A]/35 dark:text-white/35'}>
                Rs
              </span>
              {/* Real input so PC keyboards type directly; the on-screen
                  keypad below writes to the same state. */}
              <input
                type="text"
                inputMode="decimal"
                aria-label="Amount in rupees"
                value={amountInput}
                placeholder="0"
                disabled={processing}
                onChange={(event) => handleAmountTextInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void handleAddMoney();
                }}
                className={`w-full min-w-0 bg-transparent outline-none caret-[#0070FF] dark:caret-[#A6F750] placeholder:text-[#0A131A]/35 dark:placeholder:text-white/35 disabled:opacity-60 ${amountInput ? 'text-[#0A131A] dark:text-white' : 'text-[#0A131A]/35 dark:text-white/35'}`}
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Adding as {userName} · Payment handled by Razorpay
            </p>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {QUICK_AMOUNTS.map((amount) => (
              <button
                key={amount}
                type="button"
                onClick={() => {
                  setError('');
                  setAmountInput(String(amount));
                }}
                disabled={processing}
                className="min-h-[40px] rounded-full border border-[#0A131A]/15 dark:border-white/[0.12] bg-white dark:bg-[#141720] text-xs font-semibold tabular-nums hover:border-[#0070FF] hover:text-[#0070FF] dark:hover:text-[#73EBFF] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                +Rs {amount.toLocaleString('en-US')}
              </button>
            ))}
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-300"
            >
              {error}
            </p>
          )}
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5" role="group" aria-label="Amount keypad">
            {KEYPAD_DIGITS.map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => appendChar(digit)}
                disabled={processing}
                className="min-h-[56px] rounded-2xl bg-white dark:bg-[#141720] border border-[#0A131A]/12 dark:border-white/[0.1] font-display text-xl font-semibold tabular-nums hover:bg-slate-100 dark:hover:bg-white/[0.06] active:scale-95 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={() => appendChar('.')}
              disabled={processing}
              className="min-h-[56px] rounded-2xl bg-white dark:bg-[#141720] border border-[#0A131A]/12 dark:border-white/[0.1] font-display text-xl font-semibold hover:bg-slate-100 dark:hover:bg-white/[0.06] active:scale-95 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              .
            </button>
            <button
              type="button"
              onClick={() => appendChar('0')}
              disabled={processing}
              className="min-h-[56px] rounded-2xl bg-white dark:bg-[#141720] border border-[#0A131A]/12 dark:border-white/[0.1] font-display text-xl font-semibold tabular-nums hover:bg-slate-100 dark:hover:bg-white/[0.06] active:scale-95 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={processing}
              aria-label="Delete last digit"
              className="min-h-[56px] rounded-2xl bg-white dark:bg-[#141720] border border-[#0A131A]/12 dark:border-white/[0.1] flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/[0.06] active:scale-95 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Delete className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleAddMoney()}
            disabled={parsedAmount <= 0 || processing}
            className="w-full min-h-[52px] rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-sm font-semibold hover:brightness-105 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-2"
          >
            {processing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Opening Razorpay…
              </>
            ) : parsedAmount > 0 ? (
              `Pay Rs ${parsedAmount.toLocaleString('en-US')}`
            ) : (
              'Add money'
            )}
          </button>
          <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">
            Test mode · No real money is charged.
          </p>
        </div>
      </div>
    </div>
  );
};
