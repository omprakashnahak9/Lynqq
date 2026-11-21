import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Briefcase,
  Check,
  ChevronDown,
  ChevronLeft,
  FileText,
  Gift,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';

export type EarningsCategoryKey =
  | 'sessions'
  | 'retainers'
  | 'reviews'
  | 'workshops'
  | 'audits'
  | 'bonuses';

export interface EarningsEntryItem {
  id: string;
  category: EarningsCategoryKey;
  categoryLabel: string;
  description: string;
  amount: number;
  date: string;
}

interface EarningsMonthDataset {
  month: string;
  entries: EarningsEntryItem[];
}

interface CategoryMeta {
  key: EarningsCategoryKey;
  label: string;
  color: string;
  lightSwatchBorder?: boolean;
}

const CATEGORIES: CategoryMeta[] = [
  {key: 'sessions', label: '1-on-1 Sessions', color: '#E8F87A'},
  {key: 'retainers', label: 'Retainers', color: '#9EF8B2'},
  {key: 'reviews', label: 'Strategy Reviews', color: '#7CE8FF'},
  {key: 'workshops', label: 'Workshops', color: '#7C88FF'},
  {key: 'audits', label: 'Async Audits', color: '#F994E8'},
  {key: 'bonuses', label: 'Tips & Bonuses', color: '#FFFFFF', lightSwatchBorder: true},
];

const HISTORICAL_MONTHS: EarningsMonthDataset[] = [
  {
    month: 'October',
    entries: [
      {
        id: 'oct-1',
        category: 'sessions',
        categoryLabel: '1-on-1 Sessions',
        description: 'Elena V. · Seed GTM & pricing review',
        amount: 720,
        date: 'Oct 29',
      },
      {
        id: 'oct-2',
        category: 'retainers',
        categoryLabel: 'Retainers',
        description: 'Northstar Labs · Monthly advisory',
        amount: 640,
        date: 'Oct 24',
      },
      {
        id: 'oct-3',
        category: 'workshops',
        categoryLabel: 'Workshops',
        description: 'SaaS Packaging Cohort · Live Q&A',
        amount: 420,
        date: 'Oct 19',
      },
      {
        id: 'oct-4',
        category: 'reviews',
        categoryLabel: 'Strategy Reviews',
        description: 'David Kim · Enterprise deck teardown',
        amount: 340,
        date: 'Oct 14',
      },
      {
        id: 'oct-5',
        category: 'audits',
        categoryLabel: 'Async Audits',
        description: 'Lumen AI · Funnel & onboarding audit',
        amount: 210,
        date: 'Oct 08',
      },
      {
        id: 'oct-6',
        category: 'bonuses',
        categoryLabel: 'Tips & Bonuses',
        description: 'Founder referral & session bonus',
        amount: 150,
        date: 'Oct 03',
      },
    ],
  },
  {
    month: 'September',
    entries: [
      {
        id: 'sep-1',
        category: 'retainers',
        categoryLabel: 'Retainers',
        description: 'Kiteworks · Product strategy retainer',
        amount: 600,
        date: 'Sep 28',
      },
      {
        id: 'sep-2',
        category: 'sessions',
        categoryLabel: '1-on-1 Sessions',
        description: 'Priya N. · Pricing tier calibration',
        amount: 480,
        date: 'Sep 21',
      },
      {
        id: 'sep-3',
        category: 'reviews',
        categoryLabel: 'Strategy Reviews',
        description: 'Series A narrative & metrics review',
        amount: 320,
        date: 'Sep 16',
      },
      {
        id: 'sep-4',
        category: 'workshops',
        categoryLabel: 'Workshops',
        description: 'B2B Discovery Playbook session',
        amount: 280,
        date: 'Sep 10',
      },
      {
        id: 'sep-5',
        category: 'audits',
        categoryLabel: 'Async Audits',
        description: 'Payflow · Checkout conversion memo',
        amount: 180,
        date: 'Sep 05',
      },
    ],
  },
];

