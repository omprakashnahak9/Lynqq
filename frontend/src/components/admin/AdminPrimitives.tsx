import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import { ArrowUp, ChevronLeft, ChevronRight, Info, X } from 'lucide-react';

/* ── motion vocabulary: fast arrival, calm architectural settle ────────── */
export const EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1];
export const BACK: [number, number, number, number] = [0.22, 1, 0.36, 1];

/* ── formatters ────────────────────────────────────────────────────────── */
export const inr = (n: number) => `Rs ${Math.round(n).toLocaleString('en-IN')}`;
export const inrCompact = (n: number) => {
  if (n >= 100000) return `Rs ${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `Rs ${(n / 1000).toFixed(1)}k`;
  return `Rs ${Math.round(n).toLocaleString('en-IN')}`;
};
export const num = (n: number) => Math.round(n).toLocaleString('en-US');
export const pct = (n: number, d = 0) => `${(n * 100).toFixed(d)}%`;

export const initialsOf = (name: string) =>
  name
    .replace(/&/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('') || 'LQ';

export const hueFromString = (str: string) => {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) % 360;
  }
  // Keep avatars anchored in a cohesive slate/cobalt/teal/indigo editorial band
  const band = [208, 218, 196, 228, 184, 240, 202, 172];
  return band[Math.abs(hash) % band.length] ?? 214;
};

export const formatDate = (date: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(date));

export function relTimeFromIso(iso: string): string {
  const diffMin = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${Math.round(diffMin)}m ago`;
  if (diffMin < 1440) return `${Math.round(diffMin / 60)}h ago`;
  const days = Math.round(diffMin / 1440);
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days}d ago`;
  return formatDate(iso);
}

export const fillY = (v: number, max: number) =>
  (1 - Math.min(1, max > 0 ? v / max : 0)) * 100;

/* ── Scoped LYNQQ Admin stylesheet (Corbel architecture × LYNQQ palette) ─ */
export const ADMIN_STYLE = `
.la{
  --la-bg:#eef3fa;--la-mesh-a:rgba(0,112,255,.15);--la-mesh-b:rgba(115,235,255,.20);--la-mesh-c:rgba(142,192,255,.24);
  --la-glass:rgba(255,255,255,.72);--la-glass-2:rgba(255,255,255,.86);--la-glass-3:#ffffff;--la-rim:rgba(255,255,255,.94);
  --la-float:#fcfdff;--la-surface:#ffffff;--la-surface-2:rgba(241,246,253,.72);
  --la-well:rgba(10,19,26,.055);--la-line:rgba(10,19,26,.085);--la-line-2:rgba(10,19,26,.15);
  --la-shadow:0 1px 0 rgba(255,255,255,.85) inset,0 24px 48px -32px rgba(10,32,80,.24);
  --la-shadow-pop:0 26px 60px -18px rgba(8,22,56,.30),0 2px 6px rgba(8,22,56,.08);
  --la-text:#0a131a;--la-muted:#4a5a6b;--la-faint:#68798c;
  --la-primary:#0070ff;--la-primary-2:#73ebff;--la-primary-ink:#0b3ea8;--la-primary-soft:rgba(0,112,255,.11);
  --la-pill:#0a131a;--la-on-pill:#f7faff;--la-dock:rgba(255,255,255,.88);--la-on-dock:#0a131a;
  --la-tile-hero:linear-gradient(150deg,#dfeeff 0%,#eff6ff 56%,#ffffff 100%);
  --la-tile-2:#ffffff;--la-tile-3:#e6effa;--la-tile-4:#dce8f8;
  --la-ocean:linear-gradient(160deg,#ffffff 0%,#f3f8ff 58%,#e6f1ff 100%);
  --la-oc-1:#0070ff;--la-oc-2:#60a5fa;--la-oc-3:#0ea5e9;
  --la-c1:#0070ff;--la-c2:#60a5fa;--la-c3:#0ea5e9;--la-c4:#1648d8;--la-c5:#73ebff;
  --la-hatch:rgba(10,19,26,.13);--la-hatch-bg:rgba(10,19,26,.028);
  --la-heat-0:#e4ecf6;--la-heat-1:#c4dcf8;--la-heat-2:#7db8fb;--la-heat-3:#2c82f7;--la-heat-4:#0b42b8;
  --la-up:#0f7a58;--la-up-soft:#d9f4ea;--la-down:#c53b3b;--la-down-soft:#fce3e3;
  --la-warn:#a16207;--la-warn-soft:#fef3c7;--la-sea:#0b5698;--la-sea-soft:#dbeafe;
  color-scheme:light;color:var(--la-text);background:var(--la-bg);
  font-family:var(--font-sans);
  font-size:14px;font-weight:500;line-height:1.45;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased;
}
.la[data-theme="dark"]{
  --la-bg:#030408;--la-mesh-a:rgba(22,72,216,.34);--la-mesh-b:rgba(0,112,255,.18);--la-mesh-c:rgba(115,235,255,.11);
  --la-glass:rgba(12,18,34,.72);--la-glass-2:rgba(18,27,48,.78);--la-glass-3:rgba(28,41,72,.92);--la-rim:rgba(255,255,255,.085);
  --la-float:#0c1324;--la-surface:#0a1020;--la-surface-2:rgba(255,255,255,.045);
  --la-well:rgba(255,255,255,.065);--la-line:rgba(255,255,255,.085);--la-line-2:rgba(255,255,255,.16);
  --la-shadow:0 1px 0 rgba(255,255,255,.05) inset,0 24px 48px -30px rgba(0,0,0,.78);
  --la-shadow-pop:0 26px 64px -16px rgba(0,0,0,.80),0 0 0 1px rgba(255,255,255,.09);
  --la-text:#f3f7ff;--la-muted:#9eb0c9;--la-faint:#7d91ad;
  --la-primary:#4d9bff;--la-primary-2:#73ebff;--la-primary-ink:#93c5fd;--la-primary-soft:rgba(77,155,255,.16);
  --la-pill:#f3f7ff;--la-on-pill:#071022;--la-dock:rgba(13,20,38,.86);--la-on-dock:#f3f7ff;
  --la-tile-hero:linear-gradient(148deg,#0c246b 0%,#1648d8 58%,#0070ff 100%);
  --la-tile-2:rgba(17,25,45,.88);--la-tile-3:rgba(13,21,38,.90);--la-tile-4:rgba(10,17,31,.92);
  --la-ocean:linear-gradient(160deg,#071028 0%,#0b1e54 55%,#1540b8 100%);
  --la-oc-1:#73ebff;--la-oc-2:#60a5fa;--la-oc-3:#ffffff;
  --la-c1:#4d9bff;--la-c2:#73ebff;--la-c3:#38bdf8;--la-c4:#818cf8;--la-c5:#93c5fd;
  --la-hatch:rgba(147,197,253,.20);--la-hatch-bg:rgba(77,155,255,.045);
  --la-heat-0:#0d1527;--la-heat-1:#122952;--la-heat-2:#17438d;--la-heat-3:#1c64d8;--la-heat-4:#73ebff;
  --la-up:#5eead4;--la-up-soft:rgba(94,234,212,.14);--la-down:#fda4af;--la-down-soft:rgba(253,164,175,.14);
  --la-warn:#fcd34d;--la-warn-soft:rgba(252,211,77,.14);--la-sea:#7dd3fc;--la-sea-soft:rgba(125,211,252,.14);
  color-scheme:dark;
}
@layer components {
  .la *,.la *::before,.la *::after{box-sizing:border-box}
  .la button{cursor:pointer}
  .la :focus-visible{outline:2px solid var(--la-primary);outline-offset:2px}
  .la-muted{color:var(--la-muted)}.la-faint{color:var(--la-faint)}
  .la-pane{position:relative;min-width:0;border-radius:24px;background:var(--la-glass);box-shadow:inset 0 0 0 1px var(--la-rim),var(--la-shadow);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}
  .la-float{background:var(--la-float);box-shadow:var(--la-shadow-pop),inset 0 0 0 1px var(--la-line)}
  .la-well{background:var(--la-well)}
  .la-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:40px;padding:0 16px;border-radius:999px;background:var(--la-glass-2);box-shadow:inset 0 0 0 1px var(--la-line-2);color:var(--la-text);font-weight:600;font-size:13.5px;white-space:nowrap;transition:background-color .2s,color .2s,transform .15s}
  .la-btn:hover{background:var(--la-glass-3)}
  .la-btn:disabled{opacity:.5;cursor:not-allowed}
  .la-btn-ink{background:var(--la-pill);color:var(--la-on-pill);box-shadow:none}
  .la-btn-ink:hover{background:color-mix(in srgb,var(--la-pill) 85%,var(--la-primary))}
  .la-btn-cobalt{background:linear-gradient(135deg,#0070ff 0%,#1648d8 100%);color:#ffffff;box-shadow:0 10px 24px -12px rgba(0,112,255,.7)}
  .la-btn-cobalt:hover{filter:brightness(1.08)}
  .la-btn-danger{background:var(--la-down-soft);color:var(--la-down);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--la-down) 25%,transparent)}
  .la-btn-danger:hover{filter:brightness(.97)}
  .la-btn-ghost{background:transparent;box-shadow:none;color:var(--la-muted)}
  .la-btn-ghost:hover{background:var(--la-well);color:var(--la-text)}
  .la-input{width:100%;height:40px;padding:0 14px;border:0;border-radius:999px;background:var(--la-glass-2);box-shadow:inset 0 0 0 1px var(--la-line-2);color:var(--la-text);font:inherit;font-size:13.5px;transition:box-shadow .2s}
  .la-input::placeholder{color:var(--la-faint)}
  .la-input:focus{outline:none;box-shadow:inset 0 0 0 1.5px var(--la-primary)}
  .la-av{display:inline-grid;place-items:center;flex:none;border-radius:50%;font-weight:700;letter-spacing:.02em;
    background:hsl(var(--h) 74% 90%);color:hsl(var(--h) 62% 24%)}
  .la[data-theme="dark"] .la-av{background:hsl(var(--h) 42% 22%);color:hsl(var(--h) 90% 84%)}
  .la-delta{display:inline-flex;align-items:center;gap:2px;height:21px;padding:0 8px 0 6px;border-radius:999px;background:var(--la-up-soft);color:var(--la-up);font-size:11px;font-weight:700}
  .la-delta.is-down{background:var(--la-down-soft);color:var(--la-down)}
  .la-delta.is-down svg{transform:rotate(180deg)}
  .la-delta.is-warn{background:var(--la-warn-soft);color:var(--la-warn)}
  .la-tile{border-radius:24px;transition:box-shadow .25s}
  .la-tile-hero{
    --la-well:rgba(0,112,255,.10);--la-line:rgba(0,112,255,.14);--la-line-2:rgba(0,112,255,.22);
    --la-c2:#93c5fd;
    background:var(--la-tile-hero);color:var(--la-text);
    box-shadow:inset 0 0 0 1px rgba(0,112,255,.15),var(--la-shadow);
  }
  .la[data-theme="dark"] .la-tile-hero{
    --la-text:#f6faff;--la-muted:rgba(240,246,255,.78);--la-faint:rgba(220,234,255,.68);
    --la-well:rgba(255,255,255,.14);--la-line:rgba(255,255,255,.15);--la-line-2:rgba(255,255,255,.24);
    --la-surface:#0b1c48;--la-up:#73f2ca;--la-up-soft:rgba(115,242,202,.16);--la-down:#ffb0b8;--la-down-soft:rgba(255,176,184,.18);
    --la-warn:#fde68a;--la-warn-soft:rgba(253,230,138,.18);
    --la-primary:#73ebff;--la-primary-ink:#ffffff;--la-c1:#73ebff;--la-c2:rgba(255,255,255,.34);--la-c3:#73ebff;
    box-shadow:inset 0 1px 0 rgba(255,255,255,.16),0 22px 44px -26px rgba(7,22,68,.55);
  }
  .la-tile-2{background:var(--la-tile-2);box-shadow:inset 0 0 0 1px var(--la-rim),var(--la-shadow)}
  .la-tile-3{background:var(--la-tile-3);box-shadow:inset 0 0 0 1px var(--la-line)}
  .la-tile-4{background:var(--la-tile-4);box-shadow:inset 0 0 0 1px var(--la-line)}
  .la-ocean{
    --la-well:rgba(0,112,255,.10);--la-line:rgba(0,112,255,.13);--la-line-2:rgba(0,112,255,.22);
    --la-surface:#ffffff;--la-primary:#0070ff;--la-primary-ink:#0b3ea8;
    --la-c1:var(--la-oc-1);--la-c2:var(--la-oc-2);--la-c4:var(--la-oc-3);
    background:var(--la-ocean);color:var(--la-text);border-radius:24px;
    box-shadow:inset 0 0 0 1px rgba(0,112,255,.14),var(--la-shadow);
  }
  .la[data-theme="dark"] .la-ocean{
    --la-text:#f6faff;--la-muted:rgba(232,242,255,.76);--la-faint:rgba(210,226,250,.66);
    --la-well:rgba(255,255,255,.12);--la-line:rgba(255,255,255,.14);--la-line-2:rgba(255,255,255,.24);
    --la-surface:#08163a;--la-up:#73f2ca;--la-up-soft:rgba(115,242,202,.16);--la-down:#ffb0b8;--la-down-soft:rgba(255,176,184,.18);
    --la-primary:#ffffff;--la-primary-ink:#ffffff;--la-c1:var(--la-oc-1);--la-c2:var(--la-oc-2);--la-c4:var(--la-oc-3);
    box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 26px 52px -28px rgba(5,16,52,.65);
  }
  .la-hatch{background:repeating-linear-gradient(-45deg,var(--la-hatch) 0 2px,transparent 2px 7px),var(--la-hatch-bg)}
  .la-lens{background:linear-gradient(180deg,var(--la-primary-2),var(--la-primary) 42%,var(--la-primary-ink));box-shadow:inset 0 1px 0 rgba(255,255,255,.4),0 10px 24px -10px rgba(0,112,255,.55)}
  .la-tip{background:#0a131a;color:#f6faff;box-shadow:var(--la-shadow-pop);border:1px solid rgba(255,255,255,.12)}
  .la[data-theme="dark"] .la-tip{background:#f3f7ff;color:#071022;border-color:rgba(10,19,26,.1)}
  .la-tip .is-up{color:#5eead4}.la-tip .is-down{color:#fda4af}
  .la[data-theme="dark"] .la-tip .is-up{color:#0b7a56}.la[data-theme="dark"] .la-tip .is-down{color:#c53b3b}
  .la-mesh i{position:absolute;border-radius:50%;filter:blur(72px);opacity:.95}
  .la-mesh i:nth-child(1){width:58vmax;height:58vmax;left:-16vmax;top:-22vmax;background:radial-gradient(closest-side,var(--la-mesh-a),transparent);animation:la-drift-a 28s ease-in-out infinite alternate}
  .la-mesh i:nth-child(2){width:64vmax;height:64vmax;right:-20vmax;bottom:-26vmax;background:radial-gradient(closest-side,var(--la-mesh-b),transparent);animation:la-drift-b 34s ease-in-out infinite alternate}
  .la-mesh i:nth-child(3){width:44vmax;height:44vmax;right:10vmax;top:-14vmax;background:radial-gradient(closest-side,var(--la-mesh-c),transparent);animation:la-drift-c 24s ease-in-out infinite alternate}
  .la-ping::after{content:'';position:absolute;inset:-4px;border-radius:50%;border:1.5px solid currentColor;opacity:0;animation:la-ping 2.2s cubic-bezier(.2,.6,.3,1) infinite}
  .la-dock-btn{position:relative;display:grid;place-items:center;width:44px;height:44px;border-radius:50%;opacity:.76;transition:opacity .2s,background-color .2s}
  .la-dock-btn:hover,.la-dock-btn:focus-visible,.la-dock-btn[aria-current="page"],.la-dock-btn[aria-expanded="true"]{opacity:1;background:rgba(10,19,26,.08)}
  .la[data-theme="dark"] .la-dock-btn:hover,.la[data-theme="dark"] .la-dock-btn:focus-visible,.la[data-theme="dark"] .la-dock-btn[aria-current="page"],.la[data-theme="dark"] .la-dock-btn[aria-expanded="true"]{background:rgba(255,255,255,.14)}
  .la-dock-btn[aria-current="page"]::after{content:'';position:absolute;right:3px;top:50%;width:5px;height:5px;margin-top:-2.5px;border-radius:50%;background:#0070ff}
  .la[data-theme="dark"] .la-dock-btn[aria-current="page"]::after{background:#73ebff}
  .la-tipr{position:absolute;left:calc(100% + 14px);top:50%;translate:0 -50%;padding:6px 11px;border-radius:10px;background:var(--la-float);color:var(--la-text);box-shadow:var(--la-shadow-pop);font-size:12.5px;font-weight:600;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .18s}
  .la-dock-btn:hover .la-tipr,.la-dock-btn:focus-visible .la-tipr{opacity:1}
  @media (max-width:1023.98px){
    .la-dock-btn[aria-current="page"]::after{right:auto;left:50%;top:auto;bottom:3px;margin:0 0 0 -2.5px}
    .la-tipr{display:none}
  }
  .la-row{transition:background-color .15s}
  .la-row:hover{background:var(--la-surface-2)}
}
@keyframes la-drift-a{to{transform:translate3d(6vmax,5vmax,0) scale(1.07)}}
@keyframes la-drift-b{to{transform:translate3d(-6vmax,-4vmax,0) scale(1.09)}}
@keyframes la-drift-c{to{transform:translate3d(-5vmax,6vmax,0) scale(.94)}}
@keyframes la-ping{0%{transform:scale(.4);opacity:.9}80%,100%{transform:scale(1.6);opacity:0}}
@media (prefers-reduced-motion:reduce){.la-mesh i,.la-ping::after{animation:none}}
::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}
`;

/* ── Primitives ────────────────────────────────────────────────────────── */
export function AdminAvatar({
  name,
  avatarUrl,
  size = 34,
  ring = false,
}: {
  name: string;
  avatarUrl?: string | null;
  size?: number;
  ring?: boolean;
}) {
  const hue = hueFromString(name);
  const ringStyle = ring ? '0 0 0 2px var(--la-bg)' : undefined;
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt=""
        aria-hidden="true"
        className="flex-none rounded-full object-cover"
        style={{ width: size, height: size, boxShadow: ringStyle }}
      />
    );
  }
  return (
    <span
      className="la-av"
      style={
        {
          ['--h' as string]: String(hue),
          width: size,
          height: size,
          fontSize: size <= 28 ? 10.5 : 12,
          boxShadow: ringStyle,
        } as CSSProperties
      }
      aria-hidden="true"
    >
      {initialsOf(name)}
    </span>
  );
}

export function Count({
  value,
  format,
  duration = 1.15,
  delay = 0,
  className,
}: {
  value: number;
  format: (n: number) => string;
  duration?: number;
  delay?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const ctrl = animate(mv, value, { duration, delay, ease: [0.33, 1, 0.68, 1] });
    return () => ctrl.stop();
  }, [value, duration, delay, reduce, mv]);
  return <motion.span className={className}>{text}</motion.span>;
}

export function Odometer({ value }: { value: number }) {
  const s = num(value);
  return (
    <span className="inline-flex h-[1.3em] overflow-hidden leading-[1.3]" aria-hidden="true">
      {[...s].map((ch, i) =>
        /\d/.test(ch) ? (
          <span key={s.length - i} className="inline-block h-[1.3em] w-[.6em] overflow-hidden text-center">
            <motion.span
              className="flex flex-col"
              initial={false}
              animate={{ y: `${-Number(ch) * 1.3}em` }}
              transition={{ duration: 0.85, ease: EXPO }}
            >
              {'0123456789'.split('').map((d) => (
                <span key={d} className="h-[1.3em]">
                  {d}
                </span>
              ))}
            </motion.span>
          </span>
        ) : (
          <span key={`s${s.length - i}`}>{ch}</span>
        ),
      )}
    </span>
  );
}

export function DeltaBadge({
  label,
  tone = 'up',
  showArrow = true,
}: {
  label: string;
  tone?: 'up' | 'down' | 'warn';
  showArrow?: boolean;
}) {
  const cls =
    tone === 'down' ? 'is-down' : tone === 'warn' ? 'is-warn' : '';
  return (
    <span className={`la-delta ${cls}`}>
      {showArrow && tone !== 'warn' && <ArrowUp size={11} strokeWidth={2.5} aria-hidden="true" />}
      {label}
    </span>
  );
}

export function InfoDot({ text }: { text: string }) {
  return (
    <span
      className="la-faint inline-grid place-items-center rounded-full"
      tabIndex={0}
      role="note"
      aria-label={text}
      title={text}
    >
      <Info size={14} aria-hidden="true" />
    </span>
  );
}

export function StatusDot({
  label,
  tone,
}: {
  label: string;
  tone: 'up' | 'warn' | 'down' | 'sea';
}) {
  const dotColor =
    tone === 'up'
      ? 'var(--la-up)'
      : tone === 'down'
        ? 'var(--la-down)'
        : tone === 'sea'
          ? 'var(--la-primary)'
          : 'var(--la-warn)';
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-semibold">
      <span className="h-2 w-2 rounded-full" style={{ background: dotColor }} aria-hidden="true" />
      {label}
    </span>
  );
}

export function Segmented<T extends string>({
  items,
  value,
  onChange,
  label,
  small = false,
  tabs = false,
  counts,
}: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  small?: boolean;
  tabs?: boolean;
  counts?: Partial<Record<T, number>>;
}) {
  const i = Math.max(0, items.findIndex((x) => x.id === value));
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const n = (i + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length;
    const next = items[n];
    if (!next) return;
    onChange(next.id);
    const btn = e.currentTarget.querySelectorAll('button')[n];
    btn?.focus();
  };
  return (
    <div
      role={tabs ? 'tablist' : 'group'}
      aria-label={label}
      onKeyDown={onKey}
      className="la-well relative inline-grid auto-cols-fr grid-flow-col rounded-full p-[3px]"
    >
      <span
        className="pointer-events-none absolute inset-y-[3px] left-[3px]"
        style={{ width: `calc((100% - 6px) / ${items.length})` }}
        aria-hidden="true"
      >
        <motion.span
          className="block h-full rounded-full bg-[var(--la-glass-3)] shadow-[0_2px_10px_rgba(10,32,80,.12)] [.la[data-theme=dark]_&]:bg-white/14"
          initial={false}
          animate={{ x: `${i * 100}%` }}
          transition={{ duration: 0.48, ease: EXPO }}
        />
      </span>
      {items.map((it) => {
        const on = it.id === value;
        const n = counts?.[it.id];
        return (
          <button
            key={it.id}
            type="button"
            role={tabs ? 'tab' : undefined}
            aria-selected={tabs ? on : undefined}
            aria-pressed={tabs ? undefined : on}
            tabIndex={tabs && !on ? -1 : 0}
            onClick={() => onChange(it.id)}
            className={`relative z-[1] inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors ${
              small ? 'h-7 px-3 text-xs' : 'h-8 px-3.5 text-[12.5px]'
            } ${on ? '' : 'la-muted hover:text-[var(--la-text)]'}`}
          >
            {it.label}
            {n !== undefined && (
              <span
                className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-[18px] transition-colors ${
                  on
                    ? 'bg-[var(--la-primary-soft)] text-[var(--la-primary-ink)]'
                    : 'la-well la-faint'
                }`}
              >
                {n}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface PillItem<T extends string> {
  id: T;
  label: string;
  count?: number;
  attrs?: ButtonHTMLAttributes<HTMLButtonElement>;
}

/** Corbel liquid-stretch PillTabs: two edges travel independently via clipPath. */
export function PillTabs<T extends string>({
  items,
  value,
  onSelect,
  label,
}: {
  items: PillItem<T>[];
  value: T | null;
  onSelect: (v: T) => void;
  label: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const l = useMotionValue(0);
  const r = useMotionValue(0);
  const t = useMotionValue(0);
  const b = useMotionValue(0);
  const op = useMotionValue(0);
  const clip = useTransform([l, r, t, b], ([a, c, d, e]) => `inset(${d}px ${c}px ${e}px ${a}px round 999px)`);
  const prev = useRef<[number, number] | null>(null);
  const reduce = useReducedMotion();

  const place = useCallback(
    (animated: boolean) => {
      const box = track.current;
      if (!box) return;
      const el = value ? box.querySelector<HTMLElement>(`[data-tab="${value}"]`) : null;
      if (!el || !el.offsetWidth) {
        animate(op, 0, { duration: 0.2 });
        prev.current = null;
        return;
      }
      const W = box.scrollWidth;
      const H = box.offsetHeight;
      const L0 = el.offsetLeft;
      const R0 = W - (el.offsetLeft + el.offsetWidth);
      t.set(el.offsetTop);
      b.set(H - (el.offsetTop + el.offsetHeight));
      const p = prev.current;
      prev.current = [L0, R0];
      if (!animated || reduce || !p) {
        l.set(L0);
        r.set(R0);
        animate(op, 1, { duration: p || !animated ? 0 : 0.25 });
        return;
      }
      animate(op, 1, { duration: 0.2 });
      const right = L0 > p[0];
      animate(l, L0, { duration: right ? 0.54 : 0.35, ease: right ? IN_OUT : BACK });
      animate(r, R0, { duration: right ? 0.35 : 0.54, ease: right ? BACK : IN_OUT });
    },
    [value, reduce, l, r, t, b, op],
  );

  useLayoutEffect(() => {
    place(true);
  }, [place]);

  useEffect(() => {
    const box = track.current;
    if (!box) return;
    const ro = new ResizeObserver(() => place(false));
    ro.observe(box);
    return () => ro.disconnect();
  }, [place]);

  const renderRow = (copy: boolean) =>
    items.map((it) => {
      const on = it.id === value;
      const inner = (
        <>
          {it.label}
          {it.count !== undefined && it.count > 0 ? (
            <span
              className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-4 ${
                copy
                  ? 'bg-white/20 [.la[data-theme=dark]_&]:bg-black/15'
                  : 'la-well'
              }`}
            >
              {it.count}
            </span>
          ) : null}
        </>
      );
      const cls =
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2.5 text-[13.5px] font-semibold';
      return copy ? (
        <span key={it.id} className={cls}>
          {inner}
        </span>
      ) : (
        <button
          key={it.id}
          type="button"
          data-tab={it.id}
          aria-current={on ? 'page' : undefined}
          {...it.attrs}
          onClick={() => onSelect(it.id)}
          className={`${cls} relative z-[1] transition-colors ${on ? '' : 'hover:bg-[var(--la-well)]'}`}
        >
          {inner}
        </button>
      );
    });

  return (
    <nav
      aria-label={label}
      className="min-w-0 max-w-full overflow-x-auto rounded-full bg-[var(--la-glass)] shadow-[inset_0_0_0_1px_var(--la-rim),var(--la-shadow)] backdrop-blur-md"
    >
      <div ref={track} className="relative flex w-max gap-0.5 p-1">
        {renderRow(false)}
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[2] flex gap-0.5 bg-[var(--la-pill)] p-1 text-[var(--la-on-pill)]"
          style={{ clipPath: clip, opacity: op }}
        >
          {renderRow(true)}
        </motion.span>
      </div>
    </nav>
  );
}

export function RiseTitle({ text }: { text: string }) {
  const words = text.split(' ');
  let n = 0;
  return (
    <h1
      aria-label={text}
      className="font-display whitespace-nowrap text-[28px] font-bold leading-[1.06] tracking-[-0.03em] lg:text-[clamp(28px,2.3vw,36px)]"
    >
      {words.map((w, wi) => (
        <span key={`${text}-${wi}`} aria-hidden="true">
          <span className="-mb-[.08em] inline-block overflow-hidden pb-[.08em] align-top">
            {[...w].map((c, ci) => {
              const d = n++ * 0.018;
              return (
                <motion.span
                  key={ci}
                  className="inline-block"
                  initial={{ y: '110%' }}
                  animate={{ y: 0 }}
                  transition={{ duration: 0.72, ease: EXPO, delay: d }}
                >
                  {c}
                </motion.span>
              );
            })}
          </span>
          {wi < words.length - 1 ? ' ' : null}
        </span>
      ))}
    </h1>
  );
}

export function Land({
  i = 0,
  className = '',
  children,
  label,
}: {
  i?: number;
  className?: string;
  children: ReactNode;
  label?: string;
}) {
  return (
    <motion.section
      aria-label={label}
      className={className}
      initial={{ opacity: 0, y: 22, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.82, ease: EXPO, delay: 0.04 + i * 0.065 }}
    >
      {children}
    </motion.section>
  );
}

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (e) setSize({ w: e.contentRect.width, h: e.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/* ── Mini Visualizations for the 4 Bento KPI Tiles ────────────────────── */
export function MiniBars({ values, delay = 0.35 }: { values: number[]; delay?: number }) {
  const safe = values.length ? values : [1, 2, 3];
  const max = Math.max(1, ...safe);
  return (
    <span className="flex h-[42px] items-stretch gap-[5px]">
      {safe.map((v, i) => (
        <span key={i} className="la-well relative w-[13px] overflow-hidden rounded-[5px]">
          <motion.span
            className="absolute inset-0 rounded-[5px]"
            style={{ background: i === safe.length - 1 ? 'var(--la-primary)' : 'var(--la-c2)' }}
            initial={{ y: '100%' }}
            animate={{ y: `${fillY(Math.max(max * 0.16, v * 0.92), max)}%` }}
            transition={{ duration: 0.95, ease: EXPO, delay: delay + i * 0.08 }}
          />
        </span>
      ))}
    </span>
  );
}

export function SparkLine({ points, delay = 0.35 }: { points: number[]; delay?: number }) {
  const id = useId().replace(/:/g, '');
  const safe = points.length >= 2 ? points : [0, 0, 1, 1, 2, 2, 3, 3];
  const lo = Math.min(...safe) * 0.85;
  const hi = Math.max(lo + 1, ...safe);
  const xy = safe.map(
    (v, i) => [4 + i * (76 / Math.max(1, safe.length - 1)), 34 - ((v - lo) / (hi - lo)) * 28] as const,
  );
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const end = xy[xy.length - 1] ?? [80, 20];
  return (
    <svg viewBox="0 0 84 40" className="h-10 w-[84px] overflow-visible">
      <defs>
        <linearGradient id={`${id}g`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--la-c1)', stopOpacity: 0.28 }} />
          <stop offset="1" style={{ stopColor: 'var(--la-c1)', stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <motion.path
        d={`${line} L80 40 L4 40 Z`}
        fill={`url(#${id}g)`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.75, delay: delay + 0.45 }}
      />
      <motion.path
        d={line}
        fill="none"
        stroke="var(--la-c1)"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.2, ease: IN_OUT, delay }}
      />
      <motion.circle
        cx={end[0]}
        cy={end[1]}
        r={3.2}
        fill="var(--la-surface)"
        stroke="var(--la-c1)"
        strokeWidth={2.2}
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ duration: 0.45, ease: BACK, delay: delay + 1.0 }}
      />
    </svg>
  );
}

export function MiniRing({ share, delay = 0.35 }: { share: number; delay?: number }) {
  const clamped = Math.max(0, Math.min(1, share));
  return (
    <span className="relative h-[46px] w-[46px]">
      <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90">
        <circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--la-well)" />
        <motion.circle
          cx="22"
          cy="22"
          r="17"
          fill="none"
          strokeWidth={5}
          stroke="var(--la-primary)"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: clamped }}
          transition={{ duration: 1.3, ease: IN_OUT, delay }}
        />
      </svg>
      <b className="absolute inset-0 grid place-items-center text-[11px] font-bold">
        <Count value={clamped * 100} format={(n) => `${Math.round(n)}%`} duration={1.3} delay={delay} />
      </b>
    </span>
  );
}

export function Equaliser({ values, delay = 0.35 }: { values: number[]; delay?: number }) {
  return (
    <span className="flex h-[42px] items-stretch gap-[3px]">
      {values.map((v, i) => (
        <span key={i} className="la-well relative w-[5px] overflow-hidden rounded-[3px]">
          <motion.span
            className="absolute inset-0 rounded-[3px]"
            style={{ background: i === values.length - 1 ? 'var(--la-primary)' : 'var(--la-c2)' }}
            initial={{ y: '100%' }}
            animate={{ y: `${fillY(Math.max(0.14, v), 1)}%` }}
            transition={{ duration: 0.85, ease: EXPO, delay: delay + i * 0.035 }}
          />
        </span>
      ))}
    </span>
  );
}

/* ── Semicircular 31-tick Health Gauge ─────────────────────────────────── */
const TICKS = 31;
const GAUGE_ARC = 'M30 125 A90 90 0 0 1 210 125';
const TICK_LINES = Array.from({ length: TICKS }, (_, i) => {
  const a = Math.PI - (i / (TICKS - 1)) * Math.PI;
  const r1 = 104;
  const r2 = i % 5 === 0 ? 113 : 109;
  return {
    x1: 120 + r1 * Math.cos(a),
    y1: 125 - r1 * Math.sin(a),
    x2: 120 + r2 * Math.cos(a),
    y2: 125 - r2 * Math.sin(a),
  };
});

export function HealthGauge({
  score,
  badgeText,
  badgeTone = 'up',
  subtitle = 'of 100 points',
}: {
  score: number;
  badgeText: string;
  badgeTone?: 'up' | 'down' | 'warn';
  subtitle?: string;
}) {
  const id = useId().replace(/:/g, '');
  const reduce = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, score));
  const v = useMotionValue(0);
  const first = useRef(true);
  useEffect(() => {
    if (reduce) {
      v.set(clamped);
      return;
    }
    const c = animate(v, clamped, { duration: 1.55, delay: first.current ? 0.35 : 0, ease: IN_OUT });
    first.current = false;
    return () => c.stop();
  }, [clamped, reduce, v]);

  const len = useTransform(v, (x) => x / 100);
  const kx = useTransform(v, (x) => 120 + 90 * Math.cos(Math.PI - (x / 100) * Math.PI));
  const ky = useTransform(v, (x) => 125 - 90 * Math.sin(Math.PI - (x / 100) * Math.PI));
  const txt = useTransform(v, (x) => String(Math.round(x)));
  const [lit, setLit] = useState(-1);
  useMotionValueEvent(v, 'change', (x) => {
    const n = x > 0.5 ? Math.round((x / 100) * (TICKS - 1)) : -1;
    setLit((p) => (p === n ? p : n));
  });

  return (
    <div className="relative mx-auto mt-0.5 w-full max-w-[290px]">
      <svg
        viewBox="0 0 240 136"
        className="block h-auto w-full overflow-visible"
        role="img"
        aria-label={`Platform health score ${Math.round(clamped)} of 100`}
      >
        <defs>
          <linearGradient id={`${id}g`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" style={{ stopColor: 'var(--la-c2)' }} />
            <stop offset=".55" style={{ stopColor: 'var(--la-c1)' }} />
            <stop offset="1" style={{ stopColor: 'var(--la-c4)' }} />
          </linearGradient>
        </defs>
        <g>
          {TICK_LINES.map((t, i) => (
            <line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke="var(--la-primary)"
              strokeWidth={2}
              strokeLinecap="round"
              style={{ opacity: i <= lit ? 0.85 : 0.15, transition: 'opacity .25s' }}
            />
          ))}
        </g>
        <path d={GAUGE_ARC} fill="none" stroke="var(--la-well)" strokeWidth={16} strokeLinecap="round" />
        <motion.path
          d={GAUGE_ARC}
          fill="none"
          stroke={`url(#${id}g)`}
          strokeWidth={16}
          strokeLinecap="round"
          style={{ pathLength: len }}
        />
        <motion.circle r={10} cx={kx} cy={ky} fill="var(--la-surface)" stroke="var(--la-primary)" strokeWidth={3} />
        <motion.circle r={4} cx={kx} cy={ky} fill="var(--la-primary)" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 grid justify-items-center gap-0.5">
        <p className="flex items-center gap-1.5">
          <motion.b className="font-display text-[36px] font-bold leading-none tracking-[-0.035em]">
            {txt}
          </motion.b>
          <DeltaBadge label={badgeText} tone={badgeTone} showArrow={badgeTone !== 'warn'} />
        </p>
        <small className="la-faint text-xs">{subtitle}</small>
      </div>
    </div>
  );
}

/* ── Floating Apple/Corbel Side Sheet ──────────────────────────────────── */
export function SideSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => closeRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70]">
          <motion.div
            className="absolute inset-0 bg-[rgba(5,12,28,.34)] backdrop-blur-[6px] [.la[data-theme=dark]_&]:bg-black/65"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : 'Details'}
            className="la-float absolute bottom-3 right-3 top-3 flex w-[min(490px,calc(100vw-24px))] flex-col overflow-hidden rounded-[28px] max-sm:inset-0 max-sm:w-full max-sm:rounded-none"
            initial={{ x: '105%' }}
            animate={{ x: 0 }}
            exit={{ x: '105%' }}
            transition={{ duration: 0.52, ease: EXPO }}
          >
            <div className="flex items-start gap-3 border-b border-[var(--la-line)] px-[22px] py-5">
              <div className="min-w-0 flex-1">
                <h2 className="font-display truncate text-[21px] font-bold tracking-[-0.02em]">{title}</h2>
                {subtitle && <p className="la-faint mt-0.5 truncate text-[12.5px]">{subtitle}</p>}
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="la-muted ml-auto grid h-9 w-9 flex-none place-items-center rounded-full transition-colors hover:bg-[var(--la-well)] hover:text-[var(--la-text)]"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="grid flex-1 content-start gap-[18px] overflow-y-auto p-[22px]">{children}</div>
            {footer && (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--la-line)] px-[22px] py-3.5 max-sm:pb-[max(14px,env(safe-area-inset-bottom))]">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ── Compact Pill Pagination ───────────────────────────────────────────── */
export function AdminPagination({
  page,
  limit,
  total,
  onPage,
}: {
  page: number;
  limit: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--la-glass-2)] p-1 shadow-[inset_0_0_0_1px_var(--la-line-2)] text-xs font-semibold">
      <button
        type="button"
        aria-label="Previous page"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        className="grid h-7 w-7 place-items-center rounded-full transition-colors hover:bg-[var(--la-well)] disabled:opacity-35"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span className="px-2 tabular-nums">
        {page} / {pages}
      </span>
      <button
        type="button"
        aria-label="Next page"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
        className="grid h-7 w-7 place-items-center rounded-full transition-colors hover:bg-[var(--la-well)] disabled:opacity-35"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
