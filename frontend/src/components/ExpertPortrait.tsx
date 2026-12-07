import React, {useEffect, useState} from 'react';
import type {PostMediaVariant, PortraitVariant} from '../data/lynqqCatalog';

interface ExpertPortraitProps {
  variant: PortraitVariant;
  className?: string;
  /** Optional SVG crop behaviour, e.g. "xMidYMin slice" for full-bleed art. */
  preserveAspectRatio?: string;
}

const PORTRAIT_CONFIGS: Record<
  PortraitVariant,
  {
    bgStart: string;
    bgEnd: string;
    skin: string;
    skinShadow: string;
    hair: string;
    outfit: string;
    collar?: string;
    beard?: boolean;
    longHair?: boolean;
  }
> = {
  elena: {
    bgStart: '#7BB6C9',
    bgEnd: '#4E8CA3',
    skin: '#F3C7AD',
    skinShadow: '#E0AC8E',
    hair: '#6A3A28',
    outfit: '#F8FAFC',
    collar: '#CBD5E1',
  },
  marcus: {
    bgStart: '#63B8FF',
    bgEnd: '#2B83F6',
    skin: '#EBC0A4',
    skinShadow: '#D4A080',
    hair: '#1F242D',
    outfit: '#151923',
    beard: true,
  },
  nadia: {
    bgStart: '#94B8E8',
    bgEnd: '#5B84C4',
    skin: '#DFAC8E',
    skinShadow: '#C78F6F',
    hair: '#2B1F1C',
    outfit: '#E8A89A',
    longHair: true,
  },
  david: {
    bgStart: '#6DD5FA',
    bgEnd: '#2980B9',
    skin: '#EAC1A3',
    skinShadow: '#D1A07E',
    hair: '#141923',
    outfit: '#1E293B',
    collar: '#94A3B8',
  },
  claire: {
    bgStart: '#81A9FF',
    bgEnd: '#3B6BE8',
    skin: '#F5CDB4',
    skinShadow: '#DFAC90',
    hair: '#8D5836',
    outfit: '#0F172A',
    longHair: true,
  },
};

