import assert from 'node:assert/strict';
import test from 'node:test';
import {marketDay, marketPairDirection, marketTargetQuote, marketWatchSignal, rankMarketPairs, type Market, type Pair} from '../shared/market.ts';
import {Archive, type Digest} from './store.ts';
import {marketQuoteForQuantity} from '../shared/marketQuotes.ts';

test('Суточный оборот и активные часы считают только нужную валюту, лигу и окно', () => {
  const archive = new Archive(':memory:');
  try {
    const ex = 'CurrencyAddModToRare';
    const dex = 'Metadata/Items/Currency/' + ex;
    const snapshots: {hour:number; rows:Digest['markets']}[] = [
      {hour:3600, rows:[{league:'A',market_pair:['X',ex],volume_traded:{X:1,[ex]:1000}}]},
      {hour:7200, rows:[{league:'A',market_pair:[dex,'X'],volume_traded:{X:2,[dex]:20}}]},
      {hour:10_800, rows:[{league:'B',market_pair:['X',ex],volume_traded:{X:1,[ex]:900}}]},
      {hour:90_000, rows:[
        {league:'A',market_pair:['X',ex],volume_traded:{X:3,[ex]:30}},
        {league:'A',market_pair:[ex,'X'],volume_traded:{X:3,[ex]:30}},
        {league:'A',market_pair:['Y',ex],volume_traded:{Y:1,[ex]:500}},
      ]},
      {hour:93_600, rows:[{league:'A',market_pair:['X',ex],volume_traded:{X:1,[ex]:800}}]},
    ];
    for (const {hour,rows} of snapshots) archive.ingest(hour,{next_change_id:hour+3600,markets:rows},hour+3600);
    const report = archive.marketLiquidity('A','exalted',90_000);
    assert.deepEqual({...report,rows:report.rows.map(row=>({...row}))},{league:'A',latest:90_000,snapshotHours:3,rows:[
      {item:'X',turnover:50,activeHours:2,priorTurnover:20,priorUnits:2,priorHours:1},{item:'Y',turnover:500,activeHours:1},
    ]});
    const pairs = [
      {base:'X',quote:ex,rate:10,baseVolume:3,quoteVolume:30,hour:90_000},
      {base:'Y',quote:ex,rate:500,baseVolume:1,quoteVolume:500,hour:90_000},
    ];
    assert.deepEqual(rankMarketPairs(pairs,'Exalted Orb',8,{rows:report.rows,minHours:2}).map(row=>row.pair.base),['X']);
    assert.deepEqual(rankMarketPairs(pairs,'Exalted Orb').map(row=>row.pair.base),['Y','X']);
    assert.equal(archive.marketLiquidity('A','divine',90_000).rows.length,0);
  } finally {archive.db.close();}
});

test('Сигнал выделяет падение только при достаточной истории и повышенном обороте', () => {
  const ex = 'CurrencyAddModToRare';
  const pair = {base:ex,quote:'X',rate:1/8,baseVolume:200,quoteVolume:25,hour:90_000};
  const rows = [{item:'X',turnover:1400,activeHours:13,priorTurnover:1200,priorUnits:120,priorHours:12}];
  const [candidate] = rankMarketPairs([pair],'Exalted Orb',1,{rows,minHours:0});
  const signal = marketWatchSignal(candidate,24);
  assert.ok(signal);
  assert.ok(Math.abs(signal.changePct + 20) < .001);
  assert.equal(signal.reference,10);
  assert.equal(signal.turnoverMultiple,2);
  assert.equal(marketWatchSignal(candidate,19),null);
  assert.equal(marketWatchSignal({...candidate,turnover:110},24),null);
  assert.equal(marketWatchSignal({...candidate,quotePerItem:9.5},24),null);
});

test('Котировки берутся с лучшего края до нужного объёма, а частичная продажа сохраняет остаток', () => {
  const book = '11 : 1 5\n20 : 2 4';
  assert.deepEqual(marketQuoteForQuantity(book, 6, 'buy'), {filled:6,total:62,price:62/6});
  assert.deepEqual(marketQuoteForQuantity(book, 6, 'sell'), {filled:6,total:65,price:65/6});
  assert.deepEqual(marketQuoteForQuantity(book, 20, 'sell'), {filled:9,total:95,price:95/9});
  assert.equal(marketQuoteForQuantity(book + '\nOCR?', 6, 'buy'), null);
});

test('Окно графика привязано к снимку лиги, отделяет разрывы и взвешивает курс по объёму', () => {
  const point = (hour: number, baseVolume: number, rate: number) => ({
    base: 'X', quote: 'Y', hour, baseVolume, rate, quoteVolume: baseVolume * rate, received: hour + 3600,
  });
  const day = marketDay([point(3600,1,100), point(7200,10,2), point(10800,1,4), point(18000,9,6)], 90_000);
  assert.equal(day.slots.length,24);
  assert.equal(day.slots[0].hour,7200);
  assert.equal(day.slots.at(-1)?.hour,90_000);
  assert.equal(day.slots.at(-1)?.point,undefined);
  assert.deepEqual(day.groups.map(group=>group.map(entry=>entry.hour)),[[7200,10800],[18000]]);
  assert.equal(day.average,3.9);
  assert.equal(day.baseVolume,20);
});

