import assert from 'node:assert/strict';
import test from 'node:test';
import {investmentDay, investmentDays, investmentHistoryHours, investmentHistoryQueue, leagueLaunch, projectInvestment, rankInvestments} from '../shared/investments.ts';
import {Archive} from './store.ts';

test('Бюджет инвестиций ограничивает целые покупки и учитывает объём обеих сторон', () => {
  const buy = {day: 1, price: 8, hours: 6, units: 800, turnover: 6400};
  const sell = {day: 5, price: 10, hours: 6, units: 500, turnover: 5000};
  assert.equal(projectInvestment(buy, sell, 100)?.quantity, 12);
  assert.deepEqual(projectInvestment(buy, sell, 100, 0.01), {
    quantity: 5, spent: 40, proceeds: 50, profit: 10, buyShare: 0.00625, sellShare: 0.01, limitedByVolume: true,
  });
  assert.equal(projectInvestment(buy, sell, 7)?.quantity, 0);
  assert.equal(projectInvestment({...buy, price: 0.1}, sell, 0.3)?.quantity, 3);
  assert.equal(projectInvestment(buy, sell, 0), null);
});

test('Investments compares volume-weighted Divine prices across both pair directions', () => {
  const store = new Archive(':memory:');
  try {
    const launch = 3600;
    for (const [hour, rate, units, reverse] of [
      [3600, 1, 10, false], [7200, 2, 20, true], [10800, 3, 10, false],
      [180000, 4, 5, true], [183600, 4, 10, false], [187200, 4, 15, true],
    ] as const) {
      const divine = reverse ? 'Metadata/Items/Currency/CurrencyModValues' : 'CurrencyModValues';
      store.ingest(hour, {next_change_id: hour + 3600, markets: [{
        league: 'Test',
        market_pair: reverse ? [divine, 'TestOrb'] : ['TestOrb', divine],
        volume_traded: {[divine]: rate * units, TestOrb: units},
      }]}, hour + 3600);
    }
    assert.deepEqual(store.investments('Test', launch).rows, [{
      item: 'TestOrb', start: 2, end: 4, changePct: 100, volume: 30, startSamples: 3, endSamples: 3,
    }]);
    assert.deepEqual(store.investments('Test', 7200).rows, []);
  } finally {store.db.close();}
});

test('Investment timeline uses launch-relative windows and only direct pairs in the selected quote', () => {
  const store = new Archive(':memory:');
  const league = 'Forbidden Rites';
  const launch = leagueLaunch(league)!;
  const exalt = 'Metadata/Items/Currency/CurrencyAddModToRare';
  const divine = 'Metadata/Items/Currency/CurrencyModValues';
  try {
    for (const [hour, rate, reverse] of [
      [launch - 3600, 1000, false],
      [launch + 3600, 2, false], [launch + 7200, 3, true], [launch + 10800, 4, false],
      [launch + 4 * investmentDay, 5, true], [launch + 4 * investmentDay + 3600, 6, false],
      [launch + 4 * investmentDay + 7200, 7, true],
    ] as const) {
      store.ingest(hour, {next_change_id: hour + 3600, markets: [
        {league, market_pair: reverse ? [exalt, 'TestOrb'] : ['TestOrb', exalt], volume_traded: {[exalt]: rate * 30, TestOrb: 30}},
        {league, market_pair: ['TestOrb', divine], volume_traded: {[divine]: 2, TestOrb: 30}},
      ]}, hour + 3600);
    }
    const result = store.investmentTimeline(league,'exalted');
    assert.equal(result.anchor, 'launch');
    assert.equal(result.start, launch);
    assert.deepEqual(result.days.map(({day,hours})=>[day,hours]), [[1,3],[5,3]]);
    assert.deepEqual(result.rows[0].points.map(point=>point.price), [3,6]);
    assert.equal(rankInvestments(result.rows,1,5,'exalted')[0].gain, 1);
    assert.equal(rankInvestments(result.rows,1,7,'exalted').length, 0);
    assert.equal(rankInvestments(store.investmentTimeline(league,'divine').rows,1,5,'divine')[0].gain, 0);
  } finally {store.db.close();}
});

test('История стартов: сначала 3 часа на каждый день новой лиги, затем старой, и без пропусков', () => {
  const newer = Date.parse('2026-09-04T20:00:00Z') / 1000;
  const older = Date.parse('2026-05-29T20:00:00Z') / 1000;
  const queue = investmentHistoryQueue([older, newer]);
  const expected = new Set([...investmentHistoryHours(older), ...investmentHistoryHours(newer)]);
  assert.equal(queue.length, expected.size);
  assert.ok(queue.every(hour => expected.has(hour)));
  const firstPass = investmentDays.length * 3;
  const daysOf = (start: number, hours: number[]) =>
    new Set(hours.filter(h => h >= start && h < start + 46 * investmentDay).map(h => Math.floor((h - start) / investmentDay) + 1));
  // After one pass of the newest league every tracked day already has three samples.
  assert.deepEqual([...daysOf(newer, queue.slice(0, firstPass))], [...investmentDays]);
  assert.deepEqual([...daysOf(older, queue.slice(firstPass, firstPass * 2))], [...investmentDays]);
});
