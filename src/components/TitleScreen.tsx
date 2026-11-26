import React from 'react';

interface TitleScreenProps {
  bestScore: number | null;
  totalPar: number;
  onStart: () => void;
  onOpenHoleSelect: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  bestScore,
  totalPar,
  onStart,
  onOpenHoleSelect,
}) => {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 sm:p-10">
      {/* Left/Upper Title Lockup over calm negative space */}
      <div className="max-w-md pointer-events-auto">
        <div
          className="inline-block rounded-2xl px-6 py-5 border border-[#d6a547]/45 shadow-2xl"
          style={{ backgroundColor: 'rgba(20, 31, 25, 0.88)' }}
        >
          {/* Bespoke inline SVG crest & title emblem */}
          <svg
            viewBox="0 0 360 116"
            className="w-72 sm:w-80 h-auto mb-3"
            role="img"
            aria-label="Tabletop Nine"
          >
            {/* Brass corner frame */}
            <rect
              x="2"
              y="2"
              width="356"
              height="112"
              rx="10"
              fill="none"
              stroke="#d6a547"
              strokeWidth="1.5"
              strokeOpacity="0.45"
            />
            {/* Emblem crest: golf ball + flagstick */}
            <g transform="translate(24, 20)">
              <circle cx="32" cy="38" r="24" fill="#1e382a" stroke="#d6a547" strokeWidth="2.2" />
              <line x1="32" y1="54" x2="32" y2="12" stroke="#f5efe2" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M32 13 L56 21 L32 29 Z" fill="#d95f43" />
              <circle cx="24" cy="48" r="7.5" fill="#fbf9f3" stroke="#18241d" strokeWidth="1.5" />
              <circle cx="22.5" cy="46.5" r="1" fill="#b7b0a0" />
              <circle cx="25.5" cy="46.5" r="1" fill="#b7b0a0" />
              <circle cx="24" cy="49.5" r="1" fill="#b7b0a0" />
            </g>
            {/* Wordmark */}
            <text
              x="96"
              y="52"
              fill="#f5efe2"
              fontSize="32"
              fontWeight="800"
              letterSpacing="2.5"
              fontFamily="ui-sans-serif, system-ui, sans-serif"
            >
              TABLETOP
            </text>
            <text
              x="98"
              y="84"
              fill="#e6ba5a"
              fontSize="26"
              fontWeight="700"
              letterSpacing="6"
              fontFamily="ui-sans-serif, system-ui, sans-serif"
            >
              NINE
            </text>
            <line x1="98" y1="93" x2="210" y2="93" stroke="#3ea86b" strokeWidth="2.5" strokeLinecap="round" />
          </svg>

          <p className="text-sm text-[#d9d2c3] leading-relaxed mb-5">
            Nine handcrafted 3D diorama holes with ramps, moving brass bumpers, and classic par scoring.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="px-6 py-3 rounded-xl font-bold text-sm tracking-wide uppercase bg-[#3ea86b] hover:bg-[#49be7a] active:translate-y-px text-[#0f1a13] shadow-lg transition-colors cursor-pointer"
            >
              Play Course
            </button>

            <button
              type="button"
              onClick={onOpenHoleSelect}
              className="px-4 py-3 rounded-xl font-semibold text-sm text-[#f5efe2] border border-[#d6a547]/50 hover:border-[#e6ba5a] bg-[#213328] hover:bg-[#294032] transition-colors cursor-pointer"
            >
              Select Hole
            </button>
          </div>

          {bestScore !== null && (
            <div className="mt-4 pt-3 border-t border-[#d6a547]/20 flex items-center gap-4 text-xs text-[#cfc6b4] tabular-nums">
              <span>
                Course Best: <strong className="text-[#e6ba5a]">{bestScore}</strong>
              </span>
              <span>
                Course Par: <strong className="text-[#f5efe2]">{totalPar}</strong>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Single flat borderless control-hint line in bottom safe margin */}
      <div className="w-full flex justify-center">
        <p
          className="text-xs sm:text-sm tracking-wide text-[#f5efe2]/90 px-4 py-1.5 rounded-full"
          style={{
            backgroundColor: 'rgba(18, 28, 22, 0.72)',
            textShadow: '0 1px 2px rgba(0,0,0,0.8)',
          }}
        >
          Drag Ball to Aim &amp; Power · Right-Drag or Q/E Orbit · Space Putt · R Reset · Esc Pause
        </p>
      </div>
    </div>
  );
};
