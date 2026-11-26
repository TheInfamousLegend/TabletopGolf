import React from 'react';
import { computeScorecardSummary, formatParDelta } from '../game/scoring';
import type { ScorecardEntry } from '../game/types';

interface ScorecardModalProps {
  entries: ScorecardEntry[];
  currentHoleIndex: number;
  onSelectHole: (index: number) => void;
  onClose: () => void;
}

export const ScorecardModal: React.FC<ScorecardModalProps> = ({
  entries,
  currentHoleIndex,
  onSelectHole,
  onClose,
}) => {
  const summary = computeScorecardSummary(entries);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(12, 18, 15, 0.72)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Course Scorecard and Hole Select"
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-[#d6a547]/55 shadow-2xl p-6"
        style={{ backgroundColor: 'rgba(22, 34, 27, 0.98)' }}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-[#e6ba5a]">
              9-Hole Championship Card
            </div>
            <h2 className="text-2xl font-extrabold text-[#f5efe2]">
              Tabletop Nine Scorecard
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Scorecard"
            className="w-9 h-9 rounded-xl border border-[#d6a547]/40 text-[#f5efe2] hover:bg-[#2a3f32] flex items-center justify-center cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3 mb-5 tabular-nums">
          <div className="rounded-xl p-3 bg-[#17241c] border border-[#d6a547]/25">
            <div className="text-[11px] uppercase tracking-wider text-[#b7b0a0]">Total Strokes</div>
            <div className="text-2xl font-extrabold text-[#f5efe2]">{summary.totalStrokes}</div>
          </div>
          <div className="rounded-xl p-3 bg-[#17241c] border border-[#d6a547]/25">
            <div className="text-[11px] uppercase tracking-wider text-[#b7b0a0]">Score vs Par</div>
            <div className="text-2xl font-extrabold text-[#6be89c]">
              {summary.holesCompleted > 0 ? formatParDelta(summary.relativeToPar) : '—'}
            </div>
          </div>
          <div className="rounded-xl p-3 bg-[#17241c] border border-[#d6a547]/25">
            <div className="text-[11px] uppercase tracking-wider text-[#b7b0a0]">Course Par</div>
            <div className="text-2xl font-extrabold text-[#e6ba5a]">{summary.totalPar}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-h-[52vh] overflow-y-auto pr-1">
          {entries.map((entry, idx) => {
            const isCurrent = idx === currentHoleIndex;
            const delta = entry.strokes !== null ? entry.strokes - entry.par : null;
            const isUnder = delta !== null && delta < 0;
            const isOver = delta !== null && delta > 0;

            return (
              <button
                key={entry.holeNumber}
                type="button"
                onClick={() => onSelectHole(idx)}
                className={`text-left rounded-xl p-3 border transition-colors cursor-pointer ${
                  isCurrent
                    ? 'bg-[#253b2e] border-[#e6ba5a]'
                    : 'bg-[#17241c] border-[#d6a547]/25 hover:border-[#d6a547]/65'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#e6ba5a]">
                    Hole {entry.holeNumber}
                  </span>
                  <span className="text-xs text-[#b7b0a0] tabular-nums">Par {entry.par}</span>
                </div>
                <div className="text-sm font-semibold text-[#f5efe2] truncate mb-2">
                  {entry.name}
                </div>
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-[#b7b0a0]">
                    {isCurrent ? 'Active Hole' : 'Jump to Hole'}
                  </span>
                  {entry.strokes !== null ? (
                    <span
                      className={`inline-flex items-center justify-center w-7 h-7 font-extrabold ${
                        isUnder
                          ? 'rounded-full bg-[#3ea86b]/25 border border-[#6be89c] text-[#6be89c]'
                          : isOver
                            ? 'rounded-md bg-[#d95f43]/25 border border-[#ff9c80] text-[#ff9c80]'
                            : 'rounded-full border border-[#f5efe2]/40 text-[#f5efe2]'
                      }`}
                    >
                      {entry.strokes}
                    </span>
                  ) : (
                    <span className="text-[#8e887b] font-semibold">—</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl font-bold text-sm bg-[#3ea86b] hover:bg-[#49be7a] text-[#0f1a13] cursor-pointer"
          >
            Back to Course
          </button>
        </div>
      </div>
    </div>
  );
};
