import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  BACK,
  Count,
  DeltaBadge,
  EXPO,
  IN_OUT,
  InfoDot,
  Segmented,
  fillY,
  inr,
  inrCompact,
  num,
  useSize,
} from './AdminPrimitives';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAYPARTS = ['12 AM – 8 AM', '8 AM – 12 PM', '12 PM – 4 PM', '4 PM – 12 AM'];
const DAYPART_SHORT = ['12–8a', '8a–12p', '12–4p', '4p–12a'];

export interface MonthlyBucket {
  monthIndex: number;
  signups: number;
  applications: number;
  payoutAmount: number;
  payoutCount: number;
  feedbackCount: number;
  sessionsCompleted: number;
  /** Gross completed-session billing that month, ₹ (server aggregate). */
  revenue?: number;
  /** Platform commission retained that month, ₹ (server aggregate). */
  commission?: number;
  /** Net mentor earnings credited that month, ₹ (server aggregate). */
  mentorEarnings?: number;
}

/** Corbel 12-month diagonal-hatched bar chart with gliding cobalt lens & floating dark tooltip. */
export function MonthlyActivityChart({
  year,
  onYearChange,
  years,
  buckets,
  mode,
}: {
  year: number;
  onYearChange: (y: number) => void;
  years: [number, number];
  buckets: MonthlyBucket[];
  mode: 'activity' | 'payouts';
}) {
  const currentMonth = new Date().getMonth();
  const [pinned, setPinned] = useState(currentMonth);
  const [shown, setShown] = useState(currentMonth);
  const [capKey, setCapKey] = useState(0);
  const [entered, setEntered] = useState(false);
  const [plotRef, plot] = useSize<HTMLDivElement>();
  const colsRef = useRef<HTMLDivElement>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  const reduce = useReducedMotion();

  useEffect(() => {
    const t = window.setTimeout(() => setEntered(true), reduce ? 0 : 1200);
    return () => window.clearTimeout(t);
  }, [reduce]);

  const values = buckets.map((b) =>
    mode === 'payouts' ? b.payoutAmount : b.signups + b.applications + b.feedbackCount,
  );
  const rawMax = Math.max(1, ...values);
  const axisTop = (() => {
    if (mode === 'payouts') {
      const steps = [1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000];
      const step = steps.find((s) => s * 4 >= rawMax * 1.15) ?? Math.ceil((rawMax * 1.15) / 4);
      return step * 4;
    }
    const steps = [2, 5, 10, 15, 25, 50, 100, 250];
    const step = steps.find((s) => s * 4 >= rawMax * 1.18) ?? Math.ceil((rawMax * 1.18) / 4);
    return step * 4;
  })();

  const total = values.reduce((a, b) => a + b, 0);
  const activeMonths = values.filter((v) => v > 0).length || 1;
  const avg = total / Math.max(activeMonths, year === new Date().getFullYear() ? currentMonth + 1 : 12);

  const selectedBucket = buckets[shown] ?? {
    monthIndex: shown,
    signups: 0,
    applications: 0,
    payoutAmount: 0,
    payoutCount: 0,
    feedbackCount: 0,
    sessionsCompleted: 0,
  };
  const v = values[shown] ?? 0;
  const H = plot.h || 236;
  const barTop = (H * fillY(v, axisTop)) / 100;
  const tipY = Math.max(-8, Math.min(H - 108, barTop - 100));

  const nearest = (x: number) => {
    const box = colsRef.current?.getBoundingClientRect();
    if (!box || !box.width) return shown;
    return Math.max(0, Math.min(11, Math.floor(((x - box.left) / box.width) * 12)));
  };

  const onKey = (i: number) => (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const n =
      e.key === 'ArrowRight'
        ? i + 1
        : e.key === 'ArrowLeft'
          ? i - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? 11
              : -1;
    if (n < 0 || n > 11) return;
    e.preventDefault();
    setPinned(n);
    setShown(n);
    btns.current[n]?.focus();
  };

  const glide = entered ? { duration: 0.52, ease: EXPO } : { duration: 0.65, ease: EXPO, delay: 0.9 };

  return (
    <>
      <header className="mb-3.5 flex min-h-8 flex-wrap items-center gap-x-2.5 gap-y-1">
        <h2 className="font-display flex items-center gap-1.5 text-[15px] font-bold">
          {mode === 'payouts' ? 'Payout volume' : 'Platform activity'}
          <InfoDot
            text={
              mode === 'payouts'
                ? 'Monthly mentor withdrawal volume requested across LYNQQ.'
                : 'Combined monthly member signups, mentor applications, and session feedback.'
            }
          />
        </h2>
        <span className="la-faint text-[12.5px] max-sm:order-3 max-sm:w-full">
          {mode === 'payouts' ? `${inr(total)} in ${year}` : `${num(total)} recorded events in ${year}`}
        </span>
        <div className="ml-auto">
          <Segmented
            small
            label="Year"
            items={[
              { id: String(years[0]), label: String(years[0]) },
              { id: String(years[1]), label: String(years[1]) },
            ]}
            value={String(year)}
            onChange={(y) => onYearChange(Number(y))}
          />
        </div>
      </header>

      <div className="relative pb-7">
        <div ref={plotRef} className="relative h-[236px] max-sm:h-[208px]">
          {/* Horizontal dashed grid + animated y-axis labels */}
          <div className="absolute inset-0 flex flex-col justify-between" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="relative h-0 pl-12 max-sm:pl-10">
                <motion.i
                  className="block origin-left border-t border-dashed border-[var(--la-line-2)]"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 1.0, ease: EXPO, delay: 0.4 + i * 0.05 }}
                />
                <span className="la-faint absolute -top-2 left-0 w-10 text-right text-[11px] max-sm:w-9">
                  <Count
                    value={axisTop * (1 - i / 4)}
                    format={(n) =>
                      mode === 'payouts'
                        ? n < 1
                          ? 'Rs 0'
                          : inrCompact(n)
                        : String(Math.round(n))
                    }
                    duration={0.85}
                  />
                </span>
              </div>
            ))}
          </div>

          {/* Dashed average guide */}
          <motion.div
            className="pointer-events-none absolute left-12 right-0 top-0 z-[2] h-0 border-t-[1.5px] border-dashed border-[var(--la-c2)] max-sm:left-10"
            initial={{ opacity: 0, y: H }}
            animate={{ opacity: 1, y: H * (1 - Math.min(1, avg / axisTop)) }}
            transition={{ duration: 0.95, ease: EXPO, delay: entered ? 0.1 : 1.0 }}
            aria-hidden="true"
          >
            <span className="absolute -top-[21px] right-0 rounded-md bg-[var(--la-sea-soft)] px-[7px] py-px text-[11px] font-semibold text-[var(--la-sea)]">
              avg {mode === 'payouts' ? inrCompact(avg) : avg.toFixed(1)}
            </span>
          </motion.div>

          {/* 12 month columns */}
          <div
            ref={colsRef}
            role="group"
            aria-label={`Monthly breakdown for ${year}. Use arrow keys to inspect each month.`}
            className="absolute inset-y-0 left-12 right-0 grid grid-cols-12 max-sm:left-10"
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse') {
                const i = nearest(e.clientX);
                if (i !== shown) setShown(i);
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') setShown(pinned);
            }}
            onClick={(e) => {
              const i = nearest(e.clientX);
              setPinned(i);
              setShown(i);
              setCapKey((k) => k + 1);
            }}
          >
            {/* Gliding active gradient lens bar */}
            <motion.div
              className="pointer-events-none absolute inset-y-0 left-0 z-[1] flex justify-center"
              style={{ width: 'calc(100% / 12)' }}
              initial={{ x: '0%', opacity: 0 }}
              animate={{ x: `${shown * 100}%`, opacity: 1 }}
              transition={{ x: glide, opacity: { duration: 0.3, delay: entered ? 0 : 0.9 } }}
              aria-hidden="true"
            >
              <span className="relative h-full w-[min(30px,66%)] overflow-hidden rounded-full">
                <motion.span
                  className="la-lens absolute inset-0 rounded-full"
                  initial={{ y: '100%' }}
                  animate={{ y: `${fillY(Math.max(axisTop * 0.08, v), axisTop)}%` }}
                  transition={entered ? { duration: 0.55, ease: EXPO } : { duration: 0.75, ease: EXPO, delay: 0.95 }}
                >
                  <motion.span
                    key={capKey}
                    className="absolute left-1/2 top-[7px] -ml-[5px] h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_0_4px_rgba(255,255,255,.3)]"
                    initial={{ scale: capKey ? 1.7 : 1 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: 0.55, ease: BACK }}
                  />
                </motion.span>
              </span>
            </motion.div>

            {MONTHS.map((m, i) => {
              const barVal = values[i] ?? 0;
              return (
                <button
                  key={m}
                  ref={(el) => {
                    btns.current[i] = el;
                  }}
                  type="button"
                  tabIndex={i === pinned ? 0 : -1}
                  aria-label={`${m} ${year}: ${mode === 'payouts' ? inr(barVal) : `${barVal} events`}`}
                  onFocus={() => setShown(i)}
                  onBlur={() => setShown(pinned)}
                  onKeyDown={onKey(i)}
                  className="group relative flex h-full justify-center rounded-[10px] focus-visible:outline-offset-[-2px]"
                >
                  <span className="relative h-full w-[min(30px,66%)] overflow-hidden rounded-full">
                    <motion.span
                      className="la-hatch absolute inset-0 rounded-full"
                      initial={{ y: '100%' }}
                      animate={{
                        y: `${fillY(barVal > 0 ? Math.max(axisTop * 0.08, barVal) : axisTop * 0.04, axisTop)}%`,
                      }}
                      transition={{
                        duration: entered ? 0.7 : 1.0,
                        ease: EXPO,
                        delay: (entered ? 0.04 : 0.45) + i * (entered ? 0.025 : 0.04),
                      }}
                    />
                  </span>
                  <motion.span
                    className={`absolute -bottom-[25px] text-[11px] transition-colors ${
                      i === shown ? 'font-bold text-[var(--la-text)]' : 'la-faint'
                    }`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.4 + i * 0.025 }}
                  >
                    {m}
                  </motion.span>
                </button>
              );
            })}

            {/* Floating tooltip gliding smoothly with the lens */}
            <motion.div
              className="pointer-events-none absolute left-0 top-0 z-[3]"
              style={{ width: 'calc(100% / 12)' }}
              initial={{ x: '0%', y: tipY, opacity: 0, scale: 0.92 }}
              animate={{ x: `${shown * 100}%`, y: tipY, opacity: 1, scale: 1 }}
              transition={{
                x: glide,
                y: glide,
                opacity: { duration: 0.35, delay: entered ? 0 : 1.2 },
                scale: { duration: 0.45, ease: BACK, delay: entered ? 0 : 1.2 },
              }}
              aria-hidden="true"
            >
              <motion.div
                className="la-tip absolute left-1/2 top-0 min-w-[172px] rounded-2xl px-3.5 py-2.5 text-xs"
                initial={false}
                animate={{ x: `-${10 + (shown / 11) * 80}%` }}
                transition={glide}
              >
                <p className="mb-1.5 flex items-center justify-between gap-2 font-bold">
                  <span>
                    {MONTHS[shown]} {year}
                  </span>
                  {shown === currentMonth && year === new Date().getFullYear() && (
                    <em className="rounded-md bg-[#0070ff]/25 px-1.5 py-px text-[10px] font-semibold not-italic text-[#73ebff] [.la[data-theme=dark]_&]:text-[#0b42b8]">
                      Current
                    </em>
                  )}
                </p>
                <dl className="m-0 grid gap-1">
                  <div className="flex justify-between gap-4">
                    <dt className="opacity-70">Members</dt>
                    <dd className="m-0 font-semibold">{selectedBucket.signups}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="opacity-70">Applications</dt>
                    <dd className="m-0 font-semibold">{selectedBucket.applications}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="opacity-70">Payouts</dt>
                    <dd className="m-0 font-semibold is-up">{inrCompact(selectedBucket.payoutAmount)}</dd>
                  </div>
                </dl>
              </motion.div>
            </motion.div>
          </div>
        </div>
      </div>
    </>
  );
}

