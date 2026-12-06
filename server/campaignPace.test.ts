import assert from 'node:assert/strict';
import test from 'node:test';
import {actPace, livePace, locationPace, stepPace} from '../shared/campaignPace.ts';
import type {ActSummary} from '../shared/campaignTracker.ts';

const act = (startIndex: number, endIndex: number, status: ActSummary['status']): ActSummary => ({
  id: 'act1', shortLabel: 'Акт 1', label: 'Акт 1', startIndex, endIndex, totalSteps: endIndex - startIndex + 1,
  completedSteps: 0, status, splitMs: null, durationMs: null, deltaMs: null,
});

test('step pace splits segment and cumulative deltas and times the current step live', () => {
  const rows = stepPace(4, [60_000, 150_000], 200_000, true, [70_000, 140_000, 190_000, 260_000]);
  assert.deepEqual(rows.map(row => row.status), ['done', 'done', 'current', 'upcoming']);
  assert.equal(rows[1].segmentMs, 90_000);
  assert.equal(rows[1].segmentDeltaMs, 20_000);
  assert.equal(rows[1].endDeltaMs, 10_000);
  assert.equal(rows[2].segmentMs, 50_000);
  assert.equal(rows[2].segmentDeltaMs, null);
  assert.equal(rows[3].targetEndMs, 260_000);
});

test('live pace keeps the last split until the current step runs over the comparison', () => {
  const target = [70_000, 140_000];
  assert.equal(livePace([60_000], 100_000, true, target), -10_000);
  assert.equal(livePace([60_000], 150_000, true, target), 10_000);
  assert.equal(livePace([], 80_000, true, target), 10_000);
  assert.equal(livePace([], 10_000, true, target), null);
  assert.equal(livePace([60_000], 150_000, true), null);
});

test('act pace measures each act on its own, not the cumulative run time', () => {
  const times = [60_000, 150_000, 400_000];
  const target = [50_000, 160_000, 350_000, 500_000];
  assert.deepEqual(actPace(act(0, 1, 'done'), times, 410_000, true, target), {durationMs: 150_000, targetDurationMs: 160_000, deltaMs: -10_000, live: false});
  const second = actPace(act(2, 3, 'active'), times, 520_000, true, target);
  assert.equal(second.durationMs, 370_000);
  assert.equal(second.targetDurationMs, 340_000);
  assert.equal(second.deltaMs, 30_000);
  assert.equal(second.live, true);
});

test('location pace ignores the zone the player is still in', () => {
  const rows = locationPace([{zone: 'Clearfell', duration: 90_000}, {zone: 'The Grelwood', duration: 40_000}],
    [{zone: 'Clearfell', duration: 100_000}, {zone: 'The Grelwood', duration: 30_000}], 'The Grelwood');
  assert.equal(rows[0].deltaMs, -10_000);
  assert.equal(rows[1].current, true);
  assert.equal(rows[1].deltaMs, null);
});
