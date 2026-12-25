import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Check, ChevronLeft, Plus, X} from 'lucide-react';
import type {WithdrawPayoutMethod} from './WithdrawScreen';

interface AccountsScreenProps {
  isOpen: boolean;
  isModalOpen?: boolean;
  mentorName: string;
  payoutMethods: WithdrawPayoutMethod[];
  selectedMethodId: string;
  onSelectMethod: (id: string) => void;
  onRemoveMethod: (id: string) => void;
  onOpenAddMethod: () => void;
  onClose: () => void;
}

function cleanLabelName(raw: string): string {
  return raw
    .replace(/^Instant Debit\s*\(/i, '')
    .replace(/\s*\(ACH[^)]*\)/gi, '')
    .replace(/[•*]{2,}\s*\d{0,4}/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\)$/, '')
    .replace(/\s*[-–·]\s*$/, '')
    .trim();
}

function getCardMeta(method: WithdrawPayoutMethod) {
  const digitsLast4 =
    method.accountLast4 ||
    method.cardLast4 ||
    method.label.match(/(\d{4})/)?.[1] ||
    '';
  const last4 = digitsLast4 ? `**** ${digitsLast4}` : 'Verified';

  let brand = 'Payout';
  let subBrand = last4;
  let shortTitle = cleanLabelName(method.label) || 'Payout Account';

  if (method.kind === 'bank') {
    const savedBank = method.bankName?.trim() || cleanLabelName(method.label);
    brand = savedBank || 'Bank';
    shortTitle = brand;
    subBrand = `Bank · ${last4}`;
  } else if (method.kind === 'card') {
    const savedBrand = method.cardBrand?.trim() || cleanLabelName(method.label);
    brand = savedBrand || 'Card';
    shortTitle = brand;
    subBrand = `Card · ${last4}`;
  } else {
    const isUpi =
      method.walletProvider?.toUpperCase() === 'UPI' ||
      /\bupi\b/i.test(method.label);
    if (isUpi) {
      brand = 'UPI';
      shortTitle = 'UPI';
      subBrand = '';
    } else {
      const provider =
        method.walletProvider?.trim() ||
        cleanLabelName(method.label.split('(')[0] ?? '');
      brand = provider || 'Wallet';
      shortTitle = brand;
      subBrand = '';
    }
  }

  // Split eta like "1–2 business days · Rs 0 fee" into primary + secondary
  const etaParts = method.eta.split('·').map((s) => s.trim());
  const primaryMetric = etaParts[1] || etaParts[0] || 'Rs 0 fee';
  const secondaryMetric = etaParts[1] ? etaParts[0] : 'Rs 0 fee';

  return {
    shortTitle,
    brand,
    subBrand,
    holderName: method.holderName?.trim() || '',
    primaryMetric,
    secondaryMetric,
  };
}

function getCardGradient(kind: WithdrawPayoutMethod['kind'], idx: number): {
  background: string;
  inkClass: string;
  mutedInkClass: string;
} {
  if (kind === 'bank' && idx % 3 === 0) {
    return {
      background: 'linear-gradient(155deg, #989387 0%, #837E72 52%, #6D695E 100%)',
      inkClass: 'text-[#121210]',
      mutedInkClass: 'text-[#121210]/70',
    };
  }
  if (kind === 'card' || idx % 3 === 1) {
    return {
      background: 'linear-gradient(155deg, #7B8B96 0%, #5F6F7A 55%, #4A5964 100%)',
      inkClass: 'text-[#0E1317]',
      mutedInkClass: 'text-[#0E1317]/70',
    };
  }
  return {
    background: 'linear-gradient(155deg, #272E3F 0%, #171D2B 55%, #0F131D 100%)',
    inkClass: 'text-white',
    mutedInkClass: 'text-white/65',
  };
}

