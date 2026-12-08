import test from 'node:test';
import assert from 'node:assert/strict';
import {applyCampaignStarter, campaignStarters} from '../shared/campaignStarters.ts';
import {campaignGemHighlights, gemActionTitle, gemsMissingArt} from '../shared/gemCampaign.ts';
import art from '../src/gemArt.json' with {type: 'json'};

const steps = applyCampaignStarter(
  ['Clearfell Encampment', 'Clearfell', 'The Grelwood', 'The Red Vale', 'Hunting Grounds', 'Ogham Manor'].map(zone => ({zone, hint: ''})),
  campaignStarters[1],
).steps;

test('current step: the gem to take now is highlighted with its target', () => {
  const at = campaignGemHighlights(steps, 3);
  assert.equal(at.unlocking[0].gem, 'Controlled Destruction');
  assert.equal(at.unlocking[0].target, 'Spark');
});

test('next unlock points ahead to the next step that has gems', () => {
  const at = campaignGemHighlights(steps, 3);
  assert.ok(at.next);
  assert.equal(at.next.index, 4);
  assert.equal(at.next.zone, 'Hunting Grounds');
  assert.ok(at.next.actions.some(action => action.gem === 'Volcano'));
});

test('after the last gem step there is no next unlock', () => {
  assert.equal(campaignGemHighlights(steps, steps.length - 1).next, null);
});

test('out-of-range index gives nothing', () => {
  const at = campaignGemHighlights(steps, 99);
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
