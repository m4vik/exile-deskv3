import test from 'node:test';
import assert from 'node:assert/strict';
import {actionReadiness, gemLevelRequirement, nearestStep, resolvePosition, routeStart, stepHere} from '../shared/guide/position.ts';
import {actOneRoute} from '../src/actOneRoute.ts';
import {actTwoRoute} from '../src/actTwoRoute.ts';

const steps = actOneRoute;
const idx = (name: string) => steps.findIndex(step => step.name === name);

test('each step is played in the previous destination; the Act 1 route starts on the Riverbank', () => {
  const here = stepHere(steps);
  assert.equal(here[0], 'The Riverbank');
  assert.equal(here[1], 'Clearfell Encampment');
  // A step without a destination (manual split) keeps the zone.
  const keys = idx('Collect a key from both tombs');
  assert.equal(here[keys + 1], here[keys]);
});

test('a running timer decides the step; the act and the zones come with it', () => {
  const p = resolvePosition({steps, run: {index: 3, running: true}, observed: 'Clearfell', level: 7})!;
  assert.equal(p.source, 'run');
  assert.equal(p.stepIndex, 3);
  assert.equal(p.here, 'The Grelwood');
  assert.equal(p.next, 'The Red Vale');
  assert.equal(p.act, 'act1');
  assert.equal(p.level, 7);
});

test('without a running timer the Client.txt zone is found near the cursor (towns pick the nearest visit)', () => {
  const town = resolvePosition({steps, observed: 'Clearfell Encampment', cursor: idx('Return to Renly') + 1})!;
  assert.equal(town.source, 'client');
  assert.equal(town.stepIndex, idx('Return to the Grelwood'));
  const early = resolvePosition({steps, observed: 'Clearfell Encampment', cursor: 0})!;
  assert.equal(early.stepIndex, 1);
  const paused = resolvePosition({steps, run: {index: 10, running: false}, observed: 'The Grelwood', cursor: 10})!;
  assert.equal(paused.source, 'client', 'a paused timer does not hold the position');
});

test('a pinned zone wins; an unknown zone keeps the cursor and says it is off route', () => {
  const pinned = resolvePosition({steps, run: {index: 2, running: true}, pinned: 'Ogham Village'})!;
  assert.equal(pinned.source, 'pinned');
  assert.equal(pinned.here, 'Ogham Village');
  const off = resolvePosition({steps, observed: 'Some Hideout', cursor: 5})!;
  assert.equal(off.offRoute, true);
  assert.equal(off.stepIndex, 5);
  assert.equal(resolvePosition({steps: []}), null);
  assert.equal(nearestStep(stepHere(steps), '', 0), null);
});

test('an act route starts in the zone the previous act ends in', () => {
  const full = [...actOneRoute, ...actTwoRoute];
  assert.equal(routeStart(actTwoRoute, full), stepHere(full)[actOneRoute.length]);
  assert.equal(routeStart(actOneRoute, full), 'The Riverbank');
});

test('level only marks readiness: uncut gem level requirements and explicit minLevel', () => {
  assert.equal(gemLevelRequirement(5), 14);
  assert.equal(gemLevelRequirement(7), 22);
  assert.equal(gemLevelRequirement(9), 31);
  assert.deepEqual(actionReadiness({kind: 'Skill', level: 5}, 12), {ready: false, needs: 14});
  assert.deepEqual(actionReadiness({kind: 'Skill', level: 5}, 14), {ready: true});
  assert.deepEqual(actionReadiness({kind: 'Support', level: 3}, 1), {ready: true}, 'support tiers have no level here');
  assert.deepEqual(actionReadiness({kind: 'Support', minLevel: 10}, 8), {ready: false, needs: 10});
  assert.deepEqual(actionReadiness({kind: 'Skill', level: 5}, null), {ready: true}, 'unknown level never hides a gem');
});
