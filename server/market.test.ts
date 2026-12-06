import test from 'node:test';
import assert from 'node:assert/strict';
import {Archive} from './store.ts';
import {affordableFlipQuantity,chaosQuote,comparableFlipAmount,divineQuote,flip,flipConversion,rankHourlyMovers,rankMarketPairs,settlementQuote,type Pair} from '../shared/market.ts';

test('Сценарии сравниваются в общей валюте, только если известен курс',()=>{
 assert.equal(comparableFlipAmount(2,'Divine Orb','Exalted Orb',150),300);
 assert.equal(comparableFlipAmount(-300,'Exalted Orb','Divine Orb',150),-2);
 assert.equal(comparableFlipAmount(20,'Exalted Orb','Exalted Orb',undefined),20);
 assert.equal(comparableFlipAmount(20,'Exalted Orb','Divine Orb',undefined),null);
 assert.equal(comparableFlipAmount(20,'Chaos Orb','Exalted Orb',150),null);
});

test('Прибыль проданной части учитывает её себестоимость и отличается от денежного баланса',()=>{
 const result=flip(8,10,100,20,5,35)!;
 assert.ok(Math.abs((result.profitOnFilled ?? 0)-63)<1e-10);
 assert.equal(result.cashAfterSale,-470);
 assert.equal(flip(8,10,100,20,5,null)?.profitOnFilled,null);
 assert.equal(flip(8,10,100,20,5,0)?.profitOnFilled,0);
});
test('Архив сохраняет направление, лигу и пропущенные часы',()=>{
 const a=new Archive(':memory:');const fixture={next_change_id:7200,markets:[{league:'A',market_pair:['X','Y'],volume_traded:{X:2,Y:10}},{league:'B',market_pair:['X','Y'],volume_traded:{X:4,Y:12}}]};
 a.ingest(3600,fixture,7777);a.ingest(3600,fixture,8888);
 a.ingest(10800,{...fixture,next_change_id:14400},15000);
 assert.equal(a.market('A','X','Y').points.length,2);
 assert.deepEqual(a.market('A','Y','X').points.map(p=>[p.hour,p.rate,p.baseVolume]),[[3600,.2,10],[10800,.2,10]]);
 assert.equal(a.market('B','X','Y').points[0].rate,3);
 assert.equal(a.ingest(14400,{next_change_id:14400,markets:[]},15000),false);a.db.close();
});
test('Флип — расходы, стресс, нулевой и неизвестный спрос',()=>{
 const r=flip(8,10,100,20,10,35)!;
 assert.equal(r.net,180);assert.equal(r.breakEven,8.2);assert.equal(r.stress,80);assert.equal(r.remaining,65);
 assert.equal(flip(8,10,100,0,100,0)?.remaining,100);assert.equal(flip(8,10,100,0,100,null)?.remaining,null);assert.equal(flip(8,10,0,20,10,35),null);
});

test('Ограниченный спрос сохраняет остаток и показывает фактический отток в валюте продажи',()=>{
 const partial=flip(200,4,10,500,25,4,0.01)!;
 assert.equal(partial.capital,2500);
 assert.equal(partial.roi,0.6);
 assert.equal(partial.net,15);
 assert.equal(partial.filled,4);
 assert.equal(partial.remaining,6);
 assert.equal(partial.cashAfterSale,-9);
 assert.equal(flip(8,10,100,20,10,0)?.cashAfterSale,-820);
 assert.equal(flip(8,10,100,20,10,null)?.cashAfterSale,null);
 assert.equal(flip(8,10,100,20,10,1000)?.cashAfterSale,180);
 assert.equal(flip(8,10,1.5,20,10,null),null);
 assert.equal(flip(8,10,2,20,10,1.5),null);
});

