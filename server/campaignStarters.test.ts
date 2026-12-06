import test from 'node:test';
import assert from 'node:assert/strict';
import {applyCampaignStarter, campaignStarters, splitCampaignHint} from '../shared/campaignStarters.ts';
import {actOneRoute} from '../src/actOneRoute.ts';
import {actTwoRoute} from '../src/actTwoRoute.ts';
import {actThreeRoute} from '../src/actThreeRoute.ts';
import {actFourRoute} from '../src/actFourRoute.ts';
import {interludeRoute} from '../src/interludeRoute.ts';
import {actFiveSixTemplate} from '../src/actFiveSixRoute.ts';

test('starter checkpoints match the built-in route before the correct transition', () => {
  const route = [...actOneRoute, ...actTwoRoute, ...actThreeRoute, ...actFourRoute, ...interludeRoute];
  for (const starter of campaignStarters) {
    const result = applyCampaignStarter(route, starter);
    assert.deepEqual(result.missing, [], starter.title);
    assert.equal(result.placed, starter.checkpoints.length);
    assert.deepEqual(result.steps.map(step => step.zone), route.map(step => step.zone));
    assert.deepEqual(applyCampaignStarter(result.steps).steps, route);
  }
  const ranger = applyCampaignStarter(route, campaignStarters[0]).steps;
  assert.doesNotMatch(ranger.find(step => step.name === 'Войти в деревню Огам')!.hint, /Warden Bow/);
  assert.match(ranger.find(step => step.name === 'Вернуться в деревню Огам')!.hint, /Warden Bow/);
  assert.equal(applyCampaignStarter(actFiveSixTemplate, campaignStarters[0]).placed, 0);
});

test('switching starter tips preserves route text and PoB2, even on a previously blank step', () => {
  const ranger = campaignStarters.find(starter => starter.id === 'ice-shot')!;
  const grenades = campaignStarters.find(starter => starter.id === 'grenades')!;
  const route = [
    {zone: 'g1_Town', hint: 'Лагерь'},
    {zone: 'Town | G1_2', hint: ' · [PoB2] Rapid Casting'},
  ];
  const first = applyCampaignStarter(route, ranger);
  assert.match(splitCampaignHint(first.steps[1].hint).starter, /Lightning Arrow/);
  assert.deepEqual(applyCampaignStarter(first.steps, ranger).steps, first.steps);
  const second = applyCampaignStarter(first.steps, grenades);
  assert.match(splitCampaignHint(second.steps[1].hint).starter, /Explosive Grenade/);
  assert.equal(splitCampaignHint(second.steps[1].hint).build, 'Rapid Casting');
  assert.doesNotMatch(second.steps[1].hint, /Lightning Arrow/);
  assert.deepEqual(applyCampaignStarter(second.steps).steps, route);
});
