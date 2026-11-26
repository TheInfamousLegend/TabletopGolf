import type { HoleDef, ScorecardEntry } from './types';

export interface ScoreCallout {
  label: string;
  delta: number;
  tone: 'ace' | 'under' | 'par' | 'over';
}

export function getScoreCallout(strokes: number, par: number): ScoreCallout {
  const delta = strokes - par;
  if (strokes === 1) {
    return { label: 'Hole-in-One!', delta, tone: 'ace' };
  }
  if (delta <= -3) {
    return { label: 'Albatross!', delta, tone: 'under' };
  }
  if (delta === -2) {
    return { label: 'Eagle!', delta, tone: 'under' };
  }
  if (delta === -1) {
    return { label: 'Birdie!', delta, tone: 'under' };
  }
  if (delta === 0) {
    return { label: 'Par', delta: 0, tone: 'par' };
  }
  if (delta === 1) {
    return { label: 'Bogey', delta, tone: 'over' };
  }
  if (delta === 2) {
    return { label: 'Double Bogey', delta, tone: 'over' };
  }
  return { label: `+${delta} Over Par`, delta, tone: 'over' };
}

export function formatParDelta(delta: number): string {
  if (delta === 0) return 'E';
  return delta > 0 ? `+${delta}` : `${delta}`;
}

export function computeScorecardSummary(entries: ScorecardEntry[]): {
  totalStrokes: number;
  completedPar: number;
  totalPar: number;
  holesCompleted: number;
  holesInOne: number;
  relativeToPar: number;
} {
  let totalStrokes = 0;
  let completedPar = 0;
  let totalPar = 0;
  let holesCompleted = 0;
  let holesInOne = 0;

  for (const e of entries) {
    totalPar += e.par;
    if (e.strokes !== null) {
      totalStrokes += e.strokes;
      completedPar += e.par;
      holesCompleted += 1;
      if (e.strokes === 1) {
        holesInOne += 1;
      }
    }
  }

  return {
    totalStrokes,
    completedPar,
    totalPar,
    holesCompleted,
    holesInOne,
    relativeToPar: totalStrokes - completedPar,
  };
}

export function createInitialScorecard(holes: HoleDef[]): ScorecardEntry[] {
  return holes.map((h) => ({
    holeNumber: h.number,
    name: h.name,
    par: h.par,
    strokes: null,
  }));
}

const BEST_SCORE_STORAGE_KEY = 'tabletop_nine_best_score_v1';

export function loadBestCourseScore(): number | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(BEST_SCORE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveBestCourseScore(totalStrokes: number): number | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return totalStrokes;
    const existing = loadBestCourseScore();
    const best = existing === null ? totalStrokes : Math.min(existing, totalStrokes);
    window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(best));
    return best;
  } catch {
    return totalStrokes;
  }
}
