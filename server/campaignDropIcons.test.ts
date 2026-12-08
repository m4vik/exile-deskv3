import test from 'node:test';
import assert from 'node:assert/strict';
import {dropIconOf, kindLabels, campaignRewards} from '../shared/campaignGuide.ts';

test('a normal ring drop: the ring picture in the normal frame', () => {
  assert.deepEqual(dropIconOf('Normal ring'), {type: 'base', name: 'Iron Ring', rarity: 'normal'});
});

test('a magic amulet with gold: the amulet in the magic frame', () => {
  assert.deepEqual(dropIconOf('Magic amulet and gold'), {type: 'base', name: 'Azure Amulet', rarity: 'magic'});
});

test('a rare belt: the belt in the rare frame', () => {
  assert.deepEqual(dropIconOf('Rare belt'), {type: 'base', name: 'Rawhide Belt', rarity: 'rare'});
});

test('currency is named by the orb, with the apostrophe the catalog uses', () => {
  assert.deepEqual(dropIconOf("Artificer's Orb"), {type: 'currency', name: "Artificer's Orb", rarity: null});
  assert.deepEqual(dropIconOf('Lesser Jeweller’s Orb and gold'), {type: 'currency', name: "Lesser Jeweller's Orb", rarity: null});
  assert.deepEqual(dropIconOf('3 Regal Orb + 3 Exalted Orb'), {type: 'currency', name: 'Regal Orb', rarity: null});
});

test('a chest with no item named is a plain chest, framed by its rarity', () => {
  assert.deepEqual(dropIconOf('Gold and a rare chest'), {type: 'chest', rarity: 'rare'});
  assert.deepEqual(dropIconOf('Normal strongbox'), {type: 'chest', rarity: 'normal'});
  assert.deepEqual(dropIconOf('Blank Rune'), {type: 'chest', rarity: null});
});

test('every reward kind has a short name', () => {
  for (const reward of campaignRewards) assert.ok(kindLabels[reward.kind], reward.kind);
});