const NOVEMBER_BASE_ENTRIES: EarningsEntryItem[] = [
  {
    id: 'nov-retainer',
    category: 'retainers',
    categoryLabel: 'Retainers',
    description: 'Veloce Cloud · Monthly founder advisory',
    amount: 580,
    date: 'Nov 15',
  },
  {
    id: 'nov-workshop',
    category: 'workshops',
    categoryLabel: 'Workshops',
    description: 'Enterprise Pricing Roundtable',
    amount: 360,
    date: 'Nov 10',
  },
  {
    id: 'nov-review',
    category: 'reviews',
    categoryLabel: 'Strategy Reviews',
    description: 'Maya Lin · AI Copilot monetization plan',
    amount: 420,
    date: 'Nov 08',
  },
  {
    id: 'nov-audit',
    category: 'audits',
    categoryLabel: 'Async Audits',
    description: 'RelayOps · Self-serve upgrade flow audit',
    amount: 190,
    date: 'Nov 04',
  },
  {
    id: 'nov-bonus',
    category: 'bonuses',
    categoryLabel: 'Tips & Bonuses',
    description: 'Top-rated mentor milestone bonus',
    amount: 210,
    date: 'Nov 02',
  },
];

interface LiveSessionTransaction {
  id: string;
  title: string;
  subtitle: string;
  amount: number;
  date: string;
}

interface EarningsScreenProps {
  isOpen: boolean;
  sessionTransactions: LiveSessionTransaction[];
  onClose: () => void;
}

function renderCategoryIcon(category: EarningsCategoryKey) {
  switch (category) {
    case 'sessions':
      return <Video className="w-4.5 h-4.5" aria-hidden="true" />;
    case 'retainers':
      return <Briefcase className="w-4.5 h-4.5" aria-hidden="true" />;
    case 'reviews':
      return <Sparkles className="w-4.5 h-4.5" aria-hidden="true" />;
    case 'workshops':
      return <Users className="w-4.5 h-4.5" aria-hidden="true" />;
    case 'audits':
      return <FileText className="w-4.5 h-4.5" aria-hidden="true" />;
    case 'bonuses':
      return <Gift className="w-4.5 h-4.5" aria-hidden="true" />;
  }
}

