import test from 'node:test';
import assert from 'node:assert/strict';
import {stripStarterHint, withoutStarterHints} from '../shared/starterGate.ts';

const tagged = 'Enter the Ogham Farmlands · [Starter 0.5.5] Controlled Destruction → Spark · [PoB2] Spark build';

test('the starter tip goes, the instruction and the build part stay', () => {
  assert.equal(stripStarterHint(tagged), 'Enter the Ogham Farmlands · [PoB2] Spark build');
});

test('a hint without a starter tip is returned as it is', () => {
  assert.equal(stripStarterHint('Enter Freythorn'), 'Enter Freythorn');
  assert.equal(stripStarterHint('Enter Freythorn · [PoB2] Spark build'), 'Enter Freythorn · [PoB2] Spark build');
});

test('steps: only the changed steps are new objects, the route itself is not touched', () => {
  const steps = [{name: 'a', zone: 'Freythorn', hint: tagged}, {name: 'b', zone: 'Ogham', hint: 'Plain'}];
  const cleaned = withoutStarterHints(steps);
  assert.equal(cleaned[0].hint, 'Enter the Ogham Farmlands · [PoB2] Spark build');
  assert.equal(cleaned[1], steps[1]);
  assert.equal(steps[0].hint, tagged);
});
