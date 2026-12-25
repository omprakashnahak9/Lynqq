import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Delete,
  MoreVertical,
  Plus,
  Wallet,
  XCircle,
} from 'lucide-react';
import {ExpertPortrait} from './ExpertPortrait';

export interface WithdrawPayoutMethod {
  id: string;
  kind: 'bank' | 'card' | 'wallet';
  label: string;
  eta: string;
  custom?: boolean;
  bankName?: string | null;
  holderName?: string | null;
  accountLast4?: string | null;
  cardBrand?: string | null;
  cardLast4?: string | null;
  walletProvider?: string | null;
}

type WithdrawResult =
  | {
      status: 'success';
      amount: number;
      method: WithdrawPayoutMethod;
      referenceId: string;
      timestamp: string;
      remainingBalance: number;
    }
  | {
      status: 'failure';
      amount: number;
      method?: WithdrawPayoutMethod;
      reason: string;
    };

interface WithdrawScreenProps {
  isOpen: boolean;
  isModalOpen?: boolean;
  mentorName: string;
  mentorPhoto: string | null;
  availableBalance: number;
  payoutMethods: WithdrawPayoutMethod[];
  selectedMethodId: string;
  onSelectMethod: (id: string) => void;
  onOpenAddMethod: () => void;
  onClose: () => void;
  /** Resolves to an error message on failure, or null once the server accepts. */
  onConfirmWithdraw: (amount: number, method: WithdrawPayoutMethod) => Promise<string | null>;
}

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export const WithdrawScreen: React.FC<WithdrawScreenProps> = ({
  isOpen,
  isModalOpen = false,
  mentorName,
  mentorPhoto,
  availableBalance,
  payoutMethods,
  selectedMethodId,
  onSelectMethod,
  onOpenAddMethod,
  onClose,
  onConfirmWithdraw,
}) => {
  const [amountInput, setAmountInput] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [showDestinationPicker, setShowDestinationPicker] = useState<boolean>(false);
  const [showMoreMenu, setShowMoreMenu] = useState<boolean>(false);
  const [result, setResult] = useState<WithdrawResult | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const activeMethod = useMemo(
    () => payoutMethods.find((m) => m.id === selectedMethodId) || payoutMethods[0],
    [payoutMethods, selectedMethodId],
  );

  // Reset transient state when opened
  useEffect(() => {
    if (isOpen) {
      setAmountInput('');
      setError('');
      setShowDestinationPicker(false);
      setShowMoreMenu(false);
      setResult(null);
    }
  }, [isOpen]);

  // Close more menu on outside click
  useEffect(() => {
    if (!showMoreMenu) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showMoreMenu]);

  const parsedAmount = useMemo(() => {
    if (!amountInput || amountInput === '.') return 0;
    const num = Number(amountInput);
    return Number.isFinite(num) ? num : 0;
  }, [amountInput]);

  const appendChar = (char: string) => {
    setError('');
    setAmountInput((prev) => {
      if (char === '.') {
        if (prev.includes('.')) return prev;
        return prev === '' ? '0.' : `${prev}.`;
      }
      // Digit 0-9
      if (prev === '0') {
        return char === '0' ? '0' : char;
      }
      if (prev.includes('.')) {
        const [, decimals = ''] = prev.split('.');
        if (decimals.length >= 2) return prev;
      } else if (prev.length >= 6) {
        return prev;
      }
      return `${prev}${char}`;
    });
  };

  const handleBackspace = () => {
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

  const handleWithdrawMax = () => {
    setError('');
    if (availableBalance <= 0) {
      setAmountInput('');
      return;
    }
    const formatted = Number.isInteger(availableBalance)
      ? String(availableBalance)
      : availableBalance.toFixed(2);
    setAmountInput(formatted);
  };

  const handleSubmit = async () => {
    setError('');
    if (!activeMethod) {
      setResult({
        status: 'failure',
        amount: parsedAmount,
        reason: 'No payout destination is selected. Add or choose an account before withdrawing.',
      });
      return;
    }
    if (parsedAmount <= 0) {
      setResult({
        status: 'failure',
        amount: 0,
        method: activeMethod,
        reason: 'No withdrawal amount was entered. Enter an amount greater than Rs 0 and try again.',
      });
      return;
    }
    if (parsedAmount > availableBalance) {
      setResult({
        status: 'failure',
        amount: Number(parsedAmount.toFixed(2)),
        method: activeMethod,
        reason: `Insufficient wallet balance. Your available balance is Rs ${availableBalance.toLocaleString(
          'en-US',
          {minimumFractionDigits: 2, maximumFractionDigits: 2},
        )}.`,
      });
      return;
    }

    const roundedAmount = Number(parsedAmount.toFixed(2));
    const remainingBalance = Number((availableBalance - roundedAmount).toFixed(2));
    const referenceId = `LNK-${Math.floor(100000 + Math.random() * 900000)}`;

    const serverError = await onConfirmWithdraw(roundedAmount, activeMethod);
    if (serverError) {
      setResult({
        status: 'failure',
        amount: roundedAmount,
        method: activeMethod,
        reason: serverError,
      });
      return;
    }
    setAmountInput('');
    setResult({
      status: 'success',
      amount: roundedAmount,
      method: activeMethod,
      referenceId,
      timestamp: 'Just now',
      remainingBalance,
    });
  };

  // Support desktop keyboard input while WithdrawScreen is open and no child modal is active
  useEffect(() => {
    if (!isOpen || isModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (result) {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        } else if (e.key === 'Enter' && result.status === 'success') {
          e.preventDefault();
          onClose();
        }
        return;
      }
      // Typing into the amount input is handled by its own onChange —
      // don't also run the keypad path or characters would double.
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' &&
        (e.key === 'Backspace' || e.key === 'Enter' || e.key === '.' || (e.key >= '0' && e.key <= '9'))
      ) {
        return;
      }
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendChar(e.key);
      } else if (e.key === '.') {
        e.preventDefault();
        appendChar('.');
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (showDestinationPicker) {
          setShowDestinationPicker(false);
        } else if (showMoreMenu) {
          setShowMoreMenu(false);
        } else {
          onClose();
        }
      } else if (e.key === 'Enter' && !showDestinationPicker && !showMoreMenu) {
        e.preventDefault();
        handleSubmit();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  if (!isOpen) return null;



  const last4Match = activeMethod?.label.match(/(\d{4})/);
  const maskedAccount = last4Match ? `**** ${last4Match[1]}` : activeMethod?.eta || 'Payout account';
  const recipientTitle = activeMethod?.label.replace(/\s*\([^)]*\)\s*/g, '').trim() || mentorName;
  const exceedsBalance = parsedAmount > availableBalance;

  if (result) {
    const isSuccess = result.status === 'success';
    return (
      <div
        className="safe-top fixed inset-0 z-40 overflow-y-auto bg-[#F7F9FC] dark:bg-[#07090E] text-[#0A131A] dark:text-white transition-colors"
        role="dialog"
        aria-modal="true"
        aria-label={isSuccess ? 'Withdrawal successful' : 'Withdrawal failed'}
      >
        <div className="min-h-dvh max-w-md mx-auto px-4 sm:px-5 pt-4 pb-6 pb-safe flex flex-col justify-between gap-6">
          {/* Top Bar */}
          <header className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back to wallet"
              className="w-11 h-11 rounded-full bg-white dark:bg-[#141720] border border-[#0A131A]/15 dark:border-white/[0.1] text-[#0A131A] dark:text-white flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#1D212E] active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            </button>

            <h1 className="font-display text-base sm:text-lg font-semibold tracking-tight text-[#0A131A] dark:text-white truncate">
              {isSuccess ? 'Withdrawal complete' : 'Withdrawal failed'}
            </h1>

            <span className="w-11 shrink-0" aria-hidden="true" />
          </header>

          {/* Status Hero + Receipt Details */}
          <div className="space-y-6 my-auto">
            <div className="text-center space-y-3">
              <div
                className={`w-20 h-20 mx-auto rounded-full flex items-center justify-center border ${
                  isSuccess
                    ? 'bg-emerald-500/15 dark:bg-[#A6F750]/15 border-emerald-500/35 dark:border-[#A6F750]/40 text-emerald-600 dark:text-[#A6F750]'
                    : 'bg-rose-500/15 border-rose-500/35 text-rose-600 dark:text-rose-400'
                }`}
              >
                {isSuccess ? (
                  <CheckCircle2 className="w-10 h-10" aria-hidden="true" />
                ) : (
                  <XCircle className="w-10 h-10" aria-hidden="true" />
                )}
              </div>

              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#0A131A] dark:text-white">
                  {isSuccess ? 'Withdrawal successful' : 'Unable to withdraw'}
                </h2>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
                  {isSuccess
                    ? 'Your withdrawal request has been sent to the admin for approval. The amount is held from your balance until it is approved.'
                    : result.reason}
                </p>
              </div>

              {(isSuccess || result.amount > 0) && (
                <p className="font-display text-4xl font-bold tracking-tight tabular-nums text-[#0A131A] dark:text-white pt-1">
                  Rs{' '}
                  {result.amount.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </p>
              )}
            </div>

            <div className="rounded-3xl bg-white dark:bg-[#141720] border border-[#0A131A]/12 dark:border-white/[0.1] p-5 space-y-3.5 text-sm shadow-xs">
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">Status</span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                    isSuccess
                      ? 'bg-emerald-500/12 text-emerald-700 dark:text-[#A6F750]'
                      : 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isSuccess ? 'bg-emerald-500 dark:bg-[#A6F750]' : 'bg-rose-500'
                    }`}
                  />
                  {isSuccess ? 'Processing payout' : 'Failed'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">Destination</span>
                <span className="font-medium text-[#0A131A] dark:text-white text-right truncate max-w-[60%]">
                  {result.method?.label || 'Not selected'}
                </span>
              </div>

              {isSuccess ? (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Estimated arrival</span>
                    <span className="font-medium text-[#0A131A] dark:text-white text-right">
                      {result.method.eta}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Reference ID</span>
                    <span className="font-medium text-[#0A131A] dark:text-white tabular-nums">
                      {result.referenceId}
                    </span>
                  </div>
                  <div className="pt-3 border-t border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">Remaining balance</span>
                    <span className="font-display font-bold text-[#0A131A] dark:text-white tabular-nums">
                      Rs{' '}
                      {result.remainingBalance.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                </>
              ) : (
                <div className="pt-3 border-t border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400">Available balance</span>
                  <span className="font-display font-bold text-[#0A131A] dark:text-white tabular-nums">
                    Rs{' '}
                    {availableBalance.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Navigation Buttons */}
          <div className="space-y-2.5">
            {!isSuccess && (
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setError('');
                }}
                className="w-full min-h-[52px] rounded-full bg-[#E8F87A] border border-[#0A131A]/18 dark:border-transparent text-[#0A131A] font-display text-sm sm:text-base font-semibold hover:brightness-95 active:scale-[0.99] transition-all cursor-pointer shadow-sm"
              >
                Try again
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`w-full min-h-[54px] rounded-full font-display text-sm sm:text-base font-semibold active:scale-[0.99] transition-all cursor-pointer ${
                isSuccess
                  ? 'bg-[#E8F87A] border border-[#0A131A]/18 dark:border-transparent text-[#0A131A] hover:brightness-95 shadow-sm'
                  : 'bg-white dark:bg-[#141720] border border-[#0A131A]/15 dark:border-white/[0.12] text-[#0A131A] dark:text-white hover:bg-slate-100 dark:hover:bg-[#1D212E]'
              }`}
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
      className="safe-top fixed inset-0 z-40 overflow-y-auto bg-[#F7F9FC] dark:bg-[#07090E] text-[#0A131A] dark:text-white transition-colors"
      role="dialog"
      aria-modal="true"
      aria-label="Withdraw funds"
    >
      <div className="min-h-dvh max-w-md mx-auto px-4 sm:px-5 pt-4 pb-6 pb-safe flex flex-col justify-between gap-4">
        {/* Top Bar: Back Button + Title + Overflow Actions */}
        <header className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to wallet"
            className="w-11 h-11 rounded-full bg-white dark:bg-[#141720] border border-[#0A131A]/15 dark:border-white/[0.1] text-[#0A131A] dark:text-white flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#1D212E] active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          </button>

          <h1 className="font-display text-base sm:text-lg font-semibold tracking-tight text-[#0A131A] dark:text-white truncate">
            Withdraw money
          </h1>

          <div className="relative shrink-0" ref={menuRef}>
            <button
              type="button"
              onClick={() => setShowMoreMenu((prev) => !prev)}
              aria-label="Withdrawal options"
              aria-expanded={showMoreMenu}
              className="w-11 h-11 rounded-full bg-white dark:bg-[#141720] border border-[#0A131A]/15 dark:border-white/[0.1] text-[#0A131A] dark:text-white flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#1D212E] active:scale-95 transition-all cursor-pointer"
            >
              <MoreVertical className="w-4.5 h-4.5" aria-hidden="true" />
            </button>

            {showMoreMenu && (
              <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-white dark:bg-[#141824] border border-[#0A131A]/15 dark:border-white/[0.12] shadow-xl py-1.5 z-50">
                <button
                  type="button"
                  onClick={() => {
                    handleWithdrawMax();
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#0A131A] dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer flex items-center justify-between"
                >
                  <span>Withdraw max balance</span>
                  <span className="tabular-nums text-slate-500 dark:text-slate-400">
                    Rs {availableBalance.toLocaleString('en-US')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    onOpenAddMethod();
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#0A131A] dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  Add bank or payout method
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAmountInput('');
                    setError('');
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  Clear amount
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Middle Content: Recipient + Amount */}
        <div className="space-y-5">
          {/* Recipient / Payout Destination Selector */}
          <div>
            <p className="text-xs font-medium text-[#0A131A]/75 dark:text-white/80 mb-2">
              Recipient
            </p>
            <button
              type="button"
              onClick={() => setShowDestinationPicker((prev) => !prev)}
              aria-expanded={showDestinationPicker}
              className="w-full rounded-2xl bg-white dark:bg-[#141720] border border-[#0A131A]/14 dark:border-white/[0.1] px-4 py-3 flex items-center justify-between gap-3 text-left hover:border-[#0A131A]/30 dark:hover:border-white/25 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-full overflow-hidden border border-[#0A131A]/12 dark:border-white/15 bg-slate-100 dark:bg-slate-800 shrink-0">
                  {mentorPhoto ? (
                    <img
                      src={mentorPhoto}
                      alt={mentorName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ExpertPortrait variant="elena" className="w-full h-full object-cover" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="font-display text-sm font-semibold text-[#0A131A] dark:text-white truncate">
                    {mentorName} · {recipientTitle}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    {maskedAccount}
                  </p>
                </div>
              </div>
              <ChevronRight
                className={`w-4.5 h-4.5 text-slate-400 shrink-0 transition-transform duration-150 ${
                  showDestinationPicker ? 'rotate-90' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {/* Expandable Destination Switcher */}
            {showDestinationPicker && (
              <div className="mt-2 rounded-2xl bg-white dark:bg-[#121620] border border-[#0A131A]/14 dark:border-white/[0.1] p-2.5 space-y-1.5 shadow-lg">
                {payoutMethods.map((method) => {
                  const selected = method.id === activeMethod?.id;
                  return (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => {
                        onSelectMethod(method.id);
                        setShowDestinationPicker(false);
                      }}
                      className={`w-full rounded-xl px-3 py-2.5 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#0070FF]/10 dark:bg-[#0070FF]/20 text-[#0A131A] dark:text-white'
                          : 'hover:bg-slate-100 dark:hover:bg-white/[0.05] text-[#0A131A] dark:text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-white/[0.08] flex items-center justify-center shrink-0">
                          {method.kind === 'bank' ? (
                            <Building2 className="w-4 h-4" aria-hidden="true" />
                          ) : method.kind === 'card' ? (
                            <CreditCard className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Wallet className="w-4 h-4" aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{method.label}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {method.eta}
                          </p>
                        </div>
                      </div>
                      {selected && (
                        <Check
                          className="w-4 h-4 text-[#0070FF] dark:text-[#E8F87A] shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setShowDestinationPicker(false);
                    onOpenAddMethod();
                  }}
                  className="w-full rounded-xl px-3 py-2.5 flex items-center gap-2 text-xs font-semibold text-[#0070FF] dark:text-[#73EBFF] hover:bg-[#0070FF]/8 dark:hover:bg-white/[0.05] cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add bank or payout method</span>
                </button>
              </div>
            )}
          </div>

          {/* Amount Display */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <p className="text-xs font-medium text-[#0A131A]/75 dark:text-white/80">
                Amount
              </p>
              <button
                type="button"
                onClick={handleWithdrawMax}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#0070FF] dark:hover:text-[#E8F87A] tabular-nums cursor-pointer transition-colors"
              >
                Available: Rs {availableBalance.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}
              </button>
            </div>

            <div className="flex items-baseline gap-0.5 font-display text-[2.65rem] sm:text-[3rem] font-bold tracking-tight leading-none tabular-nums">
              <span className={`mr-1.5 ${amountInput ? 'text-[#0A131A] dark:text-white' : 'text-[#0A131A]/35 dark:text-white/35'}`}>
                Rs
              </span>
              {/* Real input so PC keyboards type directly; the on-screen
                  keypad below writes to the same state. */}
              <input
                type="text"
                inputMode="decimal"
                aria-label="Withdrawal amount in rupees"
                value={amountInput}
                placeholder="0"
                onChange={(event) => handleAmountTextInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void handleSubmit();
                }}
                className={`w-full min-w-0 bg-transparent outline-none caret-[#0070FF] dark:caret-[#A6F750] placeholder:text-[#0A131A]/35 dark:placeholder:text-white/35 ${amountInput ? 'text-[#0A131A] dark:text-white' : 'text-[#0A131A]/35 dark:text-white/35'}`}
              />
            </div>

            {(error || exceedsBalance) && (
              <p role="alert" className="mt-2 text-xs font-medium text-rose-500">
                {error || `Exceeds available balance (Rs ${availableBalance.toLocaleString('en-US')}).`}
              </p>
            )}
          </div>
        </div>

        {/* Bottom Section: Custom Numeric Keypad + Primary Withdraw CTA */}
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5" role="group" aria-label="Withdrawal amount keypad">
            {KEYPAD_DIGITS.map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => appendChar(digit)}
                className="h-[58px] sm:h-[62px] rounded-2xl bg-white dark:bg-[#161922] border border-[#0A131A]/12 dark:border-white/[0.08] font-display text-[1.35rem] font-medium text-[#0A131A] dark:text-white tabular-nums flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#1E2330] active:scale-[0.97] transition-all cursor-pointer shadow-[0_2px_6px_rgba(10,19,26,0.04)] dark:shadow-none"
              >
                {digit}
              </button>
            ))}

            <button
              type="button"
              onClick={() => appendChar('.')}
              aria-label="Decimal point"
              className="h-[58px] sm:h-[62px] rounded-2xl font-display text-2xl font-semibold text-[#0A131A] dark:text-white flex items-center justify-center hover:bg-slate-200/60 dark:hover:bg-white/[0.06] active:scale-[0.97] transition-all cursor-pointer"
            >
              .
            </button>

            <button
              type="button"
              onClick={() => appendChar('0')}
              className="h-[58px] sm:h-[62px] rounded-2xl bg-white dark:bg-[#161922] border border-[#0A131A]/12 dark:border-white/[0.08] font-display text-[1.35rem] font-medium text-[#0A131A] dark:text-white tabular-nums flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#1E2330] active:scale-[0.97] transition-all cursor-pointer shadow-[0_2px_6px_rgba(10,19,26,0.04)] dark:shadow-none"
            >
              0
            </button>

            <button
              type="button"
              onClick={handleBackspace}
              aria-label="Delete last digit"
              className="h-[58px] sm:h-[62px] rounded-2xl text-[#0A131A] dark:text-white flex items-center justify-center hover:bg-slate-200/60 dark:hover:bg-white/[0.06] active:scale-[0.97] transition-all cursor-pointer"
            >
              <Delete className="w-6 h-6 stroke-[1.75]" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleSubmit}
            className="w-full min-h-[54px] rounded-full bg-[#E8F87A] border border-[#0A131A]/18 dark:border-transparent text-[#0A131A] font-display text-sm sm:text-base font-semibold hover:brightness-95 active:scale-[0.99] transition-all cursor-pointer shadow-sm"
          >
            {parsedAmount > 0
              ? `Withdraw Rs ${parsedAmount.toLocaleString('en-US', {
                  minimumFractionDigits: parsedAmount % 1 === 0 ? 0 : 2,
                  maximumFractionDigits: 2,
                })}`
              : 'Withdraw money'}
          </button>
        </div>
      </div>
    </div>
  );
};
