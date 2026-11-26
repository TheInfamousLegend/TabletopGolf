import React from 'react';
import type { EngineHudState } from '../game/MiniGolfEngine';
import { formatParDelta, getScoreCallout } from '../game/scoring';
import type { HoleDef } from '../game/types';

interface GameHudProps {
  hole: HoleDef;
  totalHoles: number;
  hud: EngineHudState;
  relativeToPar: number;
  holesCompleted: number;
  muted: boolean;
  onOpenScorecard: () => void;
  onCycleCamera: () => void;
  onResetHole: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onNextHole: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hole,
  totalHoles,
  hud,
  relativeToPar,
  holesCompleted,
  muted,
  onOpenScorecard,
  onCycleCamera,
  onResetHole,
  onToggleMute,
  onPause,
  onNextHole,
}) => {
  const powerPct = Math.round(hud.aimPower * 100);
  const callout = getScoreCallout(hud.strokes, hole.par);
  const isLastHole = hole.number === totalHoles;

  const btnBase =
    'pointer-events-auto w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl flex items-center justify-center border border-[#d6a547]/45 text-[#f5efe2] hover:border-[#e6ba5a] hover:bg-[#2a3f32] transition-colors cursor-pointer shadow-md shrink-0';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
      {/* Top Perimeter Row */}
      <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-4">
        {/* Top-Left Perimeter Cluster: Hole Placard + Wind Compass */}
        <div className="flex items-start gap-2 sm:gap-3 min-w-0">
          <div
            className="pointer-events-auto rounded-xl sm:rounded-2xl px-3 py-2 sm:px-4 sm:py-3 border border-[#d6a547]/45 shadow-xl min-w-0"
            style={{ backgroundColor: 'rgba(20, 31, 25, 0.88)' }}
          >
            <div className="flex items-baseline gap-2 sm:gap-3">
              <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-[#e6ba5a] shrink-0">
                Hole {hole.number}/{totalHoles}
              </span>
              <span className="text-xs sm:text-sm font-semibold text-[#f5efe2] truncate max-w-[100px] sm:max-w-xs">
                {hole.name}
              </span>
            </div>

            <div className="mt-1 sm:mt-1.5 flex items-center gap-3 sm:gap-5 tabular-nums">
              <div className="flex items-baseline gap-1 sm:gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#b7b0a0]">
                  Par
                </span>
                <span className="text-lg sm:text-2xl font-extrabold text-[#f5efe2] leading-none">
                  {hole.par}
                </span>
              </div>

              <div className="h-4 sm:h-5 w-px bg-[#d6a547]/25" />

              <div className="flex items-baseline gap-1 sm:gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#b7b0a0]">
                  Strokes
                </span>
                <span
                  className="text-lg sm:text-2xl font-extrabold text-[#6be89c] leading-none"
                  data-testid="hud-strokes"
                >
                  {hud.strokes}
                </span>
              </div>

              {holesCompleted > 0 && (
                <>
                  <div className="h-4 sm:h-5 w-px bg-[#d6a547]/25" />
                  <div className="flex items-baseline gap-1 sm:gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#b7b0a0]">
                      Total
                    </span>
                    <span className="text-sm sm:text-base font-bold text-[#e6ba5a] leading-none">
                      {formatParDelta(relativeToPar)}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Wind Direction & Speed Compass Indicator */}
          <div
            className="pointer-events-auto rounded-xl sm:rounded-2xl px-2.5 py-2 sm:px-3.5 sm:py-2.5 border border-[#d6a547]/45 shadow-xl flex items-center gap-2 sm:gap-2.5 shrink-0"
            style={{ backgroundColor: 'rgba(20, 31, 25, 0.88)' }}
            aria-label={`Wind ${hud.windMph} miles per hour`}
            data-testid="hud-wind"
            data-wind-angle={hud.windHudAngleDeg}
          >
            <svg
              viewBox="0 0 36 36"
              className="w-8 h-8 sm:w-10 sm:h-10 shrink-0"
              aria-hidden="true"
            >
              <circle
                cx="18"
                cy="18"
                r="16"
                fill="#141f18"
                stroke="#d6a547"
                strokeOpacity="0.55"
                strokeWidth="1.5"
              />
              <line x1="18" y1="3" x2="18" y2="5.5" stroke="#b7b0a0" strokeWidth="1.2" />
              <line x1="18" y1="30.5" x2="18" y2="33" stroke="#b7b0a0" strokeWidth="1.2" />
              <line x1="3" y1="18" x2="5.5" y2="18" stroke="#b7b0a0" strokeWidth="1.2" />
              <line x1="30.5" y1="18" x2="33" y2="18" stroke="#b7b0a0" strokeWidth="1.2" />
              <g transform={`rotate(${hud.windHudAngleDeg} 18 18)`}>
                <line
                  x1="18"
                  y1="26"
                  x2="18"
                  y2="10"
                  stroke="#7ec8ff"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <polygon points="18,6 13,14 18,12 23,14" fill="#7ec8ff" />
              </g>
            </svg>
            <div className="tabular-nums leading-tight">
              <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-[#b7b0a0]">
                Wind
              </div>
              <div
                className="text-sm sm:text-lg font-extrabold text-[#9cd7ff]"
                data-testid="hud-wind-mph"
              >
                {hud.windMph} <span className="text-[10px] font-bold text-[#b7b0a0]">MPH</span>
              </div>
            </div>
          </div>
        </div>

        {/* Top-Right Compact Utility Icon Buttons */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Open Scorecard (Tab)"
            title="Scorecard (Tab)"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenScorecard();
            }}
            className={btnBase}
            style={{ backgroundColor: 'rgba(20, 31, 25, 0.88)' }}
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="4" y="4" width="16" height="16" rx="2" />
              <line x1="4" y1="10" x2="20" y2="10" />
              <line x1="10" y1="10" x2="10" y2="20" />
              <line x1="15" y1="10" x2="15" y2="20" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={`Switch Camera View (${hud.cameraMode}) (C)`}
            title={`Camera: ${hud.cameraMode} (C)`}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            className={btnBase}
            style={{ backgroundColor: 'rgba(20, 31, 25, 0.88)' }}
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Restart Hole (R)"
            title="Restart Hole (R)"
            onClick={(e) => {
              e.currentTarget.blur();
              onResetHole();
            }}
            className={btnBase}
            style={{ backgroundColor: 'rgba(20, 31, 25, 0.88)' }}
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <polyline points="3 3 3 8 8 8" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute Audio (M)' : 'Mute Audio (M)'}
            title={muted ? 'Unmute (M)' : 'Mute (M)'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className={btnBase}
            style={{ backgroundColor: 'rgba(20, 31, 25, 0.88)' }}
          >
            {muted ? (
              <svg viewBox="0 0 24 24" className="w-5 h-5 text-[#d95f43]" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause Game (Esc / P)"
            title="Pause (Esc / P)"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className={btnBase}
            style={{ backgroundColor: 'rgba(20, 31, 25, 0.88)' }}
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
          </button>
        </div>
      </div>

      {/* Center Transient Notices (Hazard Penalty or Celebratory Hole Clear Card) */}
      <div className="flex flex-col items-center justify-center my-auto">
        {hud.hazardNotice && hud.holePhase !== 'holed' && (
          <div
            className="px-5 py-2.5 rounded-xl border border-[#52d1ff]/50 text-[#e8f8ff] font-bold text-sm shadow-xl"
            style={{ backgroundColor: 'rgba(18, 42, 52, 0.92)' }}
          >
            {hud.hazardNotice}
          </div>
        )}

        {hud.holePhase === 'holed' && (
          <div
            className="pointer-events-auto rounded-2xl px-7 py-6 border-2 border-[#e6ba5a] shadow-2xl text-center max-w-sm"
            style={{ backgroundColor: 'rgba(20, 31, 25, 0.94)' }}
          >
            <div className="text-xs font-bold uppercase tracking-widest text-[#e6ba5a] mb-1">
              Hole {hole.number} Complete
            </div>
            <h2
              className={`text-3xl font-extrabold tracking-tight mb-2 ${
                callout.tone === 'ace'
                  ? 'text-[#f7c948]'
                  : callout.tone === 'under'
                    ? 'text-[#6be89c]'
                    : callout.tone === 'par'
                      ? 'text-[#f5efe2]'
                      : 'text-[#ff9c80]'
              }`}
            >
              {callout.label}
            </h2>
            <p className="text-sm text-[#d9d2c3] mb-5 tabular-nums">
              Finished in <strong className="text-[#f5efe2]">{hud.strokes}</strong>{' '}
              {hud.strokes === 1 ? 'stroke' : 'strokes'} (Par {hole.par})
            </p>
            <button
              type="button"
              onClick={onNextHole}
              className="w-full px-6 py-3 rounded-xl font-bold text-sm uppercase tracking-wider bg-[#3ea86b] hover:bg-[#49be7a] text-[#0f1a13] shadow-lg transition-colors cursor-pointer"
            >
              {isLastHole ? 'View Final Results' : `Next: Hole ${hole.number + 1}`}
            </button>
          </div>
        )}
      </div>

      {/* Bottom Perimeter Aim Power Gauge */}
      <div className="flex flex-col items-center gap-1.5">
        {hud.holePhase === 'aiming' && (
          <div
            className="rounded-xl px-4 py-2 border border-[#d6a547]/40 shadow-lg flex items-center gap-3"
            style={{ backgroundColor: 'rgba(20, 31, 25, 0.86)' }}
          >
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#cfc6b4]">
              Power
            </span>
            <div className="w-36 sm:w-44 h-2.5 rounded-full bg-[#111a14] overflow-hidden border border-[#d6a547]/25">
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${powerPct}%`,
                  backgroundColor:
                    powerPct < 45 ? '#52e093' : powerPct < 78 ? '#f7c948' : '#ff6b57',
                }}
              />
            </div>
            <span className="text-xs font-extrabold text-[#f5efe2] tabular-nums w-9 text-right">
              {powerPct}%
            </span>
          </div>
        )}

        <p
          className="text-[11px] text-[#f5efe2]/85 px-3 py-1 rounded-full"
          style={{
            backgroundColor: 'rgba(18, 28, 22, 0.65)',
            textShadow: '0 1px 2px rgba(0,0,0,0.8)',
          }}
        >
          {hud.holePhase === 'aiming'
            ? 'Drag Back to Aim & Putt · A/D & W/S + Space · Right-Drag Orbit'
            : hud.holePhase === 'rolling'
              ? `${hole.subtitle}`
              : 'Press Enter or click Next to continue'}
        </p>
      </div>
    </div>
  );
};
