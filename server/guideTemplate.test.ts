import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {importBuild} from '../shared/guide/importers.ts';
import {buildZoneNotes} from '../shared/guide/resolve.ts';
import {parseHintText} from '../shared/guide/tokens.ts';

const template = readFileSync(new URL('../docs/templates/build-template.json', import.meta.url), 'utf8');

test('the build template imports as a build with its zone, act and regex notes', () => {
  const result = importBuild(template, 'build-template.json');
  assert.ok(result.ok, result.ok ? '' : result.error);
  const build = result.build;
  assert.equal(build.name, 'My Build Name');
  assert.equal(build.origin, 'imported');
  assert.equal(build.id, 'import:my-build-name');
  assert.deepEqual(result.warnings, []);
  assert.equal(build.acts?.act1?.notes?.length, 1);
  assert.equal(build.vendorRegex?.length, 0);
});

test('a zone key in the template matches its zone the way the bars look it up', () => {
  const build = (importBuild(template)).ok ? (importBuild(template) as {build: ReturnType<typeof JSON.parse>}).build : null;
  const notes = buildZoneNotes(build, 'Clearfell Encampment');
  assert.deepEqual(notes.gems, ['Uncut Skill Gem (Lv 3) → Ice Nova']);
  assert.equal(notes.regex.length, 1);
});

test('the entity markup in a note is read as an entity, not as text', () => {
  const segments = parseHintText('Take [[item:lesser-jewel|Lesser Jewel]] here');
  assert.deepEqual(segments.find(s => s.type === 'entity'), {type: 'entity', id: 'item:lesser-jewel', kind: 'item', slug: 'lesser-jewel', text: 'Lesser Jewel'});
});

test('a build without a name is refused with a message, not half-imported', () => {
  const result = importBuild(JSON.stringify({format: 'exile-desk-build/1', name: ''}));
  assert.equal(result.ok, false);
});
