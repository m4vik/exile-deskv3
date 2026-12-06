import assert from 'node:assert/strict';
import test from 'node:test';
import {rewardsAt, rewardsBySteps, stepLocations} from '../shared/campaignGuide.ts';

test('a step is played in the zone entered by the previous step', () => {
  const steps = [{zone: 'Clearfell Encampment'}, {zone: 'Clearfell'}, {zone: 'The Grelwood'}, {zone: ''}, {zone: 'The Red Vale'}];
  assert.deepEqual(stepLocations(steps), ['The Riverbank', 'Clearfell Encampment', 'Clearfell', 'The Grelwood', 'The Grelwood']);
});

test('Clearfell rewards land on the step walked through Clearfell, once', () => {
  const steps = [{zone: 'Clearfell'}, {zone: 'The Grelwood'}, {zone: 'Clearfell'}, {zone: 'The Red Vale'}];
  const shown = rewardsBySteps(steps).map(list => list.map(item => item.reward));
  assert.ok(shown[1].includes('+10% to Cold Resistance'));
  assert.ok(shown[1].some(text => text.includes('Uncut Support Gem')));
  assert.deepEqual(shown[3], []);
});

test('route aliases like "The Azak Bog | Azak Bog" still find rewards', () => {
  assert.ok(rewardsAt('The Azak Bog | Azak Bog').some(item => item.kind === 'spirit'));
});

test('Clearfell lists the guaranteed gem chest, and the Grim Tangle the Una skip', async () => {
  const {tricksAt} = await import('../shared/campaignGuide.ts');
  assert.ok(rewardsAt('Clearfell').some(item => item.kind === 'chest' && item.task.includes('Mysterious Campsite')));
  assert.ok(tricksAt('The Grim Tangle').some(item => item.type === 'skip' && item.title.includes('Уну')));
});

test('tricks land on the first step played in their area, once', async () => {
  const {tricksBySteps} = await import('../shared/campaignGuide.ts');
  const steps = [{zone: 'The Grelwood'}, {zone: 'The Grim Tangle'}, {zone: 'The Grelwood'}, {zone: 'The Grim Tangle'}, {zone: 'X'}];
  const shown = tricksBySteps(steps).map(list => list.map(item => item.title));
  assert.ok(shown[1].length > 0 && shown[2].some(title => title.includes('Уну')));
  assert.deepEqual(shown[4], []);
});