export const ExpertPortrait: React.FC<ExpertPortraitProps> = ({
  variant,
  className = 'w-full h-full',
  preserveAspectRatio,
}) => {
  const cfg = PORTRAIT_CONFIGS[variant];
  const gradId = `portrait-bg-${variant}`;

  return (
    <svg
      viewBox="0 0 160 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio={preserveAspectRatio}
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={cfg.bgStart} />
          <stop offset="100%" stopColor={cfg.bgEnd} />
        </linearGradient>
      </defs>
      <rect width="160" height="160" fill={`url(#${gradId})`} />

      {/* Subtle studio backlight */}
      <circle cx="80" cy="70" r="56" fill="#FFFFFF" fillOpacity="0.14" />

      {/* Long back hair if applicable */}
      {cfg.longHair && (
        <path
          d="M44 74 C42 42 54 24 80 24 C106 24 118 42 116 74 L120 124 L40 124 Z"
          fill={cfg.hair}
        />
      )}

      {/* Shoulders & Outfit */}
      <path
        d="M20 160 C24 126 46 112 80 112 C114 112 136 126 140 160 Z"
        fill={cfg.outfit}
      />

      {/* Collar detail */}
      {cfg.collar && (
        <path
          d="M64 113 L80 138 L96 113"
          stroke={cfg.collar}
          strokeWidth="2.5"
          strokeLinejoin="round"
          fill="none"
        />
      )}

      {/* Neck */}
      <rect x="68" y="92" width="24" height="28" rx="10" fill={cfg.skinShadow} />

      {/* Ears */}
      <circle cx="52" cy="74" r="7" fill={cfg.skinShadow} />
      <circle cx="108" cy="74" r="7" fill={cfg.skinShadow} />

      {/* Face */}
      <rect x="53" y="38" width="54" height="64" rx="26" fill={cfg.skin} />

      {/* Beard shadow for Marcus */}
      {cfg.beard && (
        <path
          d="M54 78 C54 96 66 104 80 104 C94 104 106 96 106 78 C100 84 92 87 80 87 C68 87 60 84 54 78 Z"
          fill={cfg.hair}
          fillOpacity="0.28"
        />
      )}

      {/* Top Hair */}
      <path
        d="M52 62 C51 40 63 26 80 26 C97 26 109 40 108 62 C102 49 92 45 80 45 C68 45 58 49 52 62 Z"
        fill={cfg.hair}
      />

      {/* Eyes & Brows */}
      <path d="M64 62 Q69 59 74 61" stroke={cfg.hair} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M86 61 Q91 59 96 62" stroke={cfg.hair} strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="69" cy="68" r="2.6" fill="#0F172A" />
      <circle cx="91" cy="68" r="2.6" fill="#0F172A" />

      {/* Warm Smile */}
      <path
        d="M72 82 Q80 88 88 82"
        stroke="#8C4B3E"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
};

interface ExpertAvatarProps {
  variant: PortraitVariant;
  avatarUrl?: string | null;
  alt?: string;
  className?: string;
}

/** Renders a real uploaded avatar when available, otherwise the SVG portrait. */
export const ExpertAvatar: React.FC<ExpertAvatarProps> = ({
  variant,
  avatarUrl,
  alt = '',
  className = 'w-full h-full',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [avatarUrl]);

  if (avatarUrl && !failed) {
    return (
      <img
        src={avatarUrl}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={`${className} object-cover`}
      />
    );
  }
  return <ExpertPortrait variant={variant} className={className} />;
};

interface PostShowcasePreviewProps {
  variant: PostMediaVariant;
  title: string;
  subtitle: string;
}

export const PostShowcasePreview: React.FC<PostShowcasePreviewProps> = ({
  variant,
  title,
  subtitle,
}) => {
  return (
    <div className="relative rounded-2xl overflow-hidden border border-[#0A131A]/15 dark:border-white/10 bg-gradient-to-br from-[#F4F8FF] via-[#E5F0FF] to-[#D4E7FF] dark:from-[#0C152B] dark:via-[#0F1F44] dark:to-[#081226] p-4 sm:p-5">
      {/* Decorative soft gradient orbs matching reference showcase */}
      <div
        className="absolute -right-6 -bottom-6 w-32 h-32 rounded-full bg-[#3B82F6]/20 dark:bg-[#3B82F6]/30 blur-xl pointer-events-none"
        aria-hidden="true"
      />
      <div
        className="absolute right-8 top-4 w-16 h-16 rounded-full bg-[#73EBFF]/25 dark:bg-[#73EBFF]/20 blur-md pointer-events-none"
        aria-hidden="true"
      />

      {/* Mini browser/product frame mimicking the clean showcase card in reference */}
      <div className="relative rounded-xl bg-white/95 dark:bg-[#090E1C]/95 border border-[#0A131A]/15 dark:border-white/12 p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#0070FF]" />
            <span className="text-[11px] font-bold tracking-tight text-[#0A131A] dark:text-white">
              LYNQQ GUIDE
            </span>
          </div>
          <div className="flex items-center gap-2 text-[10px] font-medium text-slate-400">
            <span>Overview</span>
            <span>Playbook</span>
            <span>Book</span>
          </div>
        </div>

        <div className="pt-3.5 grid grid-cols-12 gap-3 items-center">
          <div className="col-span-7 sm:col-span-8">
            <p className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[#0A131A] dark:text-white leading-none">
              {title}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-snug">
              {subtitle}
            </p>
            <span className="mt-3 inline-flex items-center px-3 py-1 rounded-full bg-[#0A131A] dark:bg-lynqq-cta-gradient text-white dark:text-[#0A131A] text-[10px] font-semibold">
              {variant === 'venture-deck'
                ? 'Open Deck Notes'
                : variant === 'design-system'
                  ? 'Inspect System'
                  : 'Request Session'}
            </span>
          </div>

          {/* Right graphic motif */}
          <div className="col-span-5 sm:col-span-4 flex justify-end" aria-hidden="true">
            {variant === 'product-ui' && (
              <svg viewBox="0 0 96 80" className="w-20 sm:w-24 h-auto">
                <rect x="14" y="14" width="68" height="58" rx="10" fill="#DBEAFE" />
                <rect x="24" y="8" width="48" height="64" rx="8" fill="#FFFFFF" stroke="#93C5FD" strokeWidth="2" />
                <rect x="32" y="20" width="32" height="6" rx="3" fill="#0070FF" />
                <rect x="32" y="32" width="24" height="5" rx="2.5" fill="#94A3B8" fillOpacity="0.45" />
                <rect x="32" y="42" width="28" height="5" rx="2.5" fill="#94A3B8" fillOpacity="0.45" />
                <rect x="32" y="54" width="20" height="8" rx="4" fill="#0A131A" />
              </svg>
            )}
            {variant === 'venture-deck' && (
              <svg viewBox="0 0 96 80" className="w-20 sm:w-24 h-auto">
                <rect x="10" y="10" width="76" height="60" rx="10" fill="#EFF6FF" stroke="#BFDBFE" strokeWidth="2" />
                <path d="M22 54 L38 40 L52 46 L72 24" stroke="#0070FF" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                <circle cx="72" cy="24" r="4" fill="#0070FF" />
              </svg>
            )}
            {variant === 'design-system' && (
              <svg viewBox="0 0 96 80" className="w-20 sm:w-24 h-auto">
                <rect x="14" y="12" width="32" height="26" rx="6" fill="#0070FF" />
                <rect x="52" y="12" width="30" height="26" rx="6" fill="#93C5FD" />
                <rect x="14" y="44" width="68" height="24" rx="6" fill="#DBEAFE" />
                <circle cx="30" cy="56" r="5" fill="#0070FF" />
              </svg>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