test('Лимит закупки учитывает фиксированные расходы, целые лоты и точные десятичные границы',()=>{
 assert.equal(affordableFlipQuantity(8,20,101),10);
 assert.equal(affordableFlipQuantity(8,20,20),0);
 assert.equal(affordableFlipQuantity(2,0,1.99),0);
 assert.equal(affordableFlipQuantity(0.1,0,0.3),3);
 assert.equal(affordableFlipQuantity(0.1,0.2,0.3),1);
 assert.equal(affordableFlipQuantity(Number.MAX_VALUE,0,Number.MAX_VALUE),1);
 assert.equal(affordableFlipQuantity(0,0,100),null);
});
test('Четыре режима флипа считают закупку, расходы и стресс в валюте продажи',()=>{
 const divine='Divine Orb',exalted='Exalted Orb';
 assert.equal(flipConversion(exalted,exalted,NaN),1);
 assert.equal(flipConversion(divine,divine,NaN),1);
 assert.equal(flipConversion(exalted,divine,100),0.01);
 assert.equal(flipConversion(divine,exalted,100),100);
 assert.equal(flipConversion(exalted,divine,0),null);
 assert.equal(flip(200,4,10,500,25,4,0.01)?.net,15);
 assert.equal(flip(200,4,10,500,25,4,0.01)?.breakEven,2.5);
 assert.equal(flip(200,4,10,500,25,4,0.01)?.stress,5);
 assert.equal(flip(2,400,10,5,25,4,100)?.net,1500);
 assert.equal(flip(2,400,10,5,25,4,0),null);
});
test('Курс Divine/Exalted берётся из последнего доступного часа в обеих ориентациях',()=>{
 const shared={baseVolume:1,quoteVolume:1};
 const divine='Metadata/Items/Currency/CurrencyModValues';
 const exalted='CurrencyAddModToRare';
 const pairs:Pair[]=[
  {...shared,base:divine,quote:exalted,rate:250,hour:3600},
  {...shared,base:exalted,quote:divine,rate:0.0025,hour:7200},
  {...shared,base:exalted,quote:'Chaos',rate:999,hour:10800},
 ];
 assert.deepEqual(divineQuote(pairs),{rate:400,hour:7200});
 assert.equal(divineQuote([]),null);
});
test('Конвертер принимает десятичную запятую и учитывает обратный курс',async()=>{
 const {convertAmount}=await import('../shared/market.ts');
 assert.equal(convertAmount('2,5',8),20);
 assert.equal(convertAmount('20',1/8),2.5);
 for(const input of ['','-3','1,2.3','abc'])assert.equal(convertAmount(input,8),null);
 assert.equal(convertAmount('1',0),null);
});
test('Карта изменений сравнивает только соседние часы одной лиги',()=>{
 const archive=new Archive(':memory:');
 for(const [hour,b] of [[3600,2],[7200,3],[14400,7]]){
  archive.ingest(hour,{next_change_id:hour+3600,markets:[{league:'A',market_pair:['X','Y'],volume_traded:{X:1,Y:b}}]},hour+3600);
  const pair=archive.market('A').pairs[0];assert.equal(pair.previousRate,hour===7200?2:null);
 }
 archive.db.close();
});

test('часовая ячейка сохраняет объём единичного обмена и нормализует обратный час', () => {
  for (const [before,after,change] of [[1,280,27900],[2,3,50]]) {
    const archive = new Archive(':memory:');
    try {
      const row = (market_pair:string[],amount:number) => ({league:'Test',market_pair,volume_traded:{gem:1,ex:amount}});
      archive.ingest(3600,{next_change_id:7200,markets:[row(['ex','gem'],before)]},7201);
      archive.ingest(7200,{next_change_id:10800,markets:[row(['gem','ex'],after)]},10801);
      const [pair]=archive.market('Test').pairs;
      assert.equal(pair.previousBaseVolume,1);
      assert.equal(pair.previousQuoteVolume,before);
      assert.equal(100*(pair.rate/pair.previousRate!-1),change);
    } finally {archive.db.close();}
  }
});

test('тепловая карта не показывает единичные обмены и считает цену в Exalted', () => {
  const ex = 'Metadata/Items/Currency/CurrencyAddModToRare';
  const div = 'Metadata/Items/Currency/CurrencyModValues';
  const pair = (base:string,quote:string,a:number,b:number,pa:number,pb:number):Pair =>
    ({base,quote,hour:7200,baseVolume:a,quoteVolume:b,rate:b/a,previousBaseVolume:pa,previousQuoteVolume:pb,previousRate:pb/pa});
  const movers = rankHourlyMovers([
    pair('Gem',ex,1,280,1,1),            // единичная сделка: +27 900%, не показываем
    pair('Rune','Socket',50,50,50,10),   // нет Exalted/Divine
    pair(ex,'Orb',300,10,300,20),        // обратная пара: было 20 шт. за 300 ex, стало 10 → цена Orb 15 → 30 ex
    pair('Essence',ex,20,60,20,40),      // 2 → 3 ex: +50%
  ], 400);
  assert.deepEqual(movers.map(m => [m.pair.base, Math.round(m.change)]), [['Orb',100],['Essence',50]]);
});

