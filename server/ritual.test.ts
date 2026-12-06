import assert from 'node:assert/strict';
import test from 'node:test';
import {bestRitualPlan} from '../shared/ritual.ts';

test('Подбор Ritual находит более ценный набор и исключает позиции без цены',()=>{
 const rewards=[
  {name:'A',tribute:6,quantity:1,price:10},
  {name:'B',tribute:5,quantity:2,price:4.5},
  {name:'C',tribute:5,quantity:1,price:9},
  {name:'Unknown',tribute:0,quantity:1,price:null},
 ];
 assert.deepEqual(bestRitualPlan(rewards,10),{tribute:10,value:18,indices:[1,2]});
 assert.deepEqual(bestRitualPlan(rewards,6),{tribute:6,value:10,indices:[0]});
 assert.deepEqual(bestRitualPlan(rewards,0),{tribute:0,value:0,indices:[]});
});
