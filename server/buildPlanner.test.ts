import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {iceNovaBuildFilename} from '../shared/iceNovaLeveling.ts';
import {monkBuildFilename} from '../shared/monkLeveling.ts';
import {levelSpan, levelStages, passivesAtLevel, toProgressiveBuild, type PlannerBuild} from '../shared/buildPlannerFile.ts';

type Node = {id:string;level_interval:[number,number];additional_text:string};
const plan=(file:string):PlannerBuild=>JSON.parse(readFileSync(new URL('../public/'+file,import.meta.url),'utf8'));

test('ice nova plan keeps passives in investment order',()=>{
  const nodes=plan(iceNovaBuildFilename).passives as Node[];
  const common=nodes.filter(n=>!n.id.startsWith('Ascendancy'));
  assert.equal(common.length,80);
  common.forEach((node,i)=>{
    assert.equal(Number(node.additional_text.match(/№(\d+)/)?.[1]),i+1);
    assert.ok(node.level_interval[0]>=(common[i-1]?.level_interval[0]??1));
    assert.equal(node.level_interval[1],100);
  });
  assert.equal(nodes.filter(n=>n.id.startsWith('Ascendancy')).length,8);
});

for(const file of [iceNovaBuildFilename,monkBuildFilename]){
  test(`${file}: exported ranges never overlap, so the game moves to the next stage on level up`,()=>{
    const source=plan(file);
    const out=toProgressiveBuild(source);
    const groups:[string,{id?:string;inventory_id?:string;level_interval?:[number,number]|number}[]][]=[
      ['passives',out.passives as Node[]],
      ['skills',out.skills??[]],
      ['inventory_slots',out.inventory_slots??[]],
    ];
    for(const [name,entries] of groups){
      const seen=new Map<string,[number,number][]>();
      for(const entry of entries){
        assert.ok(Array.isArray(entry.level_interval),`${name}: every entry has an explicit range`);
        const key=entry.id??entry.inventory_id!;
        const span=levelSpan(entry);
        for(const other of seen.get(key)??[])assert.ok(span[1]<other[0]||span[0]>other[1],`${name}: ${key} ${span} overlaps ${other}`);
        seen.set(key,[...(seen.get(key)??[]),span]);
      }
    }
    for(let level=1;level<=100;level++){
      const expected=source.passives.filter(p=>typeof p==='string'||levelSpan(p)[0]<=level&&level<=levelSpan(p)[1]).map(p=>typeof p==='string'?p:p.id);
      assert.deepEqual(passivesAtLevel(out,level).map(p=>p.id),expected,`level ${level}`);
    }
  });
}

test('ice nova: level 14 shows nodes 1–22 and level 15 adds the next ones',()=>{
  const out=toProgressiveBuild(plan(iceNovaBuildFilename));
  const common=(level:number)=>passivesAtLevel(out,level).filter(n=>!n.id.startsWith('Ascendancy')).length;
  for(const [level,count] of [[1,8],[5,11],[8,16],[14,22],[15,26],[60,80]])assert.equal(common(level),count);
});

test('level stages are contiguous and cover 1–100',()=>{
  const stages=levelStages([{level_interval:[1,100]},{level_interval:[14,43]},{level_interval:[6,19]}]);
  assert.deepEqual(stages,[[1,5],[6,13],[14,19],[20,43],[44,100]]);
});

test('monk variant files are the guide exports and parse as builds',async()=>{
  const {monkVariants}=await import('../shared/monkLeveling.ts');
  const files=monkVariants.map(variant=>variant.file);
  assert.equal(new Set(files).size,files.length);
  for(const variant of monkVariants){
    const build=plan(variant.file);
    assert.equal(build.author,'GuyThatDies');
    assert.ok(Array.isArray(build.passives)&&build.passives.length>0,variant.file);
  }
  assert.equal(plan(monkVariants[0].file).passives.length,17);
});

test('zip bundle: CRC and central directory match the stored files',async()=>{
  const {crc32,zipStore}=await import('../shared/zipStore.ts');
  assert.equal(crc32(new TextEncoder().encode('123456789')),0xCBF43926);
  const zip=zipStore([{name:'a.build',text:'{"x":1}'},{name:'b.build',text:'{"y":2}'}]);
  const view=new DataView(zip.buffer,zip.byteOffset,zip.byteLength);
  const eocd=zip.length-22;
  assert.equal(view.getUint32(eocd,true),0x06054b50);
  assert.equal(view.getUint16(eocd+10,true),2);
  assert.equal(view.getUint32(0,true),0x04034b50);
});
