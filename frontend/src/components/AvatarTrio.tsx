import React from 'react';

export const AvatarTrio: React.FC = () => {
  return (
    <div className="flex items-center justify-center -space-x-2" aria-label="Featured verified mentors">
      {/* Avatar 1: Sky blue backdrop */}
      <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-full overflow-hidden ring-2 ring-[#0A131A]/30 dark:ring-[#080F24] bg-[#B8E6FA] shadow-xs">
        <svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
          <rect width="80" height="80" fill="#B8E6FA" />
          {/* Dark wavy hair back */}
          <path d="M18 68C18 42 22 18 40 18C58 18 62 42 62 68H18Z" fill="#231F20" />
          {/* Neck & shoulders */}
          <path d="M22 80C22 65 30 58 40 58C50 58 58 65 58 80H22Z" fill="#FFFFFF" />
          <rect x="35" y="48" width="10" height="14" rx="5" fill="#F2C6B0" />
          {/* Face */}
          <ellipse cx="40" cy="39" rx="12.5" ry="14.5" fill="#F6D0BC" />
          {/* Hair framing */}
          <path d="M27 36C27 25 33 20 40 20C47 20 53 25 53 36C51 28 45 25 40 25C35 25 29 28 27 36Z" fill="#231F20" />
          {/* Eyes & smile */}
          <circle cx="35.5" cy="38" r="1.4" fill="#231F20" />
          <circle cx="44.5" cy="38" r="1.4" fill="#231F20" />
          <path d="M36 44.5C37.8 46.8 42.2 46.8 44 44.5" stroke="#8C4B3E" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </div>

      {/* Avatar 2: Warm blush backdrop */}
      <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-full overflow-hidden ring-2 ring-[#0A131A]/30 dark:ring-[#080F24] bg-[#F2DDD2] shadow-xs z-10">
        <svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
          <rect width="80" height="80" fill="#F2DDD2" />
          {/* Auburn long hair */}
          <path d="M19 72C19 40 24 17 40 17C56 17 61 40 61 72H19Z" fill="#6D3D2E" />
          {/* Shoulders */}
          <path d="M24 80C25 66 32 60 40 60C48 60 55 66 56 80H24Z" fill="#3B2B28" />
          <rect x="35" y="48" width="10" height="14" rx="5" fill="#E8B79E" />
          {/* Face */}
          <ellipse cx="40" cy="39" rx="12" ry="14" fill="#EFBEA6" />
          {/* Parted hair */}
          <path d="M28 35C28 24 34 19 40 19C46 19 52 24 52 35C49 27 44 25 40 25C36 25 31 27 28 35Z" fill="#6D3D2E" />
          {/* Eyes & smile */}
          <circle cx="35.5" cy="38" r="1.4" fill="#2B1D19" />
          <circle cx="44.5" cy="38" r="1.4" fill="#2B1D19" />
          <path d="M36 44.5C38 46.8 42 46.8 44 44.5" stroke="#8A4435" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </div>

      {/* Avatar 3: Warm yellow backdrop */}
      <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-full overflow-hidden ring-2 ring-[#0A131A]/30 dark:ring-[#080F24] bg-[#F4E49C] shadow-xs">
        <svg viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
          <rect width="80" height="80" fill="#F4E49C" />
          {/* Curly textured hair */}
          <circle cx="40" cy="27" r="14" fill="#211A18" />
          <circle cx="29" cy="33" r="7" fill="#211A18" />
          <circle cx="51" cy="33" r="7" fill="#211A18" />
          {/* Shirt & neck */}
          <path d="M20 80C21 64 29 58 40 58C51 58 59 64 60 80H20Z" fill="#E8D8E6" />
          <rect x="35" y="48" width="10" height="14" rx="5" fill="#C98A68" />
          {/* Face */}
          <ellipse cx="40" cy="39" rx="12" ry="13.5" fill="#D59775" />
          {/* Beard */}
          <path d="M28 40C28 49 33 54 40 54C47 54 52 49 52 40C50 45 45 48 40 48C35 48 30 45 28 40Z" fill="#211A18" />
          {/* Eyes & bright smile */}
          <circle cx="35.5" cy="37" r="1.4" fill="#211A18" />
          <circle cx="44.5" cy="37" r="1.4" fill="#211A18" />
          <path d="M36 43.5C38 45.8 42 45.8 44 43.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
};
