import test from 'node:test';
import assert from 'node:assert/strict';
import {dropPlans,nextDrops,pickKey} from '../shared/dropPriority.ts';
import {campaignStarters} from '../shared/campaignStarters.ts';
test('random support drop: tier gates and two distinct destinations for Overabundance',()=>{
 const rows=dropPlans['ice-nova-stormweaver'].plans.act2.Support;
 assert.equal(nextDrops(rows,1,[])[0][2],'Orb of Storms');
 const next=nextDrops(rows,1,[pickKey(rows[0])]);
 assert.equal(next[0][2],'Frost Bomb');assert.ok(next.every(p=>p[0]<=1));
 assert.equal(nextDrops(rows,2,[pickKey(rows[0])])[0][1],'Spell Echo');
});
test('every drop plan belongs to a starter and covers each campaign act',()=>{
 for(const [id,plan] of Object.entries(dropPlans)){
  assert.ok(campaignStarters.some(s=>s.id===id),id);
  for(const act of ['act1','act2','act3','act4','interlude']){
   assert.ok(plan.plans[act]&&plan.targets[act]&&plan.swaps[act],`${id} ${act}`);
  }
 }
});
