import assert from 'node:assert/strict';
import test from 'node:test';
import {craftOutcomes,readAffixes,rollCraft,type CraftItem} from '../shared/craftSimulation.ts';
import {readCraftPool} from '../shared/craftPool.ts';

test('Версионированный пул применяет требования к уровню без подмены весов',()=>{
 const data={format:'exile-desk-craft-pool-v1',base:'Ring',patch:'test',source:'fixture',entries:[
  {side:'suffix',group:'cold',name:'Cold',weight:15,minLevel:12},
  {side:'suffix',group:'fire',name:'Fire',weight:85,minLevel:20},
 ]};
 const pool=readCraftPool(JSON.stringify(data));
 const item:CraftItem={name:pool.base,rarity:'rare',limit:3,level:19,mods:[]};
 assert.equal(pool.patch,'test');
 assert.deepEqual(craftOutcomes(item,'exalt',pool.entries).map(o=>o.weight),[15]);
 assert.deepEqual(craftOutcomes({...item,level:20},'exalt',pool.entries).map(o=>o.weight),[15,85]);
 assert.throws(()=>readCraftPool(JSON.stringify({...data,entries:[{...data.entries[0],weight:0}]})));
});

test('Добавление учитывает редкость, занятые группы, свободные слоты и веса',()=>{
 const item:CraftItem={name:'Ring',rarity:'rare',limit:1,mods:readAffixes('prefix | life | Life',false)};
 const pool=readAffixes('prefix | mana | Mana | 100\nsuffix | life | Duplicate | 100\nsuffix | cold | Cold | 30\nsuffix | fire | Fire | 70',true);
 const outcomes=craftOutcomes(item,'exalt',pool);
 assert.deepEqual(outcomes.map(o=>o.mod.name),['Cold','Fire']);
 assert.equal(rollCraft(outcomes,0.299)?.mod.name,'Cold');
 assert.equal(rollCraft(outcomes,0.3)?.mod.name,'Fire');
 assert.deepEqual(craftOutcomes(item,'augment',pool),[]);
 assert.deepEqual(craftOutcomes(item,'exalt',pool,'prefix'),[]);
});

test('Annulment исключает защищённые модификаторы и сохраняет исходный предмет',()=>{
 const item:CraftItem={name:'Ring',rarity:'rare',limit:3,mods:readAffixes('prefix | life | Life | lock\nsuffix | cold | Cold',false)};
 const [outcome]=craftOutcomes(item,'annul',[]);
 assert.equal(outcome.mod.name,'Cold');
 assert.deepEqual(outcome.item.mods.map(mod=>mod.name),['Life']);
 assert.equal(item.mods.length,2);
 assert.deepEqual(craftOutcomes(item,'annul',[],'prefix'),[]);
 assert.throws(()=>readAffixes('suffix | fire | Fire | 0',true));
});

test('Regal расширяет лимит магического самоцвета и сохраняет имеющиеся моды',()=>{
 const item:CraftItem={name:'Jewel',rarity:'magic',limit:1,rareLimit:2,mods:readAffixes('prefix | life | Life',false)};
 const pool=readAffixes('prefix | speed | Speed | 1',true);
 const [outcome]=craftOutcomes(item,'regal',pool);
 assert.equal(outcome.item.rarity,'rare');
 assert.equal(outcome.item.limit,2);
 assert.deepEqual(outcome.item.mods.map(mod=>mod.name),['Life','Speed']);
 assert.deepEqual(craftOutcomes(outcome.item,'regal',pool),[]);
});

test('Chaos нормализует добавление отдельно для каждого удаляемого мода',()=>{
 const item:CraftItem={name:'Ring',rarity:'rare',limit:1,mods:readAffixes('prefix | life | Life\nsuffix | cold | Cold',false)};
 const pool=readAffixes('prefix | life | Life | 1\nprefix | mana | Mana | 3\nsuffix | fire | Fire | 5',true);
 const outcomes=craftOutcomes(item,'chaos',pool);
 assert.deepEqual(outcomes.map(o=>[o.removed?.name,o.mod.name,o.weight]),[['Life','Life',0.125],['Life','Mana',0.375],['Cold','Fire',0.5]]);
 assert.deepEqual(craftOutcomes(item,'chaos',pool.slice(0,2)),[]);
 assert.equal(craftOutcomes(item,'chaos',pool,'suffix')[0].weight,1);
});