/** Corbel 4×7 weekday × daypart interactive activity heatmap. */
export function ActivityHeatmap({ grid }: { grid: number[][] }) {
  const max = Math.max(1, ...grid.flat());
  const level = (v: number) => (v <= 0 ? 0 : Math.max(1, Math.ceil((v / max) * 4)));
  const [hot, setHot] = useState<{ r: number; c: number; x: number; y: number } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    first.current = false;
  }, []);

  const show = (r: number, c: number, el: HTMLElement) => {
    const card = cardRef.current?.getBoundingClientRect();
    const rc = el.getBoundingClientRect();
    if (!card) return;
    setHot({ r, c, x: rc.left - card.left + rc.width / 2, y: rc.top - card.top });
  };

  return (
    <div ref={cardRef} className="relative">
      <header className="mb-3.5 flex min-h-8 items-center gap-2.5">
        <h2 className="font-display flex items-center gap-1.5 text-[15px] font-bold">
          Activity by time
          <InfoDot text="When members sign up, submit applications, request payouts, and leave feedback." />
        </h2>
        <div className="la-faint ml-auto flex items-center gap-1 text-[11px]" aria-hidden="true">
          <span className="mx-[3px]">0</span>
          {[0, 1, 2, 3, 4].map((l) => (
            <i
              key={l}
              className={`h-3.5 w-3.5 rounded ${l >= 3 ? 'max-sm:hidden' : ''}`}
              style={{ background: `var(--la-heat-${l})` }}
            />
          ))}
          <span className="mx-[3px]">{max}+</span>
        </div>
      </header>

      <div
        className="grid grid-cols-[96px_repeat(7,minmax(0,1fr))] items-center gap-[7px] max-md:grid-cols-[48px_repeat(7,minmax(0,1fr))] max-md:gap-[5px]"
        role="img"
        aria-label="Platform activity heatmap by weekday and time of day"
        onPointerLeave={() => setHot(null)}
      >
        <span />
        {DAYS.map((d) => (
          <span key={d} className="la-faint text-center text-[11px] font-semibold">
            {d}
          </span>
        ))}
        {grid.map((row, r) => (
          <div key={r} className="contents">
            <span className="la-faint whitespace-nowrap text-[11px]">
              <span className="max-md:hidden">{DAYPARTS[r]}</span>
              <span className="md:hidden">{DAYPART_SHORT[r]}</span>
            </span>
            {row.map((v, c) => (
              <span key={c} className="h-8 max-md:h-[26px]" onPointerEnter={(e) => show(r, c, e.currentTarget)}>
                <motion.i
                  className="block h-full rounded-[10px] max-md:rounded-[7px]"
                  style={{
                    background: `var(--la-heat-${level(v)})`,
                    boxShadow:
                      hot && hot.r === r && hot.c === c
                        ? '0 0 0 2px var(--la-surface), 0 0 0 3.5px var(--la-primary)'
                        : undefined,
                    transition: 'background-color .3s, box-shadow .2s',
                  }}
                  initial={first.current ? { scale: 0.35, opacity: 0 } : { scale: 0.7, opacity: 0.5 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.65, ease: BACK, delay: first.current ? 0.45 + (r * 7 + c) * 0.02 : 0.08 }}
                />
              </span>
            ))}
          </div>
        ))}
      </div>

      <AnimatePresence>
        {hot && (
          <motion.div
            className="la-tip pointer-events-none absolute left-0 top-0 z-[3] grid gap-px whitespace-nowrap rounded-xl px-3 py-1.5 text-xs"
            initial={{ opacity: 0, scale: 0.94, x: hot.x, y: hot.y - 52 }}
            animate={{ opacity: 1, scale: 1, x: hot.x, y: hot.y - 52 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{
              x: { duration: 0.3, ease: BACK },
              y: { duration: 0.3, ease: BACK },
              default: { duration: 0.22, ease: BACK },
            }}
            style={{ translateX: '-50%' }}
            aria-hidden="true"
          >
            <b className="font-bold">{num(grid[hot.r]?.[hot.c] ?? 0)} events</b>
            <span className="opacity-70">
              {DAYS[hot.c]}, {DAYPARTS[hot.r]}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Corbel interactive segmented SVG Donut with clickable/hoverable breakdown legend. */
const GAP = 1.6;
export function PlatformDonut({
  title,
  tip,
  total,
  badgeText,
  badgeTone = 'up',
  parts,
  valueFormat = num,
}: {
  title: string;
  tip: string;
  total: number;
  badgeText: string;
  badgeTone?: 'up' | 'down' | 'warn';
  parts: { label: string; value: number }[];
  valueFormat?: (n: number) => string;
}) {
  const [focus, setFocus] = useState(-1);
  const first = useRef(true);
  useEffect(() => {
    first.current = false;
  }, []);

  const denom = Math.max(1, parts.reduce((sum, p) => sum + p.value, 0));
  let acc = 0;
  const segs = parts.map((p) => {
    const len = (p.value / denom) * 100;
    const s = { start: acc, len };
    acc += len;
    return s;
  });
  const big = parts.reduce((b, p, j) => (p.value > (parts[b]?.value ?? -1) ? j : b), 0);
  const k = focus < 0 ? big : focus;
  const activePart = parts[k];

  return (
    <>
      <header className="mb-3.5 flex min-h-8 items-center">
        <h2 className="font-display flex items-center gap-1.5 text-[15px] font-bold">
          {title} <InfoDot text={tip} />
        </h2>
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)_164px] items-center gap-[18px] max-sm:grid-cols-1">
        <div className="min-w-0">
          <p className="font-display text-[26px] font-bold leading-[1.1] tracking-[-0.025em]">
            <Count value={total} format={valueFormat} duration={1.15} delay={first.current ? 0.55 : 0.1} />
          </p>
          <p className="la-faint mt-1.5 flex items-center gap-1.5 text-[12.5px]">
            <DeltaBadge label={badgeText} tone={badgeTone} showArrow={false} />
          </p>
          <ul className="m-0 mt-3.5 grid list-none gap-0.5 p-0">
            {parts.map((part, i) => (
              <li key={part.label}>
                <button
                  type="button"
                  aria-pressed={focus === i}
                  onPointerEnter={() => setFocus(i)}
                  onPointerLeave={() => setFocus(-1)}
                  onFocus={() => setFocus(i)}
                  onBlur={() => setFocus(-1)}
                  onClick={() => setFocus((f) => (f === i ? -1 : i))}
                  className={`-ml-2 flex w-full items-center gap-[9px] rounded-[10px] px-2 py-1.5 transition-[background-color,opacity] duration-200 hover:bg-[var(--la-well)] ${
                    focus >= 0 && focus !== i ? 'opacity-40' : ''
                  }`}
                >
                  <i
                    className="h-2.5 w-2.5 flex-none rounded-[3px]"
                    style={{ background: `var(--la-c${(i % 4) + 1})` }}
                  />
                  <span className="la-muted flex-1 text-left text-[12.5px]">{part.label}</span>
                  <b className="text-[12.5px] font-bold">
                    <Count value={part.value} format={valueFormat} duration={1.0} delay={first.current ? 0.55 : 0.1} />
                  </b>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative aspect-square w-[164px] max-sm:row-start-1 max-sm:w-40 max-sm:justify-self-center">
          <svg viewBox="0 0 160 160" className="block h-full w-full overflow-visible" role="img" aria-label={title}>
            <circle cx="80" cy="80" r="62" fill="none" stroke="var(--la-well)" strokeWidth={20} />
            {segs.map((s, i) =>
              s.len > 0.5 ? (
                <motion.circle
                  key={i}
                  cx="80"
                  cy="80"
                  r="62"
                  fill="none"
                  strokeWidth={20}
                  stroke={`var(--la-c${(i % 4) + 1})`}
                  className="cursor-pointer"
                  onPointerEnter={() => setFocus(i)}
                  onPointerLeave={() => setFocus(-1)}
                  initial={{ pathLength: 0, rotate: -90 }}
                  animate={{
                    pathLength: Math.max(0.01, s.len - GAP) / 100,
                    rotate: -90 + (s.start + GAP / 2) * 3.6,
                    opacity: focus < 0 || focus === i ? 1 : 0.32,
                    scale: focus === i ? 1.05 : 1,
                  }}
                  transition={{
                    pathLength: { duration: first.current ? 1.0 : 0.8, ease: IN_OUT, delay: first.current ? 0.5 + i * 0.14 : 0.08 },
                    rotate: { duration: first.current ? 1.0 : 0.8, ease: IN_OUT, delay: first.current ? 0.5 + i * 0.14 : 0.08 },
                    default: { duration: 0.4, ease: BACK },
                  }}
                  style={{ originX: '50%', originY: '50%' }}
                />
              ) : null,
            )}
          </svg>
          <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
            <b className="font-display text-[26px] font-bold leading-[1.1] tracking-[-0.03em]">
              <Count
                value={activePart && total > 0 ? (activePart.value / denom) * 100 : 0}
                format={(n) => `${Math.round(n)}%`}
                duration={0.6}
              />
            </b>
            <small className="la-faint max-w-[92px] truncate text-xs">{activePart?.label ?? '—'}</small>
          </div>
        </div>
      </div>
    </>
  );
}

/** 12-month Commission (30%) & Completed Sessions analytics bar chart. */
export function CommissionMonthlyChart({
  year,
  onYearChange,
  years,
  buckets,
  monthlyCommission,
  commissionPercent,
  mode,
  onModeChange,
}: {
  year: number;
  onYearChange: (y: number) => void;
  years: [number, number];
  buckets: MonthlyBucket[];
  monthlyCommission: number[];
  commissionPercent: number;
  mode: 'commission' | 'sessions';
  onModeChange: (next: 'commission' | 'sessions') => void;
}) {
  const currentMonth = new Date().getMonth();
  const [pinned, setPinned] = useState(currentMonth);
  const [shown, setShown] = useState(currentMonth);
  const [capKey, setCapKey] = useState(0);
  const [entered, setEntered] = useState(false);
  const [plotRef, plot] = useSize<HTMLDivElement>();
  const colsRef = useRef<HTMLDivElement>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  const reduce = useReducedMotion();

  useEffect(() => {
    const t = window.setTimeout(() => setEntered(true), reduce ? 0 : 1200);
    return () => window.clearTimeout(t);
  }, [reduce]);

  const values = buckets.map((b, idx) =>
    mode === 'commission' ? (monthlyCommission[idx] ?? 0) : b.sessionsCompleted,
  );
  const rawMax = Math.max(1, ...values);
  const axisTop = (() => {
    if (mode === 'commission') {
      const steps = [500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000];
      const step = steps.find((s) => s * 4 >= rawMax * 1.15) ?? Math.ceil((rawMax * 1.15) / 4);
      return step * 4;
    }
    const steps = [2, 5, 10, 15, 25, 50, 100, 250];
    const step = steps.find((s) => s * 4 >= rawMax * 1.18) ?? Math.ceil((rawMax * 1.18) / 4);
    return step * 4;
  })();

  const total = values.reduce((a, b) => a + b, 0);
  const activeMonths = values.filter((v) => v > 0).length || 1;
  const avg = total / Math.max(activeMonths, year === new Date().getFullYear() ? currentMonth + 1 : 12);

  const selectedBucket = buckets[shown] ?? {
    monthIndex: shown,
    signups: 0,
    applications: 0,
    payoutAmount: 0,
    payoutCount: 0,
    feedbackCount: 0,
    sessionsCompleted: 0,
  };
  const selectedCommission = monthlyCommission[shown] ?? 0;
  const v = values[shown] ?? 0;
  const H = plot.h || 236;
  const barTop = (H * fillY(v, axisTop)) / 100;
  const tipY = Math.max(-8, Math.min(H - 116, barTop - 108));

  const nearest = (x: number) => {
    const box = colsRef.current?.getBoundingClientRect();
    if (!box || !box.width) return shown;
    return Math.max(0, Math.min(11, Math.floor(((x - box.left) / box.width) * 12)));
  };

  const onKey = (i: number) => (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const n =
      e.key === 'ArrowRight'
        ? i + 1
        : e.key === 'ArrowLeft'
          ? i - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? 11
              : -1;
    if (n < 0 || n > 11) return;
    e.preventDefault();
    setPinned(n);
    setShown(n);
    btns.current[n]?.focus();
  };

  const glide = entered ? { duration: 0.52, ease: EXPO } : { duration: 0.65, ease: EXPO, delay: 0.9 };

  return (
    <>
      <header className="mb-3.5 flex min-h-8 flex-wrap items-center gap-x-2.5 gap-y-2">
        <h2 className="font-display flex items-center gap-1.5 text-[15px] font-bold">
          {mode === 'commission' ? `Monthly ${commissionPercent}% revenue` : 'Completed billable sessions'}
          <InfoDot
            text={
              mode === 'commission'
                ? `Estimated monthly platform revenue (${commissionPercent}%) distributed from completed sessions and payout volume in ${year}.`
                : `Completed 1-on-1 consultations settled in ${year} that generate platform revenue.`
            }
          />
        </h2>
        <span className="la-faint text-[12.5px] max-sm:order-3 max-sm:w-full">
          {mode === 'commission'
            ? `${inr(total)} in ${year}`
            : `${num(total)} completed sessions in ${year}`}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Segmented
            small
            label="Revenue metric"
            items={[
              { id: 'commission', label: `${commissionPercent}% Revenue` },
              { id: 'sessions', label: 'Sessions' },
            ]}
            value={mode}
            onChange={(next) => onModeChange(next as 'commission' | 'sessions')}
          />
          <Segmented
            small
            label="Year"
            items={[
              { id: String(years[0]), label: String(years[0]) },
              { id: String(years[1]), label: String(years[1]) },
            ]}
            value={String(year)}
            onChange={(y) => onYearChange(Number(y))}
          />
        </div>
      </header>

      <div className="relative pb-7">
        <div ref={plotRef} className="relative h-[236px] max-sm:h-[208px]">
          <div className="absolute inset-0 flex flex-col justify-between" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="relative h-0 pl-12 max-sm:pl-10">
                <motion.i
                  className="block origin-left border-t border-dashed border-[var(--la-line-2)]"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 1.0, ease: EXPO, delay: 0.4 + i * 0.05 }}
                />
                <span className="la-faint absolute -top-2 left-0 w-10 text-right text-[11px] max-sm:w-9">
                  <Count
                    value={axisTop * (1 - i / 4)}
                    format={(n) =>
                      mode === 'commission'
                        ? n < 1
                          ? 'Rs 0'
                          : inrCompact(n)
                        : String(Math.round(n))
                    }
                    duration={0.85}
                  />
                </span>
              </div>
            ))}
          </div>

          <motion.div
            className="pointer-events-none absolute left-12 right-0 top-0 z-[2] h-0 border-t-[1.5px] border-dashed border-[var(--la-c2)] max-sm:left-10"
            initial={{ opacity: 0, y: H }}
            animate={{ opacity: 1, y: H * (1 - Math.min(1, avg / axisTop)) }}
            transition={{ duration: 0.95, ease: EXPO, delay: entered ? 0.1 : 1.0 }}
            aria-hidden="true"
          >
            <span className="absolute -top-[21px] right-0 rounded-md bg-[var(--la-sea-soft)] px-[7px] py-px text-[11px] font-semibold text-[var(--la-sea)]">
              avg {mode === 'commission' ? inrCompact(avg) : avg.toFixed(1)}
            </span>
          </motion.div>

          <div
            ref={colsRef}
            role="group"
            aria-label={`Monthly revenue breakdown for ${year}. Use arrow keys to inspect each month.`}
            className="absolute inset-y-0 left-12 right-0 grid grid-cols-12 max-sm:left-10"
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse') {
                const i = nearest(e.clientX);
                if (i !== shown) setShown(i);
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') setShown(pinned);
            }}
            onClick={(e) => {
              const i = nearest(e.clientX);
              setPinned(i);
              setShown(i);
              setCapKey((k) => k + 1);
            }}
          >
            <motion.div
              className="pointer-events-none absolute inset-y-0 left-0 z-[1] flex justify-center"
              style={{ width: 'calc(100% / 12)' }}
              initial={{ x: '0%', opacity: 0 }}
              animate={{ x: `${shown * 100}%`, opacity: 1 }}
              transition={{ x: glide, opacity: { duration: 0.3, delay: entered ? 0 : 0.9 } }}
              aria-hidden="true"
            >
              <span className="relative h-full w-[min(30px,66%)] overflow-hidden rounded-full">
                <motion.span
                  className="la-lens absolute inset-0 rounded-full"
                  initial={{ y: '100%' }}
                  animate={{ y: `${fillY(Math.max(axisTop * 0.08, v), axisTop)}%` }}
                  transition={entered ? { duration: 0.55, ease: EXPO } : { duration: 0.75, ease: EXPO, delay: 0.95 }}
                >
                  <motion.span
                    key={capKey}
                    className="absolute left-1/2 top-[7px] -ml-[5px] h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_0_4px_rgba(255,255,255,.3)]"
                    initial={{ scale: capKey ? 1.7 : 1 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: 0.55, ease: BACK }}
                  />
                </motion.span>
              </span>
            </motion.div>

            {MONTHS.map((m, i) => {
              const barVal = values[i] ?? 0;
              return (
                <button
                  key={m}
                  ref={(el) => {
                    btns.current[i] = el;
                  }}
                  type="button"
                  tabIndex={i === pinned ? 0 : -1}
                  aria-label={`${m} ${year}: ${mode === 'commission' ? inr(barVal) : `${barVal} sessions`}`}
                  onFocus={() => setShown(i)}
                  onBlur={() => setShown(pinned)}
                  onKeyDown={onKey(i)}
                  className="group relative flex h-full justify-center rounded-[10px] focus-visible:outline-offset-[-2px]"
                >
                  <span className="relative h-full w-[min(30px,66%)] overflow-hidden rounded-full">
                    <motion.span
                      className="la-hatch absolute inset-0 rounded-full"
                      initial={{ y: '100%' }}
                      animate={{
                        y: `${fillY(barVal > 0 ? Math.max(axisTop * 0.08, barVal) : axisTop * 0.04, axisTop)}%`,
                      }}
                      transition={{
                        duration: entered ? 0.7 : 1.0,
                        ease: EXPO,
                        delay: (entered ? 0.04 : 0.45) + i * (entered ? 0.025 : 0.04),
                      }}
                    />
                  </span>
                  <motion.span
                    className={`absolute -bottom-[25px] text-[11px] transition-colors ${
                      i === shown ? 'font-bold text-[var(--la-text)]' : 'la-faint'
                    }`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.4 + i * 0.025 }}
                  >
                    {m}
                  </motion.span>
                </button>
              );
            })}

            <motion.div
              className="pointer-events-none absolute left-0 top-0 z-[3]"
              style={{ width: 'calc(100% / 12)' }}
              initial={{ x: '0%', y: tipY, opacity: 0, scale: 0.92 }}
              animate={{ x: `${shown * 100}%`, y: tipY, opacity: 1, scale: 1 }}
              transition={{
                x: glide,
                y: glide,
                opacity: { duration: 0.35, delay: entered ? 0 : 1.2 },
                scale: { duration: 0.45, ease: BACK, delay: entered ? 0 : 1.2 },
              }}
              aria-hidden="true"
            >
              <motion.div
                className="la-tip absolute left-1/2 top-0 min-w-[186px] rounded-2xl px-3.5 py-2.5 text-xs"
                initial={false}
                animate={{ x: `-${10 + (shown / 11) * 80}%` }}
                transition={glide}
              >
                <p className="mb-1.5 flex items-center justify-between gap-2 font-bold">
                  <span>
                    {MONTHS[shown]} {year}
                  </span>
                  {shown === currentMonth && year === new Date().getFullYear() && (
                    <em className="rounded-md bg-[#0070ff]/25 px-1.5 py-px text-[10px] font-semibold not-italic text-[#73ebff] [.la[data-theme=dark]_&]:text-[#0b42b8]">
                      Current
                    </em>
                  )}
                </p>
                <dl className="m-0 grid gap-1">
                  <div className="flex justify-between gap-4">
                    <dt className="opacity-70">{commissionPercent}% Revenue</dt>
                    <dd className="m-0 font-semibold is-up">{inrCompact(selectedCommission)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="opacity-70">Sessions</dt>
                    <dd className="m-0 font-semibold">{selectedBucket.sessionsCompleted}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="opacity-70">Mentor payouts</dt>
                    <dd className="m-0 font-semibold">{inrCompact(selectedBucket.payoutAmount)}</dd>
                  </div>
                </dl>
              </motion.div>
            </motion.div>
          </div>
        </div>
      </div>
    </>
  );
}
