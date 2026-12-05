import React from 'react';

interface SphereWireframeProps {
  className?: string;
  isDark?: boolean;
}

export const SphereWireframe: React.FC<SphereWireframeProps> = ({
  className = 'w-full h-[min(36dvh,300px)] sm:h-[min(40dvh,340px)]',
  isDark = true,
}) => {
  const width = 800;
  const height = 320;
  const cx = width / 2;
  const cy = height / 2;

  const offsets = [
    148, 136, 124, 112, 100, 88, 76, 64, 52, 40, 28, 18,
    -18, -28, -40, -52, -64, -76, -88, -100, -112, -124, -136, -148,
  ];

  const strokeColor = isDark ? '#FFFFFF' : '#1D63FF';
  const glowColor = isDark ? '#FFFFFF' : '#60A5FA';

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={`wave-center-glow-${isDark ? 'dark' : 'light'}`} cx="50%" cy="50%" r="48%">
          <stop offset="0%" stopColor={glowColor} stopOpacity={isDark ? '0.26' : '0.16'} />
          <stop offset="55%" stopColor={glowColor} stopOpacity={isDark ? '0.08' : '0.05'} />
          <stop offset="100%" stopColor={glowColor} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft ambient center glow behind LYNQQ */}
      <ellipse
        cx={cx}
        cy={cy}
        rx={360}
        ry={145}
        fill={`url(#wave-center-glow-${isDark ? 'dark' : 'light'})`}
      />

      {/* Full-width edge-to-edge arched wave ribbons from left (x=0) to right (x=800) */}
      {offsets.map((offset, idx) => {
        const distRatio = Math.abs(offset) / 148;
        const opacity = isDark ? 0.28 + distRatio * 0.56 : 0.16 + distRatio * 0.34;
        const edgeY = cy + offset * 0.16;
        const ctrlY = cy + offset * 1.65;

        return (
          <path
            key={idx}
            d={`M 0 ${edgeY} Q ${cx} ${ctrlY} ${width} ${edgeY}`}
            stroke={strokeColor}
            strokeOpacity={opacity.toFixed(2)}
            strokeWidth="1.35"
            vectorEffect="non-scaling-stroke"
            fill="none"
          />
        );
      })}
    </svg>
  );
};
