import React from 'react';
import { computeScorecardSummary, formatParDelta } from '../game/scoring';
import type { ScorecardEntry } from '../game/types';

interface PauseModalProps {
  holeNumber: number;
  holeName: string;
  onResume: () => void;
  onRestartHole: () => void;
  onOpenScorecard: () => void;
  onExitTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  holeNumber,
  holeName,
  onResume,
  onRestartHole,
  onOpenScorecard,
  onExitTitle,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(12, 18, 15, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Game Paused"
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-[#d6a547]/55 shadow-2xl p-6 text-center"
        style={{ backgroundColor: 'rgba(22, 34, 27, 0.98)' }}
      >
        <div className="text-xs font-bold uppercase tracking-widest text-[#e6ba5a] mb-1">
          Hole {holeNumber} · {holeName}
        </div>
        <h2 className="text-2xl font-extrabold text-[#f5efe2] mb-5">Paused</h2>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-3 rounded-xl font-bold text-sm uppercase tracking-wider bg-[#3ea86b] hover:bg-[#49be7a] text-[#0f1a13] cursor-pointer"
          >
            Resume Play
          </button>
          <button
            type="button"
            onClick={onRestartHole}
            className="w-full py-2.5 rounded-xl font-semibold text-sm bg-[#213328] hover:bg-[#294032] border border-[#d6a547]/40 text-[#f5efe2] cursor-pointer"
          >
            Restart Hole
          </button>
          <button
            type="button"
            onClick={onOpenScorecard}
            className="w-full py-2.5 rounded-xl font-semibold text-sm bg-[#213328] hover:bg-[#294032] border border-[#d6a547]/40 text-[#f5efe2] cursor-pointer"
          >
            Scorecard &amp; Hole Select
          </button>
          <button
            type="button"
            onClick={onExitTitle}
            className="w-full py-2.5 rounded-xl font-semibold text-sm text-[#cfc6b4] hover:text-[#f5efe2] cursor-pointer"
          >
            Exit to Title
          </button>
        </div>
      </div>
    </div>
  );
};

interface VictoryModalProps {
  entries: ScorecardEntry[];
  bestScore: number | null;
  onPlayAgain: () => void;
  onExitTitle: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  entries,
  bestScore,
  onPlayAgain,
  onExitTitle,
}) => {
  const summary = computeScorecardSummary(entries);
  const deltaText = formatParDelta(summary.relativeToPar);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(12, 18, 15, 0.78)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Course Complete"
    >
      <div
        className="w-full max-w-lg rounded-2xl border-2 border-[#e6ba5a] shadow-2xl p-6 text-center"
        style={{ backgroundColor: 'rgba(22, 34, 27, 0.98)' }}
      >
        <div className="text-xs font-bold uppercase tracking-widest text-[#e6ba5a] mb-1">
          9-Hole Diorama Tour Complete
        </div>
        <h2 className="text-3xl font-extrabold text-[#f5efe2] mb-2">Clubhouse Finish!</h2>
        <p className="text-sm text-[#cfc6b4] mb-5">
          {summary.relativeToPar <= 0
            ? 'Masterful round across all nine miniature greens.'
            : 'All nine tabletop holes conquered—ready to shave off a few strokes?'}
        </p>

        <div className="grid grid-cols-3 gap-3 mb-5 tabular-nums">
          <div className="rounded-xl p-3 bg-[#17241c] border border-[#d6a547]/30">
            <div className="text-[11px] uppercase tracking-wider text-[#b7b0a0]">Total</div>
            <div className="text-2xl font-extrabold text-[#f5efe2]">{summary.totalStrokes}</div>
          </div>
          <div className="rounded-xl p-3 bg-[#17241c] border border-[#d6a547]/30">
            <div className="text-[11px] uppercase tracking-wider text-[#b7b0a0]">vs Par</div>
            <div className="text-2xl font-extrabold text-[#6be89c]">{deltaText}</div>
          </div>
          <div className="rounded-xl p-3 bg-[#17241c] border border-[#d6a547]/30">
            <div className="text-[11px] uppercase tracking-wider text-[#b7b0a0]">Aces / Best</div>
            <div className="text-2xl font-extrabold text-[#e6ba5a]">
              {summary.holesInOne} / {bestScore ?? summary.totalStrokes}
            </div>
          </div>
        </div>

        {/* Compact 9-hole strip */}
        <div className="grid grid-cols-9 gap-1.5 mb-6 text-xs tabular-nums">
          {entries.map((e) => (
            <div
              key={e.holeNumber}
              className="rounded-lg py-2 px-1 bg-[#17241c] border border-[#d6a547]/20"
            >
              <div className="text-[10px] text-[#b7b0a0]">H{e.holeNumber}</div>
              <div className="font-extrabold text-[#f5efe2] text-sm">
                {e.strokes ?? '—'}
              </div>
              <div className="text-[10px] text-[#e6ba5a]">P{e.par}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="flex-1 py-3 rounded-xl font-bold text-sm uppercase tracking-wider bg-[#3ea86b] hover:bg-[#49be7a] text-[#0f1a13] cursor-pointer"
          >
            Play Again
          </button>
          <button
            type="button"
            onClick={onExitTitle}
            className="px-5 py-3 rounded-xl font-semibold text-sm bg-[#213328] hover:bg-[#294032] border border-[#d6a547]/40 text-[#f5efe2] cursor-pointer"
          >
            Title Screen
          </button>
        </div>
      </div>
    </div>
  );
};
