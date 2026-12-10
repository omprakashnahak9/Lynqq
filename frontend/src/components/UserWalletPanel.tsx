import React from 'react';
import {
  ArrowDownToLine,
  ArrowUpRight,
  CreditCard,
  Headphones,
  Wallet,
  X,
} from 'lucide-react';

export interface WalletTransaction {
  id: string;
  type: 'topup' | 'session' | 'refund' | 'earning' | 'withdrawal';
  title: string;
  date: string;
  amount: number;
  status: 'Completed' | 'Pending';
}

interface UserWalletPanelProps {
  isDark: boolean;
  userName: string;
  balance: number;
  transactions: WalletTransaction[];
  showAllTransactions: boolean;
  notice: string;
  status: 'loading' | 'ready' | 'error';
  error: string;
  onRetry: () => void;
  onDismissNotice: () => void;
  onAddMoney: () => void;
  onToggleTransactions: () => void;
  onContactSupport: () => void;
}

const currency = (value: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Member wallet. Mirrors the mentor wallet card and activity list, but the
 * primary action is "Add money" so members can top up before booking a session.
 */
export const UserWalletPanel: React.FC<UserWalletPanelProps> = ({
  isDark,
  userName,
  balance,
  transactions,
  showAllTransactions,
  notice,
  status,
  error,
  onRetry,
  onDismissNotice,
  onAddMoney,
  onToggleTransactions,
  onContactSupport,
}) => {
  const visibleTransactions = showAllTransactions ? transactions : transactions.slice(0, 4);

  return (
    <section className="max-w-md mx-auto space-y-5" aria-label="Your wallet">
      {/* Split-Notched Pastel Gradient Balance Card */}
      <div className="relative aspect-[1.68/1] w-full select-none">
        <svg
          viewBox="0 0 360 214"
          className="absolute inset-0 w-full h-full drop-shadow-[0_14px_30px_rgba(10,19,26,0.18)] dark:drop-shadow-[0_14px_32px_rgba(0,0,0,0.5)]"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="userWalletNotchedGradient" x1="0%" y1="90%" x2="100%" y2="10%">
              <stop offset="0%" stopColor="#F5FA8C" />
              <stop offset="48%" stopColor="#92F4DF" />
              <stop offset="100%" stopColor="#A6AEFF" />
            </linearGradient>
          </defs>
          <path
            d="M 28 2 L 204 2 C 218 2, 223 20, 228 20 C 233 20, 238 2, 252 2 L 332 2 A 26 26 0 0 1 358 28 L 358 186 A 26 26 0 0 1 332 212 L 252 212 C 238 212, 233 194, 228 194 C 223 194, 218 212, 204 212 L 28 212 A 26 26 0 0 1 2 186 L 2 28 A 26 26 0 0 1 28 2 Z"
            fill="url(#userWalletNotchedGradient)"
            stroke={isDark ? 'rgba(255,255,255,0.2)' : 'rgba(10,19,26,0.16)'}
            strokeWidth="1.25"
          />
        </svg>

        <div className="relative z-10 h-full flex">
          {/* Left Section: Chip + Balance */}
          <div className="w-[63%] flex flex-col justify-between p-5 sm:p-6">
            <svg viewBox="0 0 44 32" className="w-10 h-7" aria-hidden="true">
              <rect
                x="0.5"
                y="0.5"
                width="43"
                height="31"
                rx="6"
                fill="#E5E9EC"
                fillOpacity="0.9"
                stroke="#0A131A"
                strokeOpacity="0.35"
              />
              <path
                d="M15 1 V31 M29 1 V31 M1 11 H15 M29 11 H43 M1 21 H15 M29 21 H43 M15 16 H29"
                stroke="#0A131A"
                strokeOpacity="0.32"
                strokeWidth="1"
                fill="none"
              />
            </svg>

            <div>
              <p className="text-xs font-medium text-[#0A131A]/75">Wallet balance</p>
              <p className="mt-0.5 font-display text-2xl sm:text-[2rem] font-bold tracking-[-0.03em] text-[#0A131A] tabular-nums leading-none">
                Rs {balance.toLocaleString('en-US')}
              </p>
            </div>
          </div>

          {/* Right Section: Brand + Member Name */}
          <div className="w-[37%] flex flex-col justify-between items-end p-5 sm:p-6 text-right">
            <span className="font-display text-xs sm:text-sm font-extrabold italic tracking-tight text-[#0A131A] whitespace-nowrap">
              LYNQQ Wallet
            </span>
            <span className="font-display text-xs sm:text-sm font-semibold text-[#0A131A]/85 tracking-tight max-w-full truncate">
              {userName}
            </span>
          </div>
        </div>
      </div>

      {status === 'loading' && (
        <p role="status" className="text-center text-xs font-medium text-slate-500 dark:text-slate-400">
          Refreshing wallet…
        </p>
      )}

      {status === 'error' && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-3 text-xs font-medium text-rose-700 dark:text-rose-300"
        >
          <span className="min-w-0">{error || 'Could not load your wallet.'}</span>
          <button
            type="button"
            onClick={onRetry}
            className="shrink-0 font-semibold underline underline-offset-2 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Quick Action Tiles */}
      <div>
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={onAddMoney}
            aria-label="Add money to wallet"
            className="h-[66px] sm:h-[72px] rounded-[22px] bg-[#0A131A]/90 dark:bg-white/[0.08] border border-[#0A131A]/20 dark:border-white/[0.12] text-white flex items-center justify-center hover:scale-[1.02] active:scale-[0.98] transition-transform cursor-pointer"
          >
            <ArrowDownToLine className="w-5 h-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onToggleTransactions}
            aria-label="View wallet transactions"
            className="h-[66px] sm:h-[72px] rounded-[22px] bg-white text-[#0A131A] border border-[#0A131A]/15 shadow-[0_6px_18px_rgba(10,19,26,0.08)] flex items-center justify-center hover:scale-[1.02] active:scale-[0.98] transition-transform cursor-pointer"
          >
            <ArrowUpRight className="w-6 h-6 stroke-[2]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onContactSupport}
            aria-label="Contact customer care"
            className="h-[66px] sm:h-[72px] rounded-[22px] border flex items-center justify-center transition-all cursor-pointer bg-[#0A131A]/90 dark:bg-white/[0.08] border-[#0A131A]/20 dark:border-white/[0.12] text-white hover:bg-[#0A131A] dark:hover:bg-white/[0.14]"
          >
            <Headphones className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5 mt-1.5 text-center text-[11px] font-medium text-[#0A131A]/70 dark:text-white/60">
          <span>Add money</span>
          <span>Transactions</span>
          <span>Customer care</span>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={onDismissNotice}
            aria-label="Dismiss notification"
            className="p-0.5 hover:opacity-75 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Booking hint */}
      <div className="flex items-center gap-3 rounded-2xl border border-[#0A131A]/12 dark:border-white/[0.1] bg-white/75 dark:bg-white/[0.04] px-4 py-3">
        <span className="w-9 h-9 rounded-full bg-lynqq-cta-gradient text-[#0A131A] flex items-center justify-center shrink-0">
          <Wallet className="w-4 h-4" aria-hidden="true" />
        </span>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Session fees are deducted from this balance when you confirm a booking.
        </p>
      </div>

      {/* Transactions List */}
      <div className="pt-1 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base sm:text-lg font-bold text-[#0A131A] dark:text-white">
            Transactions
          </h2>
          {transactions.length > 4 && (
            <button
              type="button"
              onClick={onToggleTransactions}
              className="text-xs font-semibold text-[#0070FF] dark:text-[#E8F87A] hover:underline cursor-pointer"
            >
              {showAllTransactions ? 'Show less' : 'View all'}
            </button>
          )}
        </div>

        {transactions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#0A131A]/20 dark:border-white/15 px-5 py-8 text-center">
            <CreditCard className="mx-auto w-6 h-6 text-slate-400 dark:text-slate-500" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-[#0A131A] dark:text-white">
              No wallet activity yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add money to book your first 1-on-1 session.
            </p>
            <button
              type="button"
              onClick={onAddMoney}
              className="mt-3 min-h-[38px] px-4 rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-xs font-semibold cursor-pointer"
            >
              Add money
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleTransactions.map((tx) => (
              <div key={tx.id} className="flex items-center justify-between gap-3 py-1">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="w-11 h-11 rounded-full bg-white/85 dark:bg-white/[0.08] border border-[#0A131A]/15 dark:border-white/[0.1] text-[#0A131A] dark:text-white flex items-center justify-center shrink-0">
                    {tx.type === 'topup' ? (
                      <ArrowDownToLine className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0A131A] dark:text-white truncate">
                      {tx.title}
                    </p>
                    <p className="text-xs text-[#0A131A]/55 dark:text-slate-400 truncate">
                      {tx.date}
                    </p>
                  </div>
                </div>

                <span className="px-2.5 py-1 rounded-full bg-white/80 dark:bg-white/[0.08] border border-[#0A131A]/12 dark:border-white/[0.1] text-[11px] font-semibold text-[#0A131A] dark:text-white inline-flex items-center gap-1.5 shrink-0 tabular-nums">
                  <span>{tx.status}</span>
                  <span
                    className={`w-2 h-2 rounded-full ${tx.status === 'Completed' ? 'bg-[#A6F750]' : 'bg-amber-400'}`}
                  />
                </span>

                <p
                  className={`font-display text-sm font-bold tabular-nums text-right shrink-0 min-w-[82px] ${tx.type === 'topup'
                    ? 'text-emerald-600 dark:text-[#92F4DF]'
                    : 'text-[#0A131A] dark:text-white'
                    }`}
                >
                  {tx.type === 'topup' ? '+' : '-'}Rs {currency(tx.amount)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