test('Chaos Orb — третья валюта расчёта: пересчёт, курс и движение цен', () => {
  const ex = 'Metadata/Items/Currency/CurrencyAddModToRare';
  const div = 'Metadata/Items/Currency/CurrencyModValues';
  const chaos = 'Metadata/Items/Currency/CurrencyRerollRare';
  const pair = (base:string,quote:string,a:number,b:number,pa:number,pb:number,hour=7200):Pair =>
    ({base,quote,hour,baseVolume:a,quoteVolume:b,rate:b/a,previousBaseVolume:pa,previousQuoteVolume:pb,previousRate:pb/pa});

  // Exalted per Divine = 120, Exalted per Chaos = 4
  assert.equal(comparableFlipAmount(10,'Chaos Orb','Exalted Orb',{divine:120,chaos:4}),40);
  assert.equal(comparableFlipAmount(60,'Chaos Orb','Divine Orb',{divine:120,chaos:4}),2);
  assert.equal(comparableFlipAmount(1,'Divine Orb','Chaos Orb',{divine:120,chaos:4}),30);
  assert.equal(comparableFlipAmount(1,'Divine Orb','Chaos Orb',120),null);

  // the cross rate is "cheaper per 1 pricier": Chaos per Divine, Exalted per Chaos
  assert.equal(flipConversion('Divine Orb','Chaos Orb',30),30);
  assert.equal(flipConversion('Chaos Orb','Divine Orb',30),1/30);
  assert.equal(flipConversion('Chaos Orb','Exalted Orb',4),4);
  assert.equal(flipConversion('Exalted Orb','Chaos Orb',4),0.25);

  // direct Chaos/Exalted trade, then fallback through Divine
  assert.equal(chaosQuote([pair(ex,chaos,400,100,400,100)])?.rate,4);
  assert.equal(chaosQuote([pair(div,ex,1,120,1,120),pair(div,chaos,1,30,1,30)])?.rate,4);
  assert.equal(chaosQuote([pair(div,ex,1,120,1,120)]),null);

  // movers priced in Chaos count turnover through the Chaos rate
  const movers = rankHourlyMovers([pair('Essence',chaos,20,40,20,20)], 120, 12, 4);
  assert.deepEqual(movers.map(m => [m.pair.base, Math.round(m.change), m.turnover]), [['Essence',100,160]]);

  // the market monitor can rank by Chaos
  const ranked = rankMarketPairs([pair('Essence',chaos,20,40,20,20),pair('Rune',ex,20,40,20,20)], 'Chaos Orb');
  assert.ok(ranked.length >= 1 && ranked.every(c => [c.pair.base, c.pair.quote].includes(chaos)));
});

test('Курс Chaos за Divine считается через Exalted, если прямой пары нет', () => {
  const ex = 'Metadata/Items/Currency/CurrencyAddModToRare';
  const div = 'Metadata/Items/Currency/CurrencyModValues';
  const chaos = 'Metadata/Items/Currency/CurrencyRerollRare';
  const pair = (base:string,quote:string,a:number,b:number):Pair =>
    ({base,quote,hour:7200,baseVolume:a,quoteVolume:b,rate:b/a,previousBaseVolume:a,previousQuoteVolume:b,previousRate:b/a});
  assert.equal(settlementQuote([pair(div,ex,1,120),pair(chaos,ex,1,4)],'Divine Orb','Chaos Orb')?.rate,30);
  assert.equal(settlementQuote([pair(div,chaos,1,28),pair(div,ex,1,120),pair(chaos,ex,1,4)],'Divine Orb','Chaos Orb')?.rate,28);
  assert.equal(settlementQuote([pair(chaos,ex,1,4)],'Chaos Orb','Exalted Orb')?.rate,4);
});
