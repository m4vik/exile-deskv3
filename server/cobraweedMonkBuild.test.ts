import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {importBuild} from '../shared/guide/importers.ts';
import {buildZoneNotes} from '../shared/guide/resolve.ts';
import {gemProgress, placeGemPlan} from '../shared/gemProgress.ts';
import {stepHere} from '../shared/guide/position.ts';
import type {BuildGuide} from '../shared/guide/schema.ts';
import {actOneRoute} from '../src/actOneRoute.ts';
import {actTwoRoute} from '../src/actTwoRoute.ts';
import {actThreeRoute} from '../src/actThreeRoute.ts';
import {actFourRoute} from '../src/actFourRoute.ts';
import {interludeRoute} from '../src/interludeRoute.ts';

const file = 'Campaign Guide Monk Build.json';
const raw = readFileSync(new URL('../shared/guideData/builds/cobraweed-monk.json', import.meta.url), 'utf8');
const steps = [...actOneRoute, ...actTwoRoute, ...actThreeRoute, ...actFourRoute, ...interludeRoute];
const here = stepHere(steps);

function load(): BuildGuide {
  const result = importBuild(raw, file);
  if (!result.ok) throw new Error(result.error);
  assert.deepEqual(result.warnings, []);
  return result.build;
}

test('the CobraWeed Monk imports as a native build with the same id as before', () => {
  const build = load();
  assert.equal(build.id, 'import:glacial-cascade-monk', 'the store derives builtin:cobraweed-glacial-cascade-monk from it');
  assert.match(build.name, /Monk/);
  assert.equal(build.className, 'Monk');
  assert.ok(build.gemPlan?.drops);
});

test('gems are icons from the plan, not text lines in zones', () => {
  const build = load();
  for (const [zone, notes] of Object.entries(build.zones ?? {})) assert.equal(notes.gems?.length ?? 0, 0, zone);
  assert.ok(buildZoneNotes(build, 'The Grelwood').notes?.some(line => line.includes('Frozen Locus')));
});

test('every plan point lands on its "here" zone, in route order', () => {
  const plan = load().gemPlan!;
  const placed = placeGemPlan(steps, plan);
  const indices = [...placed.keys()].sort((a, b) => a - b);
  assert.equal(indices.length, plan.points.length);
  plan.points.forEach((point, k) => assert.equal(here[indices[k]], point.zone, point.zone));
  // Tempest Flurry is Jamanra's gem: the second Halani Gates visit, not the first.
  const halani = indices[plan.points.findIndex(p => p.zone === 'The Halani Gates')];
  assert.equal(steps[halani].name, 'Return after the first Jamanra fight');
});

test('links add up through the campaign', () => {
  const plan = load().gemPlan!;
  const grelwood = steps.findIndex((s, i) => here[i] === 'The Grelwood');
  const early = gemProgress(steps, grelwood, plan).links;
  assert.deepEqual([...early.get('Glacial Cascade')!].sort(), ['Cold Attunement', 'Concentrated Area']);
  const late = gemProgress(steps, steps.length - 1, plan).links;
  for (const skill of ['Glacial Cascade', 'Frozen Locus', 'Pounce', 'Tempest Flurry', 'Frost Bomb', 'Ghost Dance']) assert.ok(late.has(skill), skill);
  assert.ok(late.get('Frost Bomb')!.has('Potent Exposure'));
  assert.equal(gemProgress(steps, grelwood - 1, plan).links.size, 0, 'nothing before the Grelwood');
});
