import test from 'node:test';
import assert from 'node:assert/strict';
import {actOneRoute} from '../src/actOneRoute.ts';
import {actTwoRoute} from '../src/actTwoRoute.ts';
import {actThreeRoute} from '../src/actThreeRoute.ts';
import {actFourRoute} from '../src/actFourRoute.ts';
import {interludeRoute} from '../src/interludeRoute.ts';
import {guideSources,locateGuide} from '../shared/guideFollow.ts';
import {parseClientLogLine} from '../shared/campaignTracker.ts';

test('every shipped campaign split has English field instructions, including manual splits',()=>{
 const steps=[...actOneRoute,...actTwoRoute,...actThreeRoute,...actFourRoute,...interludeRoute];
 for(const step of steps){
  assert.ok(step.mini?.trim(),step.name);
  assert.doesNotMatch(step.mini!,/[А-Яа-яЁё]/);
 }
 assert.match(actOneRoute.at(-1)!.mini!,/Optional: Kill Candlemass.*→ \+20 Maximum Life/);
});

test('Client.txt joins mid-act without a timer and shows work in the entered area',()=>{
 const sources=guideSources(actOneRoute,'The Riverbank');
 const log='[INFO Client] Generating level 14 area "G1_13_1" with seed 42';
 const current=locateGuide(sources,parseClientLogLine(log)!,0);
 assert.notEqual(current,null);
 assert.match(actOneRoute[current!].mini!,/Una’s Lute/);
 const manor=locateGuide(sources,'Ogham Manor',current!)!;
 assert.match(actOneRoute[manor].mini!,/Count Geonor/);
 assert.equal(locateGuide(sources,'Ogham Manor',manor),manor);
 assert.equal(locateGuide(sources,'Hideout',manor),null);
});

test('return from Freythorn selects the later Hunting Grounds visit',()=>{
 const sources=guideSources(actOneRoute,'The Riverbank');
 const outward=locateGuide(sources,'Hunting Grounds',8)!;
 const detour=locateGuide(sources,'Freythorn',outward)!;
 const back=locateGuide(sources,'Hunting Grounds',detour)!;
 assert.ok(outward<detour && detour<back);
 assert.equal(actOneRoute[back].zone,'Ogham Farmlands');
});
