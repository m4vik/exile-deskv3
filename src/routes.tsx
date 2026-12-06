import React,{useEffect,useRef,useState} from 'react';
import {read,write,type Step} from './native';

type Route={build:string;steps:Step[]};
type SavedRoute=Route & {id:string;title:string;patch:string};
const format='exile-desk-route-v1';
const key='route-library';

function readRoute(input:unknown):Route{
 const data=input as Partial<Route>|null;
 if(typeof data?.build!=='string'||!data.build.trim()||!Array.isArray(data.steps)||!data.steps.length||
  data.steps.some(step=>typeof step?.name!=='string'||!step.name.trim()||typeof step.zone!=='string'||typeof step.hint!=='string')){
  throw Error('Нужен билд и список этапов с полями name, zone и hint.');
 }
 return {build:data.build,steps:data.steps.map(({name,zone,hint})=>({name,zone,hint}))};
}

export function RouteLibrary({current,onSelect}:{current:Route;onSelect:(route:Route)=>Promise<void>}){
 const [saved,setSaved]=useState<SavedRoute[]>([]);
 const [legacy,setLegacy]=useState<SavedRoute[]>([]);
 const [selected,setSelected]=useState('');
 const [title,setTitle]=useState('');
 const [patch,setPatch]=useState('');
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const pending=useRef(false);
 useEffect(()=>{
  let live=true;
  void Promise.all([read<SavedRoute[]>(key,[]),read<Route[]>('legacy-routes',[])]).then(([own,previous])=>{
   if(!live)return;
   const imported=previous.flatMap((value,index)=>{
    try{return [{...readRoute(value),id:'legacy-'+index,title:value.build+' · архив #'+(index+1),patch:''}]}catch{return []}
   });
   setSaved(own);setLegacy(imported);setSelected(own[0]?.id??imported[0]?.id??'');setReady(true);
  },e=>{if(live)setMessage(String(e))});
  return ()=>{live=false};
 },[]);
 const list=[...saved,...legacy];
 const route=list.find(r=>r.id===selected);

 async function perform(action:()=>Promise<void>){
  if(!ready||pending.current)return;
  pending.current=true;setBusy(true);setMessage('');
  try{await action()}catch(e){setMessage(e instanceof Error?e.message:String(e))}
  finally{pending.current=false;setBusy(false)}
 }
 async function store(value:Route,title:string,patch:string){
  const record={...readRoute(value),title,patch,id:crypto.randomUUID()};
  const next=[record,...saved];
  await write(key,next);setSaved(next);setSelected(record.id);setMessage('Маршрут сохранён в библиотеке.');
 }
 function download(value:SavedRoute){
  const {id:_,...data}=value;
  const blob=URL.createObjectURL(new Blob([JSON.stringify({format,...data},null,2)],{type:'application/json'}));
  const anchor=document.createElement('a');
  anchor.href=blob;anchor.download='exile-desk-route.json';anchor.click();
  setTimeout(()=>URL.revokeObjectURL(blob),30000);
 }

 return <section><details><summary>Библиотека маршрутов</summary>
  <fieldset disabled={!ready||busy} style={{border:0,padding:0,margin:0}}>
   <div className="fields">
    <label>Название копии<input placeholder={current.build} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label>Версия игры<input placeholder="Необязательно" value={patch} onChange={e=>setPatch(e.target.value)}/></label>
   </div>
   <div className="actions">
    <button onClick={()=>void perform(()=>store(current,title.trim()||current.build,patch.trim()))}>Сохранить текущий маршрут как копию</button>
    <label className="file">Импорт маршрута JSON<input type="file" accept=".json" onChange={e=>{
     const file=e.target.files?.[0];e.target.value='';
     if(file)void perform(async()=>{
      const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
      if(data?.format!==format)throw Error('Нужен JSON, экспортированный из библиотеки маршрутов.');
      const r=readRoute(data);
      await store(r,typeof data.title==='string'&&data.title.trim()?data.title.trim():r.build,typeof data.patch==='string'?data.patch.trim():'');
     });
    }}/></label>
   </div>
   {route&&<>
    <label>Сохранённый маршрут<select value={selected} onChange={e=>setSelected(e.target.value)}>{list.map(r=><option key={r.id} value={r.id}>{r.title}{r.patch?' · '+r.patch:''}</option>)}</select></label>
    <p>{route.build} · этапов {route.steps.length}</p>
    <button onClick={()=>void perform(async()=>{await onSelect(route);setMessage('Маршрут загружен для следующей попытки.')})}>Загрузить маршрут</button> <button onClick={()=>download(route)}>Экспорт маршрута JSON</button>
   </>}
  </fieldset>
  {message&&<p role="status">{message}</p>}
 </details></section>;
}
