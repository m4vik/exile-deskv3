import test from 'node:test';
import assert from 'node:assert/strict';
import {groupByLocation} from '../shared/campaignBlocks.ts';

// Act 1 as the route has it (zone per step; blank where the step names no location).
const act1 = [
  'Clearfell Encampment', 'Clearfell', 'The Grelwood', 'The Red Vale', 'Clearfell Encampment', 'The Grelwood',
  'The Grim Tangle', 'Cemetery of the Eternals', '', 'Hunting Grounds', 'Freythorn', 'Hunting Grounds',
  'Ogham Farmlands', 'Ogham Village', 'Clearfell Encampment', 'Ogham Village', 'The Manor Ramparts', 'Ogham Manor', '',
].map((zone, i) => ({name: `Step ${i + 1}`, zone}));

test('a location visited several times is one block, its steps in route order', () => {
  const blocks = groupByLocation(act1, 0, act1.length - 1);
  const encampment = blocks.find(block => block.key === 'Clearfell Encampment')!;
  assert.deepEqual(encampment.steps, [0, 4, 14]);
  assert.deepEqual(blocks.find(block => block.key === 'The Grelwood')!.steps, [2, 5]);
  assert.equal(blocks.length, 12);
});

test('blocks follow the order of first visit', () => {
  const blocks = groupByLocation(act1, 0, act1.length - 1).map(block => block.key);
  assert.deepEqual(blocks.slice(0, 4), ['Clearfell Encampment', 'Clearfell', 'The Grelwood', 'The Red Vale']);
});

test('steps without a zone join the location next to them', () => {
  const blocks = groupByLocation(act1, 0, act1.length - 1);
  assert.ok(blocks.find(block => block.key === 'Cemetery of the Eternals')!.steps.includes(8));
  assert.ok(blocks.find(block => block.key === 'Ogham Manor')!.steps.includes(18));
});

test('an act slice groups only its own steps, and a run without zones keeps its first name', () => {
  const blocks = groupByLocation(act1, 9, 12);
  assert.deepEqual(blocks.map(block => block.steps), [[9, 11], [10], [12]]);
  const untitled = groupByLocation([{name: 'Collect a key', zone: ''}, {name: 'Enter Freythorn', zone: 'Freythorn'}], 0, 1);
  assert.deepEqual(untitled.map(block => [block.title, block.steps]), [['Freythorn', [0, 1]]]);
  assert.deepEqual(groupByLocation([{name: 'Only a step', zone: ''}], 0, 0).map(block => block.title), ['Only a step']);
});
