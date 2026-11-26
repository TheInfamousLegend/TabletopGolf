import test from 'node:test';
import assert from 'node:assert/strict';
import { HOLES } from './holes';
import {
  computeScorecardSummary,
  createInitialScorecard,
  formatParDelta,
  getScoreCallout,
} from './scoring';

test('getScoreCallout returns accurate golf terminology', () => {
  assert.equal(getScoreCallout(1, 3).label, 'Hole-in-One!');
  assert.equal(getScoreCallout(1, 2).tone, 'ace');
  assert.equal(getScoreCallout(2, 4).label, 'Eagle!');
  assert.equal(getScoreCallout(2, 3).label, 'Birdie!');
  assert.equal(getScoreCallout(3, 3).label, 'Par');
  assert.equal(getScoreCallout(4, 3).label, 'Bogey');
  assert.equal(getScoreCallout(5, 3).label, 'Double Bogey');
});

test('formatParDelta formats under, even, and over par correctly', () => {
  assert.equal(formatParDelta(-3), '-3');
  assert.equal(formatParDelta(0), 'E');
  assert.equal(formatParDelta(2), '+2');
});

test('computeScorecardSummary aggregates completed holes accurately', () => {
  const entries = createInitialScorecard(HOLES);
  assert.equal(entries.length, 9);
  entries[0].strokes = 1; // Hole 1 Par 2 -> -1
  entries[1].strokes = 3; // Hole 2 Par 3 -> E
  entries[2].strokes = 4; // Hole 3 Par 3 -> +1

  const summary = computeScorecardSummary(entries);
  assert.equal(summary.holesCompleted, 3);
  assert.equal(summary.totalStrokes, 8);
  assert.equal(summary.completedPar, 8);
  assert.equal(summary.relativeToPar, 0);
  assert.equal(summary.holesInOne, 1);
  assert.equal(summary.totalPar, 29);
});
