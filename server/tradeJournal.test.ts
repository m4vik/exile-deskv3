import assert from 'node:assert/strict';
import test from 'node:test';
import {addSale,journalSummary,replaceSale,positionResult,positionTurnover,type TradePosition} from '../shared/tradeJournal.ts';

test('Фактические продажи списывают себестоимость только проданной части позиции',()=>{
 const position:TradePosition={id:'test',at:1,league:'Standard',base:'Chaos',quote:'Divine',quantity:10,buy:2,sell:4,cost:5,gold:100,sales:[]};
 const first=addSale(position,{quantity:4,price:3,cost:1,at:2});
 assert.deepEqual(positionResult(first),{remaining:6,invested:15,realized:1,target:15});
 assert.equal(position.sales.length,0);
 assert.throws(()=>addSale(first,{quantity:7,price:3,cost:0,at:3}));
 const final=addSale(first,{quantity:6,price:4,cost:0,at:3});
 assert.deepEqual(positionResult(final),{remaining:0,invested:0,realized:10,target:15});
});

test('Межвалютная позиция фиксирует себестоимость и списывает её пропорционально продажам',()=>{
 const position:TradePosition={
  id:'cross',at:1,league:'Standard',base:'Chaos',quote:'Divine Orb',quantity:10,buy:200,sell:4,cost:500,gold:100,sales:[],
  exchange:{buyCurrency:'Exalted Orb',salePerBuy:0.01,exaltedPerDivine:100,source:'ggg',hour:3600},
 };
 const partial=addSale(position,{quantity:4,price:4,cost:1,at:2});
 assert.deepEqual(positionResult(partial),{remaining:6,invested:15,realized:5,target:15});
 assert.equal(partial.exchange,position.exchange);
});

test('Оборот считается по времени продаж даже при вводе задним числом',()=>{
 const opened=60000;
 const position:TradePosition={id:'timed',at:opened,league:'Standard',base:'Chaos',quote:'Divine',quantity:10,buy:2,sell:4,cost:5,gold:200,sales:[]};
 assert.deepEqual(positionTurnover(position),{firstSaleMs:null,exitMs:null,gold:200,per10kGold:null});
 const partial=addSale(position,{quantity:6,price:4,cost:0,gold:300,at:opened+120000});
 assert.deepEqual(positionTurnover(partial),{firstSaleMs:120000,exitMs:null,gold:500,per10kGold:null});
 const closed=addSale(partial,{quantity:4,price:3,cost:1,gold:0,at:opened+60000});
 assert.deepEqual(positionTurnover(closed),{firstSaleMs:60000,exitMs:120000,gold:500,per10kGold:200});
 assert.throws(()=>addSale(position,{quantity:1,price:3,cost:0,gold:0,at:opened-1}));
 assert.throws(()=>addSale(position,{quantity:1,price:3,cost:0,gold:-1,at:opened}));
});

test('Золото за полный выход учитывается только при явном нуле или известном расходе на всех операциях',()=>{
 const position:TradePosition={id:'gold',at:1,league:'Standard',base:'Chaos',quote:'Divine',quantity:10,buy:2,sell:4,cost:0,gold:0,sales:[]};
 const sale={quantity:10,price:4,cost:0,at:2,gold:100};
 const unknownPurchase=addSale(position,sale);
 assert.equal(positionTurnover(unknownPurchase).per10kGold,null);
 const knownPurchase={...position,goldKnown:true};
 assert.equal(positionTurnover(addSale(knownPurchase,sale)).per10kGold,2000);
 assert.equal(positionTurnover(addSale(knownPurchase,{...sale,gold:undefined})).per10kGold,null);
 assert.equal(positionTurnover(addSale(knownPurchase,{...sale,gold:0})).per10kGold,null);
 assert.equal(positionTurnover(addSale({...position,gold:100,goldKnown:false},sale)).per10kGold,null);
});

test('Исправление продажи пересчитывает закрытую позицию и учитывает остальные продажи',()=>{
 const existing:TradePosition={id:'edit',at:10,league:'Standard',base:'Chaos',quote:'Divine',quantity:10,buy:2,sell:4,cost:0,gold:500,
  sales:[{quantity:4,price:4,cost:0,at:30,gold:0},{quantity:6,price:4,cost:0,at:40,gold:500}]};
 const correction={quantity:3,price:3,cost:1,at:20,gold:200};
 const revised=replaceSale(existing,0,correction);
 assert.deepEqual(revised.sales,[correction,existing.sales[1]]);
 assert.equal(existing.sales[0].quantity,4);
 assert.deepEqual(positionResult(revised),{remaining:1,invested:2,realized:14,target:20});
 assert.deepEqual(positionTurnover(revised),{firstSaleMs:10,exitMs:null,gold:1200,per10kGold:null});
 assert.throws(()=>replaceSale(existing,0,{...correction,quantity:5}));
 assert.throws(()=>replaceSale(existing,2,correction));
 assert.throws(()=>replaceSale(existing,0,{...correction,at:8}));
});

test('Сводка группирует валюты, учитывает частичные продажи и медиану закрытия',()=>{
 const opening=60_000;
 const base:TradePosition={id:'open',at:opening,league:'Test',base:'Chaos Orb',quote:'Divine Orb',quantity:10,
  buy:200,sell:4,cost:500,gold:100,sales:[],exchange:{buyCurrency:'Exalted Orb',salePerBuy:0.01,exaltedPerDivine:100,source:'manual'}};
 const partial=addSale(base,{quantity:4,price:4,cost:1,at:opening+120_000});
 const zero=addSale({...base,id:'zero',quote:'Exalted Orb',quantity:2,buy:3,cost:0,exchange:undefined},
  {quantity:2,price:2,cost:0,at:opening});
 const late=addSale({...base,id:'late',quote:'Exalted Orb',quantity:1,buy:3,cost:0,exchange:undefined},
  {quantity:1,price:4,cost:0,at:opening+240_000});
 assert.deepEqual(journalSummary([partial,zero,late]),{
  open:1,closed:2,median:120_000,measured:2,buckets:[
   {currency:'Divine Orb',realized:5,invested:15},
   {currency:'Exalted Orb',realized:-1,invested:0},
  ],
 });
 assert.equal(journalSummary([]).median,null);
});
