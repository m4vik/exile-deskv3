import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {importBuild} from '../shared/guide/importers.ts';
import {buildZoneNotes} from '../shared/guide/resolve.ts';
import {gemProgress, placeGemPlan} from '../shared/gemProgress.ts';
import {actionReadiness, stepHere} from '../shared/guide/position.ts';
import {actOneRoute} from '../src/actOneRoute.ts';
import {actTwoRoute} from '../src/actTwoRoute.ts';
import {actThreeRoute} from '../src/actThreeRoute.ts';
import {actFourRoute} from '../src/actFourRoute.ts';
import {interludeRoute} from '../src/interludeRoute.ts';

const FILE = 'cobraweed-ice-shot.json';
const raw = readFileSync(new URL('../shared/guideData/builds/' + FILE, import.meta.url), 'utf8');
const route = JSON.parse(readFileSync(new URL('../shared/guideData/genericRoute.json', import.meta.url), 'utf8'));
const routeZones = new Set<string>(route.acts.flatMap((act: {zones: {zone: string}[]}) => act.zones.map(zone => zone.zone)));
const steps = [...actOneRoute, ...actTwoRoute, ...actThreeRoute, ...actFourRoute, ...interludeRoute];
const here = stepHere(steps);

function load() {
  const result = importBuild(raw, FILE);
  if (!result.ok) throw new Error(result.error);
  return result.build;
}

test('the Ice Shot build is a native build file with its passport', () => {
  const result = importBuild(raw, FILE);
  assert.ok(result.ok, result.ok ? '' : result.error);
  assert.deepEqual(result.warnings, []);
  const build = result.build;
  assert.equal(build.id, 'import:ice-shot', 'the id stays the same as the old Exile-UI import (builtin:cobraweed-ice-shot)');
  assert.equal(build.className, 'Ranger');
  assert.equal(build.ascendancy, 'Deadeye');
  assert.ok(build.source && build.patch && build.updated);
});

test('zone keys are English campaign zone names and carry no gem lines (gems come from the plan)', () => {
  const build = load();
  // Interlude zones are route steps but have no Generic entry yet, so both lists count.
  const missing = Object.keys(build.zones ?? {}).filter(zone => !routeZones.has(zone) && !here.includes(zone));
  assert.deepEqual(missing, []);
  for (const zone of Object.keys(build.zones ?? {})) assert.equal(buildZoneNotes(build, zone).gems?.length ?? 0, 0, zone);
});

test('every gem action lands on the route, in the zone the player is in', () => {
  const plan = load().gemPlan!;
  const placed = placeGemPlan(steps, plan);
  assert.equal([...placed.values()].flat().length, plan.points.flatMap(p => p.actions).length);
  for (const [index, actions] of placed) {
    for (const action of actions) {
      const point = plan.points.find(p => p.actions.includes(action));
      if (point) assert.equal(here[index], point.zone, `${action.gem} is shown while the player is in ${point.zone}`);
    }
  }
});

test('the first gems show on the beach, and the level-31 swap turns Lightning Arrow into Ice Shot', () => {
  const plan = load().gemPlan!;
  assert.deepEqual(gemProgress(steps, 0, plan).now.map(a => a.gem), ['Lightning Arrow', 'Lightning Rod']);
  const beforeAct3 = steps.findIndex(step => step.zone === 'Sandswept Marsh');
  const act2 = gemProgress(steps, beforeAct3, plan).links;
  assert.ok(act2.get('Lightning Arrow')?.has('Rapid Attacks I'));
  assert.ok(act2.get('Snipe')?.has('Elemental Armament II'));
  assert.ok(act2.has('Herald of Thunder'));
  const act3 = gemProgress(steps, beforeAct3 + 1, plan).links;
  assert.ok(act3.has('Ice Shot'));
  assert.ok(!act3.has('Lightning Arrow'), 'Ice Shot replaces Lightning Arrow');
  assert.ok(act3.has('Herald of Ice') && !act3.has('Herald of Thunder'), 'Herald of Ice replaces Herald of Thunder');
});

test('level gates from the guide mark gems, they do not move them', () => {
  const plan = load().gemPlan!;
  const all = plan.points.flatMap(p => p.actions);
  const snipe = all.find(a => a.gem === 'Snipe')!;
  assert.equal(snipe.minLevel, 24);
  assert.ok(!actionReadiness(snipe, 20).ready);
  assert.ok(actionReadiness(snipe, 24).ready);
  assert.equal(all.find(a => a.gem === 'Ice Shot')!.minLevel, 31);
});

test('drop priorities exist for every campaign act', () => {
  const drops = load().gemPlan!.drops!;
  for (const act of ['act1', 'act2', 'act3', 'act4', 'interlude']) {
    assert.ok(drops.plans[act]?.Skill.length, act);
    assert.ok(drops.targets[act]?.length, act);
    assert.ok(drops.swaps[act], act);
  }
});
