import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {importBuild} from '../shared/guide/importers.ts';
import {actOfLoadoutLabel, buildZoneNotes, loadoutForAct} from '../shared/guide/resolve.ts';

const route = JSON.parse(readFileSync(new URL('../shared/guideData/genericRoute.json', import.meta.url), 'utf8'));
const routeZones: string[] = route.acts.flatMap((act: {zones: {zone: string}[]}) => act.zones.map(zone => zone.zone));
const buildsDir = new URL('../shared/guideData/builds/', import.meta.url);

test('every bundled build file imports and has notes on at least one campaign zone', () => {
  const files = readdirSync(buildsDir).filter(name => name.endsWith('.json'));
  assert.ok(files.length >= 3, 'the bundled builds are present');
  for (const file of files) {
    const result = importBuild(readFileSync(new URL(file, buildsDir), 'utf8'), file);
    assert.ok(result.ok, `${file}: ${result.ok ? '' : result.error}`);
    const covered = routeZones.some(zone => {
      const notes = buildZoneNotes(result.build, zone);
      return (notes.gems?.length ?? 0) + (notes.notes?.length ?? 0) + (notes.regex?.length ?? 0) > 0;
    });
    assert.ok(covered, `${file} has no zone lines on the campaign route`);
  }
});

test('a variant label names its act, and endgame labels name none', () => {
  assert.equal(actOfLoadoutLabel('Act 4'), 'act4');
  assert.equal(actOfLoadoutLabel('act 1'), 'act1');
  assert.equal(actOfLoadoutLabel('Interlude'), 'interlude');
  assert.equal(actOfLoadoutLabel('Red Maps'), undefined);
});

test('an explicit act on a variant wins over its label', () => {
  const result = importBuild(JSON.stringify({format: 'exile-desk-build/1', name: 'Any build', loadouts: [
    {label: 'Act 2', skills: [{gem: 'Ice Nova'}], gear: []},
    {label: 'Gear run', act: 'act3', skills: [{gem: 'Frost Bomb'}], gear: []},
    {label: 'Act 4 mapping', act: 'custom', skills: [{gem: 'Spark'}], gear: []},
  ]}));
  if (!result.ok) throw new Error(result.error);
  assert.equal(loadoutForAct(result.build, 'act2')?.label, 'Act 2');
  assert.equal(loadoutForAct(result.build, 'act3')?.label, 'Gear run');
  assert.equal(loadoutForAct(result.build, 'act4'), undefined, 'an explicit non-act id keeps the label from matching');
  assert.equal(loadoutForAct(result.build, 'act1'), undefined);
});

// ---- One validator every build passes (bundled files and built-in starters). See docs/BUILD-ANALYSIS.md §8.
import {builtinBuilds} from '../shared/guide/builtinBuilds.ts';
import {placeGemPlan} from '../shared/gemProgress.ts';
import {stepHere} from '../shared/guide/position.ts';
import {zoneMatches} from '../shared/campaignZoneMatch.ts';
import type {BuildGuide} from '../shared/guide/schema.ts';
import {actOneRoute} from '../src/actOneRoute.ts';
import {actTwoRoute} from '../src/actTwoRoute.ts';
import {actThreeRoute} from '../src/actThreeRoute.ts';
import {actFourRoute} from '../src/actFourRoute.ts';
import {interludeRoute} from '../src/interludeRoute.ts';
import catalog from '../src/gameItemCatalog.json' with {type: 'json'};

const fullRoute = [...actOneRoute, ...actTwoRoute, ...actThreeRoute, ...actFourRoute, ...interludeRoute];
const fullHere = stepHere(fullRoute);
const gemNames = new Set((catalog.items as unknown[][]).map(row => row[1] as string));
/** Ascendancy nodes that grant a gem are not items, so they are not in the catalog. */
const NOT_ITEMS = new Set(['Supporting Fire']);
const CAMPAIGN_ACTS = new Set(['act1', 'act2', 'act3', 'act4', 'act5', 'act6', 'interlude', 'interlude1', 'interlude2', 'interlude3']);

function allBuilds(): BuildGuide[] {
  const files = readdirSync(buildsDir).filter(name => name.endsWith('.json')).map(file => {
    const result = importBuild(readFileSync(new URL(file, buildsDir), 'utf8'), file);
    if (!result.ok) throw new Error(`${file}: ${result.error}`);
    return result.build;
  });
  const template = importBuild(readFileSync(new URL('../docs/templates/build-template.json', import.meta.url), 'utf8'), 'build-template.json');
  if (!template.ok) throw new Error(template.error);
  return [...files, ...builtinBuilds(), template.build];
}

