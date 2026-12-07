import test from 'node:test';
import assert from 'node:assert/strict';
import {rankLongIdeas, rankShortIdeas, weightedPercentile, type ItemSeries} from '../shared/flipIdeas.ts';

const H = 3600;
const latest = 1_000 * H;
const hourly = (item: string, price: (index: number) => number, hours: number, units = 5): ItemSeries => ({
  item, points: Array.from({length: hours}, (_, index) => ({hour: latest - (hours - 1 - index) * H, units, amount: units * price(index)})),
});

test('weighted percentile follows the units traded', () => {
  assert.equal(weightedPercentile([{price: 10, units: 1}, {price: 20, units: 9}], 0.2), 20);
  assert.equal(weightedPercentile([{price: 10, units: 5}, {price: 20, units: 5}], 0.2), 10);
});

test('short ideas: a liquid item swinging 100–125 beats a flat one and a thin one', () => {
  const swing = hourly('Swing', index => (index % 2 ? 125 : 100), 24);
  const flat = hourly('Flat', () => 100, 24);
  const thin = hourly('Thin', index => (index % 2 ? 200 : 100), 4);
  const ideas = rankShortIdeas([flat, thin, swing], latest);
  assert.deepEqual(ideas.map(idea => idea.item), ['Swing']);
  const [idea] = ideas;
  assert.equal(idea.buyAt, 100);
  assert.equal(idea.sellAt, 125);
  assert.equal(idea.marginPct, 25);
  // The last hour traded at 125: time to sell, not buy.
  assert.equal(idea.signal, 'sell');
  assert.equal(idea.activeHours, 24);
});

test('short ideas skip a jump to a new price level and wild noise', () => {
  // Like an omen in the archive: ~4.5 c until mid-day, then ~20 c.
  const jump = hourly('Jump', index => (index < 12 ? 4.5 + (index % 2) * 0.3 : 20 + (index % 2)), 24);
  const wild = hourly('Wild', index => (index % 2 ? 50 : 5), 24);
  assert.deepEqual(rankShortIdeas([jump, wild], latest), []);
});

test('long ideas: steady risers, dips in a rising week, and fallers', () => {
  const days = 7 * 24;
  const riser = hourly('Riser', index => 100 * 1.03 ** Math.floor(index / 24), days);
  const faller = hourly('Faller', index => 100 * 0.96 ** Math.floor(index / 24), days);
  const noise = hourly('Noise', index => (Math.floor(index / 24) % 2 ? 100 : 104), days);
  const dip = hourly('Dip', index => (index >= days - 6 ? 80 : 100 + Math.floor(index / 24) * 3), days);
  const ideas = rankLongIdeas([riser, faller, noise, dip], latest);
  const kinds = Object.fromEntries(ideas.map(idea => [idea.item, idea.kind]));
  assert.equal(kinds.Riser, 'rising');
  assert.equal(kinds.Faller, 'falling');
  assert.equal(kinds.Dip, 'dip');
  assert.equal(kinds.Noise, undefined);
  const rising = ideas.find(idea => idea.item === 'Riser')!;
  assert.ok(rising.changePct > 10 && rising.steadiness > 0.9);
  assert.equal(rising.days, 7);
});
