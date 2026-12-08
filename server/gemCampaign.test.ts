import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignGemHighlights, gemActionTitle, gemsMissingArt} from '../shared/gemCampaign.ts';
import {starterGemPlan} from '../shared/guide/starterGemPlans.ts';
import {actOneRoute} from '../src/actOneRoute.ts';
import art from '../src/gemArt.json' with {type: 'json'};

const steps = actOneRoute;
const plan = starterGemPlan('ice-nova-stormweaver')!;
const redVale = steps.findIndex(step => step.name === 'Enter the Red Vale');

test('current step: the gem to take now is highlighted with its target', () => {
  const at = campaignGemHighlights(steps, redVale, plan);
  assert.equal(at.unlocking[0].gem, 'Controlled Destruction');
  assert.equal(at.unlocking[0].target, 'Spark');
});

test('next unlock points ahead to the next step that has gems, named by the zone it is played in', () => {
  const at = campaignGemHighlights(steps, redVale, plan);
  assert.ok(at.next);
  assert.equal(at.next.zone, 'The Grim Tangle');
  assert.ok(at.next.actions.some(action => action.gem === 'Essence Drain'));
});

test('a gem above the character level is marked with the level it needs', () => {
  const cemetery = campaignGemHighlights(steps, redVale, plan, {level: 4}).next!;
  assert.equal(cemetery.actions[0].needsLevel, 6, 'uncut level 3 needs character level 6');
  assert.equal(campaignGemHighlights(steps, redVale, plan, {level: 8}).next!.actions[0].needsLevel, undefined);
  assert.match(gemActionTitle(cemetery.actions[0]), /needs character level 6/);
});

test('after the last gem step there is no next unlock', () => {
  assert.equal(campaignGemHighlights(steps, steps.length - 1, plan).next, null);
});

test('out-of-range index gives nothing', () => {
  const at = campaignGemHighlights(steps, 99, plan);
  assert.deepEqual(at.unlocking, []);
  assert.equal(at.next, null);
});

test('tooltip text names the gem, its link, its level and its source', () => {
  assert.equal(
    gemActionTitle({source: 'Renly', gem: 'Frost Bomb', level: 1, kind: 'Skill'}),
    'Frost Bomb · level 1 · Skill · from Renly',
  );
  assert.equal(
    gemActionTitle({source: 'First support', gem: 'Controlled Destruction', target: 'Spark', kind: 'Support'}),
    'Controlled Destruction · Support · → Spark · from First support',
  );
});

test('gems without icon art are reported, gems with art are not', () => {
  assert.deepEqual(gemsMissingArt(['Spark', 'Glacial Cascade', 'Spark'], art), ['Glacial Cascade']);
});
