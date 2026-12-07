import test from 'node:test';
import assert from 'node:assert/strict';
import {autoTag, entityIds, parseHintText, plainHintText} from '../shared/guide/tokens.ts';
import {buildZoneNotes, cycleVariant, decoderFor, flattenRoute, locateZone, nextZone, zoneHints} from '../shared/guide/resolve.ts';
import {builtinBuilds} from '../shared/guide/builtinBuilds.ts';
import {BUILD_FORMAT, type BuildGuide, type GenericRoute} from '../shared/guide/schema.ts';

test('Hint markup: entities with and without a label, malformed markup stays text', () => {
  const segments = parseHintText('Open the [[obj:sun-chest]] for a [[item:lesser-jewel|Lesser Jewel]]. [[bad markup]]');
  assert.deepEqual(segments.map(s => s.type), ['text', 'entity', 'text', 'entity', 'text']);
  assert.deepEqual(segments[1], {type: 'entity', id: 'obj:sun-chest', kind: 'obj', slug: 'sun-chest', text: 'Sun Chest'});
  assert.equal(segments[3].type === 'entity' && segments[3].text, 'Lesser Jewel');
  assert.equal(plainHintText('Kill [[boss:beira|Beira]] then [[npc:renly]]'), 'Kill Beira then Renly');
  assert.deepEqual(entityIds('[[item:a]] [[item:a]] [[boss:b]]'), ['item:a', 'boss:b']);
});

test('autoTag marks known names once, longest first, whole words only', () => {
  const names = [{id: 'item:lesser-jewel', name: 'Lesser Jewel'}, {id: 'item:jewel', name: 'Jewel'}, {id: 'boss:beira', name: 'Beira'}];
  assert.equal(autoTag('Take the Lesser Jewel from Beira', names), 'Take the [[item:lesser-jewel|Lesser Jewel]] from [[boss:beira|Beira]]');
  assert.equal(autoTag('Jewellery is not a jewel', names), 'Jewellery is not a [[item:jewel|jewel]]');
  assert.equal(autoTag('Already [[item:x]] tagged Beira', names), 'Already [[item:x]] tagged Beira');
});

const route: GenericRoute = {patch: 'test', acts: [
  {id: 'act1', name: 'Act 1', zones: [
    {zone: 'Clearfell Encampment', steps: ['Talk to Renly']},
    {zone: 'Clearfell', steps: ['Kill [[boss:beira|Beira]]'], rewards: [{kind: 'resist', text: '+10% Cold Resistance'}]},
    {zone: 'Clearfell Encampment', steps: ['Second town visit']},
  ]},
  {id: 'act2', name: 'Act 2', zones: [{zone: 'Vastiri Outskirts', steps: ['Follow the spears']}]},
]};

test('Route lookup: repeated towns follow the previous location, next crosses acts', () => {
  const first = locateZone(route, 'Clearfell Encampment')!;
  assert.equal(first.zone.steps[0], 'Talk to Renly');
  const wood = locateZone(route, 'Clearfell')!;
  assert.equal(locateZone(route, 'Clearfell Encampment', wood)!.zone.steps[0], 'Second town visit');
  const last = locateZone(route, 'Clearfell Encampment', wood)!;
  assert.equal(nextZone(route, last)!.zone.zone, 'Vastiri Outskirts');
  assert.equal(flattenRoute(route).length, 4);
  assert.equal(locateZone(route, 'Nowhere'), undefined);
});

test('Generic hints are always there; build hints are added, never replace them', () => {
  const build: BuildGuide = {
    format: BUILD_FORMAT, id: 'b', name: 'B',
    zones: {Clearfell: {gems: ['Uncut Skill Gem → Ice Nova'], notes: ['Kite Beira'], regex: [{label: 'Boots', regex: 'nn sp'}]}},
    vendorRegex: [{label: 'Boots', regex: 'nn sp', act: 'act1'}, {label: 'Wands', regex: 'wand', act: 'act2'}],
    breakpoints: [{text: 'Weapon swap at 14', minLevel: 14}, {text: 'Always', act: 'act1'}],
    bosses: [{boss: 'Beira', zone: 'Clearfell', text: 'Stay out of the frost'}],
  };
  const generic = zoneHints({zone: 'Clearfell', route});
  assert.deepEqual(generic.map(h => h.layer), ['generic', 'generic']);
  const mixed = zoneHints({zone: 'Clearfell', route, build, level: 15});
  assert.deepEqual(mixed.filter(h => h.layer === 'generic').length, 2);
  assert.deepEqual(mixed.filter(h => h.layer === 'build').map(h => h.kind), ['gem', 'note', 'boss', 'breakpoint', 'breakpoint', 'regex']);
  assert.equal(mixed.find(h => h.kind === 'regex')!.regex, 'nn sp');
  assert.equal(zoneHints({zone: 'Clearfell', route, build, level: 10}).filter(h => h.kind === 'breakpoint').length, 1);
  // No route entry: the fallback lines are the generic layer.
  assert.deepEqual(zoneHints({zone: 'The Grelwood', route, fallbackGeneric: ['Follow the roots']}).map(h => h.text), ['Follow the roots']);
});

