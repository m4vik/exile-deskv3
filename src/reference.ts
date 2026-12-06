import type {Run,Step} from './native';

export function sameRoute(a:Step[],b:Step[]){
 return a.length===b.length && a.every((s,i)=>s.name===b[i].name && s.zone===b[i].zone);
}
export function segments(times:number[], target?:number[]){
 return times.map((end,i)=>{
  const duration=end-(times[i-1]??0);
  const benchmark=target?.[i];
  return {end,duration,delta:benchmark===undefined?null:duration-(benchmark-(target?.[i-1]??0))};
 });
}
export function importReference(text:string):Run {
 const r=JSON.parse(text);
 if(r?.format!=='exile-desk-splits-v1'||typeof r.build!=='string'||!r.build.trim()||
    !Array.isArray(r.steps)||!r.steps.length||r.steps.some((s:Step)=>!s||typeof s.name!=='string'||!s.name.trim()||typeof s.zone!=='string'||typeof s.hint!=='string')||
    !Array.isArray(r.times)||r.times.length!==r.steps.length||
    r.times.some((v:number,i:number)=>!Number.isSafeInteger(v)||v<0||(i>0&&v<r.times[i-1])))throw Error('Нужен экспорт завершённого забега Exile Desk с накопительными сплитами');
 return {steps:r.steps,build:r.build,times:r.times,elapsed:r.times.at(-1),running:false,finished:true};
}
export function exportReference(run:Run){
 const blob=new Blob([JSON.stringify({format:'exile-desk-splits-v1',build:run.build,steps:run.steps,times:run.times},null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='exile-desk-splits.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
