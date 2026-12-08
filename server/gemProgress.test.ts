import test from 'node:test';
import assert from 'node:assert/strict';
import {gemProgress, placeGemPlan} from '../shared/gemProgress.ts';
import {starterGemPlan} from '../shared/guide/starterGemPlans.ts';
import {actOneRoute} from '../src/actOneRoute.ts';
import {actTwoRoute} from '../src/actTwoRoute.ts';
import {routeStart, stepHere} from '../shared/guide/position.ts';

const plan = starterGemPlan('ice-nova-stormweaver')!;
const steps = actOneRoute;
const at = (name: string) => steps.findIndex(step => step.name === name);

test('a point lands on the step played in its zone: the Riverbank gem is on the first step', () => {
  assert.deepEqual(gemProgress(steps, 0, plan).now.map(a => a.gem), ['Spark']);
  // Step "Enter the Red Vale" is played in the Grelwood: the Grelwood point (first support) is there.
  assert.equal(gemProgress(steps, at('Enter the Red Vale'), plan).now[0]?.gem, 'Controlled Destruction');
});

test('route rewinds restore links; moving a support does not duplicate it', () => {
  const early = gemProgress(steps, at('Enter the Red Vale'), plan);
  assert.ok(early.links.get('Spark')?.has('Controlled Destruction'));
  const late = gemProgress(steps, steps.length - 1, plan);
  assert.ok(!late.links.has('Spark') && !late.links.has('Volcano'));
  assert.ok(late.links.get('Ember Fusillade')?.has('Controlled Destruction'));
  assert.equal(gemProgress(steps, steps.length - 1).links.size, 0, 'no plan, no gems');
});

test('a revisited zone takes the visit named by `step`, else the next visit in plan order', () => {
  const placed = placeGemPlan(steps, {points: [
    {zone: 'Hunting Grounds', actions: [{source: 'a', gem: 'First'}]},
    {zone: 'Hunting Grounds', step: 'Enter the Ogham Farmlands', actions: [{source: 'b', gem: 'Second'}]},
  ]});
  assert.deepEqual(placed.get(at('Enter Freythorn'))?.map(a => a.gem), ['First']);
  assert.deepEqual(placed.get(at('Enter the Ogham Farmlands'))?.map(a => a.gem), ['Second']);
});

test('an act route finds its start on the full route and keeps the same gems as the full route', () => {
  const full = [...actOneRoute, ...actTwoRoute];
  const start = routeStart(actTwoRoute, full);
  assert.equal(start, stepHere(full)[actOneRoute.length]);
  const own = placeGemPlan(actTwoRoute, plan, start);
  const onFull = placeGemPlan(full, plan);
  // Step 0 is played in the zone the previous act ends in, so it also gets that stay's gems; the rest match.
  for (const [i, actions] of own) if (i > 0) assert.deepEqual(onFull.get(i + actOneRoute.length), actions, actTwoRoute[i].name);
  assert.ok(own.size > 3);
});