test('Built-in starters become build guides with zone and act notes', () => {
  const builds = builtinBuilds();
  const nova = builds.find(b => b.id === 'builtin:ice-nova-stormweaver')!;
  assert.ok(nova.acts?.act1?.summary);
  assert.ok(buildZoneNotes(nova, 'The Grelwood').notes!.length > 0);
  assert.ok(builds.every(b => b.format === BUILD_FORMAT && b.origin === 'builtin'));
});

test('Act-Decoder lookup and variant cycling', () => {
  const data = {patch: 't', zones: {'The Grelwood': {mode: 'rule' as const, rule: 'Roots lead to the waypoint'}}};
  assert.equal(decoderFor(data, 'The Grelwood').mode, 'rule');
  assert.equal(decoderFor(data, 'Unknown').mode, 'none');
  assert.equal(cycleVariant(0, 3, -1), 2);
  assert.equal(cycleVariant(2, 3, 1), 0);
  assert.equal(cycleVariant(0, 0, 1), 0);
});

import {existsSync, readFileSync} from 'node:fs';
import {cleanExileUiLine, importBuild} from '../shared/guide/importers.ts';
import {stepDecoder} from '../shared/guide/resolve.ts';

test('Exile-UI line markup becomes readable text', () => {
  assert.equal(cleanExileUiLine('(img:in-out2) enter areaidg1_2 ;; clearfell').text, 'Enter Clearfell');
  assert.equal(cleanExileUiLine('(img:quest_2) kill (img:checkpoint) beira').text, 'Kill beira');
  assert.deepEqual(cleanExileUiLine('(color:99ddff)GLACIAL CASCADE MONK BUILD').header, 'GLACIAL CASCADE MONK BUILD');
  assert.equal(cleanExileUiLine('(img:support) take the_bloated_miller || sell').gem, true);
});

test('Imports the MIT Exile-UI default guide; native files round-trip; junk is refused', () => {
  const guide = readFileSync(new URL('../shared/guideData/fixtures/exile-ui-default-guide-2.json', import.meta.url), 'utf8');
  const result = importBuild(guide, 'default guide 2.json');
  assert.ok(result.ok);
  if (result.ok) {
    assert.ok(Object.keys(result.build.zones!).length > 20);
    assert.ok(result.warnings.some(w => w.includes('No build section')));
  }
  const native = importBuild(JSON.stringify({format: 'exile-desk-build/1', name: 'Mine', zones: {Clearfell: {notes: ['x']}}, vendorRegex: [{label: 'b', regex: 'nn sp'}]}));
  assert.ok(native.ok && native.build.id === 'import:mine' && native.build.vendorRegex![0].regex === 'nn sp');
  assert.equal(importBuild('nope').ok, false);
  assert.equal(importBuild('{"a":1}').ok, false);
});

// CobraWeed guides have no licence, so they are not committed; the test runs when a local copy exists.
const cobra = new URL('../shared/guideData/fixtures/cobraweed-monk.json', import.meta.url);
test('Imports a CobraWeed build guide: only the build section, keyed by zone', {skip: !existsSync(cobra)}, () => {
  const result = importBuild(readFileSync(cobra, 'utf8'), 'Campaign Guide Monk Build.json');
  assert.ok(result.ok);
  if (!result.ok) return;
  assert.match(result.build.name, /Monk/i);
  assert.equal(result.warnings.some(w => w.includes('No build section')), false);
  const all = Object.values(result.build.zones!).flatMap(z => [...z.notes!, ...z.gems!]);
  assert.ok(all.length > 10);
});

test('Decoder stepping: identifiers cycle and reset the layout; Ctrl walks layouts', () => {
  const entry = {mode: 'layouts' as const, variants: [{id: '1', label: 'a', hint: '', layouts: [{id: '1_1', image: 'x'}, {id: '1_2', image: 'y'}]}, {id: '2', label: 'b', hint: ''}]};
  assert.deepEqual(stepDecoder(entry, {variant: 0, layout: 0}, 'layout'), {variant: 0, layout: 1});
  assert.deepEqual(stepDecoder(entry, {variant: 0, layout: 1}, 'layout'), {variant: 0, layout: 0});
  assert.deepEqual(stepDecoder(entry, {variant: 0, layout: 1}, 'next'), {variant: 1, layout: 0});
  assert.deepEqual(stepDecoder(entry, {variant: 0, layout: 0}, 'prev'), {variant: 1, layout: 0});
});

test('Shipped guide data is well formed', async () => {
  const route = (await import('../shared/guideData/genericRoute.json', {with: {type: 'json'}})).default as unknown as GenericRoute;
  const entities = (await import('../shared/guideData/entities.json', {with: {type: 'json'}})).default as Record<string, unknown>;
  assert.ok(route.acts.length >= 4);
  const missing = new Set<string>();
  for (const act of route.acts) for (const zone of act.zones) for (const step of zone.steps) for (const id of entityIds(step)) if (!entities[id]) missing.add(id);
  assert.deepEqual([...missing], []);
  assert.ok(zoneHints({zone: 'G1_2', route}).some(h => h.kind === 'step'), 'area id finds Clearfell');
});