/** Every problem a build has against the current route and catalog; empty when it is fine. */
function validateBuild(build: BuildGuide): string[] {
  const out: string[] = [];
  const onRoute = (zone: string) => fullHere.some(here => here && zoneMatches(here, zone)) || routeZones.some(z => zoneMatches(z, zone));
  for (const zone of Object.keys(build.zones ?? {})) if (!onRoute(zone)) out.push(`zones: "${zone}" is not a campaign zone`);
  for (const boss of build.bosses ?? []) if (boss.zone && !onRoute(boss.zone)) out.push(`bosses: "${boss.zone}" is not a campaign zone`);
  const plan = build.gemPlan;
  if (plan) {
    const placed = [...placeGemPlan(fullRoute, plan).values()].flat().length;
    const total = plan.points.flatMap(p => p.actions).length;
    if (placed !== total) {
      // Find the first point that did not land, to name it.
      let missing = '';
      for (let n = 1; n <= plan.points.length && !missing; n++) {
        const part = {points: plan.points.slice(0, n)};
        if ([...placeGemPlan(fullRoute, part).values()].flat().length < part.points.flatMap(p => p.actions).length) missing = plan.points[n - 1].zone;
      }
      out.push(`gemPlan: ${total - placed} action(s) do not land on the route (first: "${missing}"; points must be in route order, zone = where the player is)`);
    }
    for (const point of plan.points) if (point.step && !fullRoute.some(s => s.name === point.step)) out.push(`gemPlan: step "${point.step}" is not a route step`);
    const gems = [...plan.points.flatMap(p => p.actions.flatMap(a => [a.gem, a.target, a.from, a.replace])),
      ...Object.values(plan.drops?.plans ?? {}).flatMap(p => [...p.Skill, ...p.Support].flatMap(pick => [pick[1], pick[2]])),
      ...Object.values(plan.drops?.targets ?? {}).flat(2)];
    for (const gem of new Set(gems)) if (gem && !gemNames.has(gem) && !NOT_ITEMS.has(gem)) out.push(`gem "${gem}" is not in the item catalog`);
    for (const act of Object.keys(plan.drops?.plans ?? {})) if (!CAMPAIGN_ACTS.has(act)) out.push(`drops: "${act}" is not an act id`);
  }
  for (const variant of build.loadouts ?? []) {
    for (const skill of variant.skills) for (const gem of [skill.gem, ...skill.supports]) {
      if (!gemNames.has(gem) && !NOT_ITEMS.has(gem)) out.push(`loadout ${variant.label}: gem "${gem}" is not in the item catalog`);
    }
  }
  const regexes = [...(build.vendorRegex ?? []), ...Object.values(build.zones ?? {}).flatMap(z => z.regex ?? [])];
  for (const entry of regexes) if (entry.regex.length > 250) out.push(`regex "${entry.label}" is ${entry.regex.length} characters (max 250)`);
  return out;
}

test('every build passes the generic validator: zones, gem plan, gem names, regex length', () => {
  const problems = allBuilds().flatMap(build => validateBuild(build).map(problem => `${build.name}: ${problem}`));
  assert.deepEqual(problems, []);
});

test('campaign loadouts of every build are found by their act', () => {
  for (const build of allBuilds()) {
    for (const variant of build.loadouts ?? []) {
      const act = variant.act ?? actOfLoadoutLabel(variant.label);
      if (act && CAMPAIGN_ACTS.has(act)) assert.equal(loadoutForAct(build, act)?.label, variant.label, `${build.name}: ${variant.label}`);
    }
  }
});

test('the validator catches a point that is out of route order or in an unknown zone', () => {
  const bad = validateBuild({format: 'exile-desk-build/1', id: 'x', name: 'x', gemPlan: {points: [
    {zone: 'The Red Vale', actions: [{source: 'a', gem: 'Spark'}]},
    {zone: 'Clearfell', actions: [{source: 'b', gem: 'Not A Gem'}]},
  ]}});
  assert.ok(bad.some(line => line.includes('do not land')));
  assert.ok(bad.some(line => line.includes('"Not A Gem"')));
});
