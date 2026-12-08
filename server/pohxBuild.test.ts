import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {importBuild} from '../shared/guide/importers.ts';
import {buildZoneNotes} from '../shared/guide/resolve.ts';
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

test('this build is not a starter, so starter tips stay hidden with it', () => {
  assert.equal(starterOfBuild('builtin:pohx-permafrost-witchhunter'), undefined);
});
