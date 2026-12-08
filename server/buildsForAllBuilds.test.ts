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
