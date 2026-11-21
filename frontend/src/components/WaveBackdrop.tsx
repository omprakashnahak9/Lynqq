import React from 'react';

export const WaveBackdrop: React.FC = () => {
  return (
    <>
      {/* Mobile / Tablet organic top-right flowing blue waves (faithful to 1st page reference) */}
      <svg
        viewBox="0 0 390 430"
        preserveAspectRatio="none"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="lg:hidden absolute top-0 right-0 w-full h-[54dvh] min-h-[340px] max-h-[500px] pointer-events-none select-none"
        aria-hidden="true"
      >
        {/* Base vivid electric blue sweep */}
        <path
          d="M0 10C48 22 92 60 128 128C168 202 198 298 282 344C326 368 362 372 390 368V0H0V10Z"
          fill="#0070FF"
        />
        {/* Secondary mid-blue fold along upper-left & mid-right */}
        <path
          d="M36 0C88 26 128 54 176 58C242 64 294 110 326 196C348 255 344 322 390 352V0H36Z"
          fill="#3E8FFF"
          fillOpacity="0.65"
        />
        {/* Wide sky-blue flowing ribbon */}
        <path
          d="M150 0C160 66 202 122 272 152C322 174 362 192 390 218V0H150Z"
          fill="#8AC2FF"
        />
        {/* Upper-right soft ice-blue crest */}
        <path
          d="M214 0C244 46 286 78 342 96C364 103 378 108 390 116V0H214Z"
          fill="#C7E1FF"
        />
      </svg>

      {/* Desktop right-column full-height flowing blue waves */}
      <svg
        viewBox="0 0 720 900"
        preserveAspectRatio="none"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="hidden lg:block w-full h-full pointer-events-none select-none"
        aria-hidden="true"
      >
        <path
          d="M44 0C118 96 128 220 176 346C232 494 316 618 476 704C574 756 654 780 720 778V0H44Z"
          fill="#0070FF"
        />
        <path
          d="M138 0C188 122 262 196 368 242C488 294 570 402 608 552C634 654 668 726 720 756V0H138Z"
          fill="#3E8FFF"
          fillOpacity="0.65"
        />
        <path
          d="M286 0C308 158 378 280 510 344C598 386 664 426 720 478V0H286Z"
          fill="#8AC2FF"
        />
        <path
          d="M414 0C454 110 526 188 634 228C672 242 698 254 720 272V0H414Z"
          fill="#C7E1FF"
        />
      </svg>
    </>
  );
};
