import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {importBuild} from '../shared/guide/importers.ts';
import {buildRegexesFor, buildZoneNotes, loadoutForAct} from '../shared/guide/resolve.ts';
import {starterOfBuild} from '../shared/characterHelp.ts';

const file = new URL('../shared/guideData/builds/pohx-permafrost-witchhunter.json', import.meta.url);
const raw = readFileSync(file, 'utf8');
const route = JSON.parse(readFileSync(new URL('../shared/guideData/genericRoute.json', import.meta.url), 'utf8'));
const routeZones = new Set<string>();
for (const act of route.acts) for (const zone of act.zones) routeZones.add(zone.zone);

test('the Pohx build imports with its metadata and act notes', () => {
  const result = importBuild(raw, 'pohx-permafrost-witchhunter.json');
  assert.ok(result.ok, result.ok ? '' : result.error);
  const build = result.build;
  assert.equal(build.name, "Pohx's Permafrost SSF Witchhunter / Shatter Tactician");
  assert.equal(build.className, 'Mercenary');
  assert.equal(build.source, 'https://mobalytics.gg/poe-2/builds/pohx-shatter-tactician');
  assert.deepEqual(result.warnings, []);
  for (const act of ['act1', 'act2', 'act3', 'act4']) assert.ok(build.acts?.[act]?.notes?.length, act);
});

test('every zone key in the build is a zone name the campaign guide uses', () => {
  const build = importBuild(raw, 'pohx-permafrost-witchhunter.json');
  if (!build.ok) throw new Error(build.error);
  const missing = Object.keys(build.build.zones ?? {}).filter(zone => !routeZones.has(zone));
  assert.deepEqual(missing, []);
});

test('the Riverbank shows the weapon-set gems and the lock step', () => {
  const build = importBuild(raw, 'pohx-permafrost-witchhunter.json');
  if (!build.ok) throw new Error(build.error);
  const notes = buildZoneNotes(build.build, 'The Riverbank');
  assert.equal(notes.gems?.length, 2);
  assert.ok(notes.notes?.some(line => line.includes('lock icon')));
});

test('the campaign regex fits the 250-character limit', () => {
  const build = importBuild(raw, 'pohx-permafrost-witchhunter.json');
  if (!build.ok) throw new Error(build.error);
  const regex = build.build.vendorRegex?.[0]?.regex ?? '';
  assert.ok(regex.length > 0 && regex.length <= 250, `length ${regex.length}`);
});

test('the loadouts carry the nine planner variants, with skill links and gear mods', () => {
  const build = importBuild(raw, 'pohx-permafrost-witchhunter.json');
  if (!build.ok) throw new Error(build.error);
  const loadouts = build.build.loadouts ?? [];
  assert.deepEqual(loadouts.map(v => v.label), ['Act 1', 'Act 2', 'Act 3', 'Act 4', 'Interlude', 'Early/Mid Mapping', 'Red Maps', 'Sorc Ward Swap', "Constricting Command + Rakiata's"]);
  const act1 = loadouts[0];
  const bolts = act1.skills.find(s => s.gem === 'Permafrost Bolts');
  assert.deepEqual(bolts?.supports, ['Ice Bite', 'Elemental Armament I']);
  assert.equal(bolts?.weaponSet, 1);
  const weapon = act1.gear.find(g => g.slot === 'Weapon');
  assert.equal(weapon?.item, 'Varnished Crossbow');
  assert.equal(weapon?.level, 16);
  assert.ok(weapon?.mods.includes('Adds 1 to 4 Lightning Damage'));
  assert.ok(!weapon?.mods.some(mod => /^\d+\./.test(mod)), 'mod numbering is stripped');
});

test('a loadout row without a name is dropped, not shown empty', () => {
  const json = JSON.stringify({format: 'exile-desk-build/1', name: 'X', loadouts: [
    {label: 'A', skills: [{gem: ''}], gear: [{slot: 'Helmet', item: ''}]},
    {label: 'B', skills: [{gem: 'Herald of Ice', supports: ['Magnified Area I'], weaponSet: 'both', level: 10}], gear: []},
  ]});
  const result = importBuild(json);
  if (!result.ok) throw new Error(result.error);
  const kept = result.build.loadouts ?? [];
  assert.deepEqual(kept.map(v => v.label), ['B']);
  assert.deepEqual(kept[0].skills, [{gem: 'Herald of Ice', supports: ['Magnified Area I'], weaponSet: 'both', level: 10}]);
  assert.deepEqual(kept[0].gear, []);
});

test('the planner variant is found by campaign act; endgame variants match no act', () => {
  const build = importBuild(raw, 'pohx-permafrost-witchhunter.json');
  if (!build.ok) throw new Error(build.error);
  assert.equal(loadoutForAct(build.build, 'act2')?.label, 'Act 2');
  assert.equal(loadoutForAct(build.build, 'interlude')?.label, 'Interlude');
  assert.equal(loadoutForAct(build.build, 'act5'), undefined);
  assert.equal(loadoutForAct(build.build, undefined), undefined);
});

test('a zone shows its own regex first, then the build-wide campaign regex for the act', () => {
  const build = importBuild(raw, 'pohx-permafrost-witchhunter.json');
  if (!build.ok) throw new Error(build.error);
  const regexes = buildRegexesFor(build.build, 'The Riverbank', 'act1');
  assert.equal(regexes.at(-1)?.label, 'Campaign regex (Mobalytics)');
  assert.equal(buildRegexesFor(null, 'The Riverbank', 'act1').length, 0);
});

test('this build is not a starter, so starter tips stay hidden with it', () => {
  assert.equal(starterOfBuild('builtin:pohx-permafrost-witchhunter'), undefined);
});
