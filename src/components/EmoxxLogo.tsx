import React from 'react';

interface EmoxxLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

export const EmoxxLogo: React.FC<EmoxxLogoProps> = ({
  size = 32,
  showWordmark = true,
  className = '',
}) => {
  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="emoxx-grad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#a78bfa" />
            <stop offset="50%" stopColor="#6366f1" />
            <stop offset="100%" stopColor="#38bdf8" />
          </linearGradient>
        </defs>
        <rect
          x="1.5"
          y="1.5"
          width="37"
          height="37"
          rx="11"
          fill="rgba(12, 16, 36, 0.72)"
          stroke="url(#emoxx-grad)"
          strokeWidth="2"
        />
        <path
          d="M11 21.5L15 14.5L19 25.5L23.5 11.5L27.5 23L30 18.5"
          stroke="url(#emoxx-grad)"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {showWordmark && (
        <span className="font-display text-lg font-bold tracking-wider text-white whitespace-nowrap">
          EMOXX
        </span>
      )}
    </span>
  );
};
