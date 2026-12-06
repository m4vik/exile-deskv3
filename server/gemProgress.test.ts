import test from 'node:test';
import assert from 'node:assert/strict';
import {gemProgress} from '../shared/gemProgress.ts';
import {applyCampaignStarter,campaignStarters} from '../shared/campaignStarters.ts';

test('route rewinds restore links; moving support does not duplicate it',()=>{
 const steps=applyCampaignStarter(['Clearfell Encampment','Clearfell','The Grelwood','The Red Vale','Hunting Grounds','Ogham Manor'].map(zone=>({zone,hint:''})),campaignStarters[1]).steps;
 const early=gemProgress(steps,3),late=gemProgress(steps,5);
 assert.equal(early.now[0].target,'Spark');
 assert.ok(early.links.get('Spark')?.has('Controlled Destruction'));
 assert.ok(!late.links.has('Spark') && !late.links.has('Volcano'));
 assert.ok(late.links.get('Ember Fusillade')?.has('Controlled Destruction'));
 assert.equal(gemProgress(steps.map(s=>({...s,hint:''})),5).links.size,0);
});
