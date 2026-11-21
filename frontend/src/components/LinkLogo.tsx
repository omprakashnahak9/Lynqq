import React from 'react';

interface LinkLogoProps {
  className?: string;
  decorative?: boolean;
}

const CELL = 10;
const DOT_RADIUS = 4.35;

interface LetterSpec {
  xOffset: number;
  rows: number[][];
}

// 7-row DOTMBold-style circular dot-matrix letter definitions for L I N K
const LINK_LETTERS: LetterSpec[] = [
  {
    // L (5 cols: 0..4)
    xOffset: 0,
    rows: [
      [0, 1],
      [0, 1],
      [0, 1],
      [0, 1],
      [0, 1],
      [0, 1],
      [0, 1, 2, 3, 4],
    ],
  },
  {
    // I (4 cols: 0..3)
    xOffset: 64,
    rows: [
      [0, 1, 2, 3],
      [1, 2],
      [1, 2],
      [1, 2],
      [1, 2],
      [1, 2],
      [0, 1, 2, 3],
    ],
  },
  {
    // N (7 cols: 0..6)
    xOffset: 118,
    rows: [
      [0, 1, 5, 6],
      [0, 1, 2, 5, 6],
      [0, 1, 2, 3, 5, 6],
      [0, 1, 3, 5, 6],
      [0, 1, 3, 4, 5, 6],
      [0, 1, 4, 5, 6],
      [0, 1, 5, 6],
    ],
  },
  {
    // K (6 cols: 0..5)
    xOffset: 202,
    rows: [
      [0, 1, 4, 5],
      [0, 1, 3, 4],
      [0, 1, 2, 3],
      [0, 1, 2],
      [0, 1, 2, 3],
      [0, 1, 3, 4],
      [0, 1, 4, 5],
    ],
  },
];

export const LinkLogo: React.FC<LinkLogoProps> = ({
  className = 'h-7 w-auto',
  decorative = false,
}) => {
  return (
    <svg
      viewBox="0 0 262 70"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : 'LINK'}
      aria-hidden={decorative ? true : undefined}
    >
      {LINK_LETTERS.map((letter, letterIdx) =>
        letter.rows.map((cols, rowIdx) =>
          cols.map((colIdx) => (
            <circle
              key={`${letterIdx}-${rowIdx}-${colIdx}`}
              cx={letter.xOffset + colIdx * CELL + CELL / 2}
              cy={rowIdx * CELL + CELL / 2}
              r={DOT_RADIUS}
              fill="currentColor"
            />
          )),
        ),
      )}
    </svg>
  );
};