test('Изменение курса учитывает обратную ориентацию той же пары в соседнем часу', () => {
  const archive = new Archive(':memory:');
  try {
    archive.ingest(3600,{next_change_id:7200,markets:[{league:'Test',market_pair:['Y','X'],volume_traded:{Y:10,X:2}}]},7200);
    archive.ingest(7200,{next_change_id:10800,markets:[{league:'Test',market_pair:['X','Y'],volume_traded:{X:3,Y:18}}]},10800);
    assert.equal(archive.market('Test').pairs[0].previousRate,5);
  } finally {archive.db.close();}
});

test('Перенос плана сохраняет назначение предмета и котировки при обратном порядке в архиве', () => {
  const exalted = 'Metadata/Items/Currency/CurrencyAddModToRare';
  const item = 'Metadata/Items/Currency/CurrencyRerollRare';
  const ticker = {base: exalted, quote: item, rate: 0.125, baseVolume: 800, quoteVolume: 100, hour: 7200};
  assert.deepEqual(marketPairDirection([ticker], item, 'CurrencyAddModToRare'), {base: exalted, quote: item, reverse: true});
  assert.deepEqual(marketPairDirection([], item, exalted), {base: item, quote: exalted, reverse: false});
});

test('Цель проверяется по лиге, направлению и только по последнему снимку пары', () => {
  const ticker = {base: 'X', quote: 'Y', rate: 4, baseVolume: 100, quoteVolume: 400, hour: 7200};
  const market: Market = {league: 'A', source: 'GGG', latest: 7200, pairs: [ticker], points: []};
  const target = {league: 'A', base: 'X', quote: 'Y', buy: 3, sell: 4};
  assert.deepEqual(marketTargetQuote(target, market), {rate: 4, reached: 'sell', hour: 7200});
  assert.deepEqual(marketTargetQuote({...target, base: 'Y', quote: 'X', buy: 0.25, sell: 0.33}, market),
    {rate: 0.25, reached: 'buy', hour: 7200});
  assert.equal(marketTargetQuote({...target, league: 'B'}, market), null);
  assert.equal(marketTargetQuote(target, {...market, latest: 10800, pairs: [], points: [{...ticker, received: 7300}]}), null);
  assert.equal(marketTargetQuote(target, {...market, latest: 10800}), null);
});

test('Оборот сравнивается в выбранной валюте и учитывает обе ориентации пары', () => {
  const ex = 'CurrencyAddModToRare';
  const div = 'Metadata/Items/Currency/CurrencyModValues';
  const pairs: Pair[] = [
    {base: 'chaos', quote: ex, rate: 4, previousRate: 3, baseVolume: 300, quoteVolume: 1200, hour: 7200},
    {base: ex, quote: 'essence', rate: 0.1, previousRate: 0.2, baseVolume: 500, quoteVolume: 50, hour: 7200},
    {base: 'rune', quote: ex, rate: 0.01, baseVolume: 10_000, quoteVolume: 100, hour: 7200},
    {base: 'tablet', quote: div, rate: 2, baseVolume: 2000, quoteVolume: 4000, hour: 7200},
  ];
  const ranked = rankMarketPairs(pairs, 'Exalted Orb');
  assert.deepEqual(ranked.map(entry => entry.turnover), [1200, 500, 100]);
  assert.equal(ranked[1].quotePerItem, 10);
  assert.equal(ranked[1].hourlyChangePct, 100);
  assert.equal(ranked[2].hourlyChangePct, null);
  assert.deepEqual(rankMarketPairs(pairs, 'Divine Orb').map(entry => entry.turnover), [4000]);
});

test('Выбранная лига сохраняет последний снимок, когда новая сводка содержит только другие лиги', () => {
  const archive = new Archive(':memory:');
  try {
    const snapshot = (league: string) => ({league, market_pair: ['X', 'Y'], volume_traded: {X: 2, Y: 10}});
    archive.ingest(3600, {next_change_id: 7200, markets: [snapshot('A')]}, 7200);
    archive.ingest(90_000, {next_change_id: 93_600, markets: [snapshot('B')]}, 93_600);
    assert.deepEqual(archive.leagues(), ['B', 'A']);
    const market = archive.market('A', 'X', 'Y');
    assert.equal(market.latest, 3600);
    assert.equal(market.pairs.length, 1);
    assert.equal(market.points.length, 1);
  } finally {
    archive.db.close();
  }
});