export const EarningsScreen: React.FC<EarningsScreenProps> = ({
  isOpen,
  sessionTransactions,
  onClose,
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string>('November');
  const [monthMenuOpen, setMonthMenuOpen] = useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<EarningsCategoryKey | null>(null);
  const [showAllEntries, setShowAllEntries] = useState<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedCategory(null);
      setMonthMenuOpen(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!monthMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setMonthMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [monthMenuOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (monthMenuOpen) {
          setMonthMenuOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, monthMenuOpen, onClose]);

  const monthDatasets = useMemo<EarningsMonthDataset[]>(() => {
    const liveNovEntries: EarningsEntryItem[] = sessionTransactions.map((tx) => ({
      id: tx.id,
      category: 'sessions',
      categoryLabel: '1-on-1 Sessions',
      description: `${tx.subtitle.split('·')[0].trim()} · ${tx.title}`,
      amount: tx.amount,
      date: tx.date,
    }));

    return [
      {
        month: 'November',
        entries: [...liveNovEntries, ...NOVEMBER_BASE_ENTRIES],
      },
      ...HISTORICAL_MONTHS,
    ];
  }, [sessionTransactions]);

  const activeDataset = useMemo(
    () => monthDatasets.find((d) => d.month === selectedMonth) || monthDatasets[0],
    [monthDatasets, selectedMonth],
  );

  const categoryTotals = useMemo(() => {
    const sums = new Map<EarningsCategoryKey, number>();
    for (const entry of activeDataset.entries) {
      sums.set(entry.category, (sums.get(entry.category) ?? 0) + entry.amount);
    }
    return CATEGORIES.map((cat) => ({
      ...cat,
      total: sums.get(cat.key) ?? 0,
    })).filter((c) => c.total > 0);
  }, [activeDataset]);

  const totalEarned = useMemo(
    () => activeDataset.entries.reduce((acc, item) => acc + item.amount, 0),
    [activeDataset],
  );

  const selectedCategoryMeta = useMemo(
    () => categoryTotals.find((c) => c.key === selectedCategory) || null,
    [categoryTotals, selectedCategory],
  );

  const filteredEntries = useMemo(() => {
    const base = selectedCategory
      ? activeDataset.entries.filter((entry) => entry.category === selectedCategory)
      : activeDataset.entries;
    return showAllEntries ? base : base.slice(0, 4);
  }, [activeDataset, selectedCategory, showAllEntries]);

  // SVG Donut Geometry (radius 88, strokeWidth 24, rounded caps with uniform 14px gap)
  const radius = 88;
  const circumference = 2 * Math.PI * radius;
  const slotGap = categoryTotals.length > 1 ? 38 : 0;
  const drawableLength = Math.max(0, circumference - categoryTotals.length * slotGap);

  const segments = useMemo(() => {
    let cursor = 0;
    return categoryTotals.map((cat) => {
      const length =
        totalEarned > 0
          ? Math.max(6, (cat.total / totalEarned) * drawableLength)
          : 0;
      const offset = cursor;
      cursor += length + slotGap;
      return {
        ...cat,
        length,
        offset,
      };
    });
  }, [categoryTotals, totalEarned, drawableLength, slotGap]);

  if (!isOpen) return null;

  const centerAmount = selectedCategoryMeta ? selectedCategoryMeta.total : totalEarned;
  const centerLabel = selectedCategoryMeta ? selectedCategoryMeta.label : 'Total earnings';

  return (
    <div
      className="safe-top fixed inset-0 z-40 overflow-y-auto bg-[#F7F9FC] dark:bg-[#07090E] text-[#0A131A] dark:text-white transition-colors"
      role="dialog"
      aria-modal="true"
      aria-label="Mentor earnings breakdown"
    >
      <div className="min-h-dvh max-w-md mx-auto px-4 sm:px-5 pt-4 pb-8 pb-safe space-y-6">
        {/* Top Bar: Back + Title + Month Dropdown */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back to wallet"
              className="w-10 h-10 rounded-full bg-white dark:bg-[#141720] border border-[#0A131A]/15 dark:border-white/[0.1] text-[#0A131A] dark:text-white flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#1D212E] active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#0A131A] dark:text-white truncate">
              Earnings
            </h1>
          </div>

          <div className="relative shrink-0" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setMonthMenuOpen((prev) => !prev)}
              aria-expanded={monthMenuOpen}
              aria-label="Select month"
              className="min-h-[40px] px-4 rounded-full bg-white dark:bg-[#141720] border border-[#0A131A]/15 dark:border-white/[0.14] text-xs sm:text-sm font-medium text-[#0A131A] dark:text-white inline-flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-[#1D212E] transition-colors cursor-pointer"
            >
              <span>{selectedMonth}</span>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 dark:text-slate-300 transition-transform duration-150 ${
                  monthMenuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {monthMenuOpen && (
              <div className="absolute right-0 mt-2 w-44 rounded-2xl bg-white dark:bg-[#141824] border border-[#0A131A]/15 dark:border-white/[0.12] shadow-xl py-1.5 z-50">
                {monthDatasets.map((dataset) => {
                  const active = dataset.month === selectedMonth;
                  return (
                    <button
                      key={dataset.month}
                      type="button"
                      onClick={() => {
                        setSelectedMonth(dataset.month);
                        setSelectedCategory(null);
                        setShowAllEntries(false);
                        setMonthMenuOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#0A131A] dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] flex items-center justify-between cursor-pointer"
                    >
                      <span>{dataset.month}</span>
                      {active && (
                        <Check
                          className="w-3.5 h-3.5 text-[#0070FF] dark:text-[#E8F87A]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </header>

        {/* Segmented Pastel Donut Chart */}
        <div className="flex flex-col items-center">
          <div className="relative w-[228px] h-[228px] sm:w-[244px] sm:h-[244px] flex items-center justify-center">
            <svg
              viewBox="0 0 220 220"
              className="w-full h-full -rotate-90 overflow-visible"
              role="img"
              aria-label={`Earnings distribution for ${selectedMonth}`}
            >
              {segments.map((seg) => {
                const isSelected = selectedCategory === seg.key;
                const isDimmed = selectedCategory !== null && !isSelected;
                const strokeColor =
                  seg.key === 'bonuses'
                    ? undefined
                    : seg.color;
                return (
                  <circle
                    key={seg.key}
                    cx="110"
                    cy="110"
                    r={radius}
                    fill="none"
                    stroke={strokeColor}
                    className={`${
                      seg.key === 'bonuses'
                        ? 'stroke-[#0A131A]/85 dark:stroke-white'
                        : ''
                    } cursor-pointer transition-opacity duration-200`}
                    strokeWidth={isSelected ? 27 : 24}
                    strokeLinecap="round"
                    strokeDasharray={`${seg.length} ${circumference}`}
                    strokeDashoffset={-seg.offset}
                    opacity={isDimmed ? 0.28 : 1}
                    onClick={() =>
                      setSelectedCategory((prev) => (prev === seg.key ? null : seg.key))
                    }
                  />
                );
              })}
            </svg>

            {/* Centered Total Readout */}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-6">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {centerLabel}
              </span>
              <span className="mt-1 font-display text-[1.75rem] sm:text-[1.95rem] font-bold tracking-[-0.03em] text-[#0A131A] dark:text-white tabular-nums leading-none">
                Rs {centerAmount.toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            </div>
          </div>

          {/* 2-Row Compact Legend */}
          <div className="mt-4 w-full flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5 px-1">
            {categoryTotals.map((cat) => {
              const isSelected = selectedCategory === cat.key;
              const isDimmed = selectedCategory !== null && !isSelected;
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() =>
                    setSelectedCategory((prev) => (prev === cat.key ? null : cat.key))
                  }
                  className={`inline-flex items-center gap-2 text-xs font-medium transition-opacity cursor-pointer ${
                    isDimmed
                      ? 'opacity-45 text-slate-500 dark:text-slate-400'
                      : 'text-[#0A131A] dark:text-white/90'
                  }`}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      cat.key === 'bonuses'
                        ? 'bg-[#0A131A] dark:bg-white border border-[#0A131A]/20 dark:border-transparent'
                        : ''
                    }`}
                    style={cat.key === 'bonuses' ? undefined : {backgroundColor: cat.color}}
                    aria-hidden="true"
                  />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Recent Earnings List */}
        <section className="space-y-3.5 pt-1" aria-label="Recent earnings">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#0A131A] dark:text-white">
              {selectedCategoryMeta ? `${selectedCategoryMeta.label}` : 'Recent earnings'}
            </h2>
            <div className="flex items-center gap-3">
              {selectedCategory && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory(null)}
                  className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#0A131A] dark:hover:text-white cursor-pointer"
                >
                  All categories
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAllEntries((prev) => !prev)}
                className="text-xs font-semibold text-[#0070FF] dark:text-[#E8F87A] hover:underline cursor-pointer"
              >
                {showAllEntries ? 'Show less' : 'View all'}
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {filteredEntries.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-3 py-1"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="w-11 h-11 rounded-full bg-white dark:bg-[#141720] border border-[#0A131A]/12 dark:border-white/[0.1] text-[#0A131A] dark:text-white flex items-center justify-center shrink-0">
                    {renderCategoryIcon(entry.category)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0A131A] dark:text-white truncate">
                      {entry.categoryLabel}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {entry.description}
                    </p>
                  </div>
                </div>

                <p className="font-display text-sm font-bold text-[#0A131A] dark:text-white tabular-nums text-right shrink-0">
                  +Rs {entry.amount.toFixed(2)}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