export const AccountsScreen: React.FC<AccountsScreenProps> = ({
  isOpen,
  isModalOpen = false,
  mentorName,
  payoutMethods,
  selectedMethodId,
  onSelectMethod,
  onRemoveMethod,
  onOpenAddMethod,
  onClose,
}) => {
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const touchStartX = useRef<number | null>(null);
  const prevLengthRef = useRef<number>(payoutMethods.length);
  const wasOpenRef = useRef<boolean>(false);

  // Sync active index to currently selected method only when opening
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const idx = payoutMethods.findIndex((m) => m.id === selectedMethodId);
      setActiveIndex(idx >= 0 ? idx : 0);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, selectedMethodId, payoutMethods]);

  const addSlideIndex = payoutMethods.length;
  const totalSlides = payoutMethods.length + 1;

  // If a new method was just added at index 0, focus it; otherwise keep within totalSlides
  useEffect(() => {
    if (payoutMethods.length > prevLengthRef.current) {
      setActiveIndex(0);
    } else if (activeIndex >= totalSlides) {
      setActiveIndex(Math.max(0, totalSlides - 1));
    }
    prevLengthRef.current = payoutMethods.length;
  }, [payoutMethods.length, totalSlides, activeIndex]);

  const selectCardAtIndex = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(totalSlides - 1, nextIdx));
    setActiveIndex(clamped);
    if (clamped < payoutMethods.length) {
      const target = payoutMethods[clamped];
      if (target) {
        onSelectMethod(target.id);
      }
    }
  };

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen || isModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        selectCardAtIndex(activeIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        selectCardAtIndex(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  const isAddSlide = activeIndex === addSlideIndex;
  const currentMethod = !isAddSlide ? payoutMethods[activeIndex] || payoutMethods[0] : null;
  const nextMethod =
    activeIndex + 1 < payoutMethods.length ? payoutMethods[activeIndex + 1] : null;

  const currentMeta = useMemo(
    () => (currentMethod ? getCardMeta(currentMethod) : null),
    [currentMethod],
  );
  const nextMeta = useMemo(
    () => (nextMethod ? getCardMeta(nextMethod) : null),
    [nextMethod],
  );

  if (!isOpen) return null;

  const headerTitle = isAddSlide
    ? 'Add Card & Details'
    : currentMeta?.shortTitle || 'Payout Account';
  const headerPrimaryMetric = isAddSlide
    ? 'Rs 0 fee'
    : currentMeta?.primaryMetric || 'Rs 0 fee';
  const headerSecondaryMetric = isAddSlide
    ? 'Bank, Card, UPI or Wallet'
    : currentMeta?.secondaryMetric || 'Instant';

  const nextPeekTitle = isAddSlide
    ? null
    : nextMeta
      ? nextMeta.shortTitle
      : 'Add Card';

  const cardWidth = 252;
  const cardGap = 18;
  const stepWidth = cardWidth + cardGap;

  return (
    <div
      className="safe-top fixed inset-0 z-40 overflow-y-auto bg-[#F4F5F7] dark:bg-[#07090E] text-[#0A131A] dark:text-white transition-colors"
      role="dialog"
      aria-modal="true"
      aria-label="Payout accounts"
    >
      <div className="min-h-dvh max-w-md mx-auto px-4 sm:px-5 pt-4 pb-6 pb-safe flex flex-col justify-between gap-4">
        {/* Top Bar: Back Chevron + Add Bank/Method Button */}
        <header className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to wallet"
            className="w-11 h-11 rounded-full flex items-center justify-center text-[#0A131A] dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer shrink-0 -ml-2"
          >
            <ChevronLeft className="w-6 h-6 stroke-[2]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onOpenAddMethod}
            className="min-h-[40px] px-3.5 rounded-full bg-white dark:bg-[#141720] border border-[#0A131A]/12 dark:border-white/[0.12] text-xs font-semibold text-[#0A131A] dark:text-white inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-[#1D212E] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add account</span>
          </button>
        </header>

        {/* Centered Title & Subtitle Header with Right Peek */}
        <div className="relative flex flex-col items-center text-center pt-1">
          <div className="relative w-full flex items-center justify-center overflow-hidden px-10">
            <h1 className="font-display text-[1.5rem] sm:text-[1.85rem] font-semibold tracking-tight text-[#0A131A] dark:text-white max-w-[230px] sm:max-w-[260px] truncate">
              {headerTitle}
            </h1>

            {nextPeekTitle && (
              <button
                type="button"
                onClick={() => selectCardAtIndex(activeIndex + 1)}
                className="absolute right-0 translate-x-[52%] font-display text-[1.25rem] sm:text-[1.45rem] font-medium tracking-tight text-[#0A131A]/25 dark:text-white/25 hover:text-[#0A131A]/50 dark:hover:text-white/50 transition-colors max-w-[110px] truncate cursor-pointer"
                aria-label={`Next: ${nextPeekTitle}`}
              >
                {nextPeekTitle}
              </button>
            )}
          </div>

          <p className="mt-1 text-xs sm:text-sm tabular-nums">
            <span className="font-semibold text-[#0A131A] dark:text-white">
              {headerPrimaryMetric}
            </span>{' '}
            <span className="text-[#0A131A]/45 dark:text-white/45">
              / {headerSecondaryMetric}
            </span>
          </p>
        </div>

        {/* Vertical Card Carousel */}
        <div
          className="relative overflow-hidden py-2 select-none"
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
            const delta = endX - touchStartX.current;
            if (delta < -40 && activeIndex < totalSlides - 1) {
              selectCardAtIndex(activeIndex + 1);
            } else if (delta > 40 && activeIndex > 0) {
              selectCardAtIndex(activeIndex - 1);
            }
            touchStartX.current = null;
          }}
        >
          <div
            className="flex items-center transition-transform duration-300 ease-out"
            style={{
              gap: `${cardGap}px`,
              paddingLeft: `calc(50% - ${cardWidth / 2}px)`,
              paddingRight: `calc(50% - ${cardWidth / 2}px)`,
              transform: `translateX(${-activeIndex * stepWidth}px)`,
            }}
          >
            {payoutMethods.map((method, idx) => {
              const meta = getCardMeta(method);
              const finish = getCardGradient(method.kind, idx);
              const isCentered = idx === activeIndex;
              const isActiveMethod = method.id === selectedMethodId;

              return (
                <div
                  key={method.id}
                  onClick={() => selectCardAtIndex(idx)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      selectCardAtIndex(idx);
                    }
                  }}
                  aria-label={meta.subBrand ? `${meta.shortTitle} ${meta.subBrand}` : meta.shortTitle}
                  className={`shrink-0 rounded-[30px] p-2.5 border transition-all duration-300 cursor-pointer ${
                    isCentered
                      ? 'bg-white/95 dark:bg-white/[0.06] border-[#0A131A]/10 dark:border-white/[0.15] shadow-[0_14px_34px_rgba(10,19,26,0.1)] dark:shadow-[0_18px_40px_rgba(0,0,0,0.5)] scale-100 opacity-100'
                      : 'bg-white/60 dark:bg-white/[0.03] border-[#0A131A]/6 dark:border-white/[0.08] scale-[0.96] opacity-75'
                  }`}
                  style={{width: `${cardWidth}px`, height: '366px'}}
                >
                  <div
                    className="w-full h-full rounded-[22px] p-5 relative overflow-hidden flex flex-col justify-between gap-3"
                    style={{background: finish.background}}
                  >
                    {/* Top Row: Vertical Holder Name + Active / Remove Pill */}
                    <div className="flex items-start justify-between min-h-0">
                      <span
                        className={`font-display max-h-[112px] overflow-hidden text-ellipsis whitespace-nowrap text-[11px] font-medium uppercase tracking-[0.2em] select-none ${finish.inkClass}`}
                        style={{writingMode: 'vertical-rl'}}
                      >
                        {meta.holderName || mentorName}
                      </span>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isActiveMethod && (
                          <span className="px-2.5 py-1 rounded-full bg-black/15 backdrop-blur-xs text-[10px] font-semibold text-white inline-flex items-center gap-1">
                            <Check className="w-3 h-3" aria-hidden="true" />
                            <span>Active</span>
                          </span>
                        )}
                        {method.custom && payoutMethods.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemoveMethod(method.id);
                            }}
                            aria-label={`Remove ${method.label}`}
                            className="w-7 h-7 rounded-full bg-black/20 hover:bg-rose-500 text-white flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Bottom Row: Vertical Bank / Card / UPI Name + Contactless Symbol */}
                    <div className="flex items-end justify-between gap-2 min-h-0">
                      <div
                        className={`flex flex-col items-start gap-1 min-h-0 ${finish.inkClass}`}
                        style={{writingMode: 'vertical-rl'}}
                      >
                        <span
                          className={`font-display max-h-[175px] overflow-hidden text-ellipsis whitespace-nowrap font-extrabold italic tracking-tight leading-none ${
                            meta.brand.length <= 6
                              ? 'text-[1.55rem]'
                              : meta.brand.length <= 12
                                ? 'text-[1.12rem]'
                                : 'text-[0.92rem]'
                          }`}
                        >
                          {meta.brand}
                        </span>
                        {meta.subBrand && (
                          <span className={`text-[11px] font-medium tracking-wide whitespace-nowrap ${finish.mutedInkClass}`}>
                            {meta.subBrand}
                          </span>
                        )}
                      </div>

                      {/* Contactless Waves SVG (matches bottom-right mark in reference) */}
                      <svg
                        viewBox="0 0 28 28"
                        className={`w-7 h-7 ${finish.inkClass}`}
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M6 19.5C9.5 19.5 12.5 19.5 12.5 19.5"
                          stroke="none"
                        />
                        <path
                          d="M7 18.5C10.2 15.8 17.8 15.8 21 18.5"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                        />
                        <path
                          d="M9.5 15C12 13 16 13 18.5 15"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                        />
                        <path
                          d="M11.8 11.6C13.1 10.6 14.9 10.6 16.2 11.6"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                        />
                        <path
                          d="M4.8 21.8C9 18.2 19 18.2 23.2 21.8"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Add Card / Payment Method Slide */}
            <button
              type="button"
              onClick={() => {
                if (activeIndex === addSlideIndex) {
                  onOpenAddMethod();
                } else {
                  selectCardAtIndex(addSlideIndex);
                }
              }}
              aria-label="Add another payment method or card"
              className={`shrink-0 rounded-[30px] p-2.5 border transition-all duration-300 cursor-pointer text-center ${
                activeIndex === addSlideIndex
                  ? 'bg-white/95 dark:bg-white/[0.06] border-[#0A131A]/12 dark:border-white/[0.16] shadow-[0_14px_34px_rgba(10,19,26,0.1)] dark:shadow-[0_18px_40px_rgba(0,0,0,0.5)] scale-100 opacity-100'
                  : 'bg-white/60 dark:bg-white/[0.03] border-[#0A131A]/6 dark:border-white/[0.08] scale-[0.96] opacity-75 hover:opacity-95'
              }`}
              style={{width: `${cardWidth}px`, height: '366px'}}
            >
              <div className="w-full h-full rounded-[22px] border-2 border-dashed border-[#0A131A]/20 dark:border-white/20 bg-slate-100/70 dark:bg-[#111521] p-6 flex flex-col items-center justify-center gap-4">
                <span className="w-14 h-14 rounded-full bg-[#0A131A] text-white dark:bg-[#E8F87A] dark:text-[#0A131A] flex items-center justify-center shadow-sm">
                  <Plus className="w-6 h-6 stroke-[2.2]" aria-hidden="true" />
                </span>
                <div className="space-y-1.5">
                  <p className="font-display text-base font-bold text-[#0A131A] dark:text-white">
                    Add Payment Method
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Add a bank account, debit card, UPI ID, or payout wallet
                  </p>
                </div>
                <span className="mt-1 px-4 py-2 rounded-full bg-[#0A131A]/8 dark:bg-white/[0.08] text-xs font-semibold text-[#0A131A] dark:text-white">
                  Enter Details
                </span>
              </div>
            </button>
          </div>
        </div>

        {/* Pagination Dots */}
        <div className="pb-4">
          <div className="flex items-center justify-center gap-2" role="tablist" aria-label="Payout accounts">
            {payoutMethods.map((method, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={method.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-label={`Select ${getCardMeta(method).shortTitle}`}
                  onClick={() => selectCardAtIndex(idx)}
                  className={`rounded-full transition-all cursor-pointer ${
                    selected
                      ? 'w-2.5 h-2.5 bg-[#0A131A] dark:bg-white'
                      : 'w-2 h-2 bg-[#0A131A]/20 dark:bg-white/25 hover:bg-[#0A131A]/40 dark:hover:bg-white/45'
                  }`}
                />
              );
            })}
            <button
              type="button"
              role="tab"
              aria-selected={activeIndex === addSlideIndex}
              aria-label="Add payment method card"
              onClick={() => selectCardAtIndex(addSlideIndex)}
              className={`rounded-full transition-all cursor-pointer ${
                activeIndex === addSlideIndex
                  ? 'w-2.5 h-2.5 bg-[#0A131A] dark:bg-white'
                  : 'w-2 h-2 bg-[#0A131A]/20 dark:bg-white/25 hover:bg-[#0A131A]/40 dark:hover:bg-white/45'
              }`}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
