import React,{useEffect,useState} from 'react';
import {read,write} from './native';
import defaults from './vendor-presets.json';

export function HudPresets({onLock,editing=true}:{onLock:()=>void;editing?:boolean}){
 const [presets,setPresets]=useState<Record<string,string>>(defaults);
 const [selected,setSelected]=useState(Object.keys(defaults)[0]??'');
 const [status,setStatus]=useState('');
 useEffect(()=>{
  let live=true;
  void Promise.all([read<Record<string,string>>('presets',{}),read('hud-preset','')]).then(([saved,last])=>{
   if(!live)return;
   const choices={...defaults,...saved};
   setPresets(choices);if(Object.hasOwn(choices,last))setSelected(last);
  },e=>{if(live)setStatus(String(e))});
  return ()=>{live=false};
 },[]);
 async function copy(){
  try{
   await navigator.clipboard.writeText(presets[selected]);
   setStatus('Скопировано. Вставь строку в поиск игры.');
   await write('hud-preset',selected);
  }catch(e){setStatus(String(e))}
 }
 return <div className="hud-presets">
  <label>Поиск в игре<select value={selected} onChange={e=>{setSelected(e.target.value);setStatus('')}}>
   {Object.keys(presets).map(name=><option key={name}>{name}</option>)}
  </select></label>
  <div className="hud-preset-actions">
   <button disabled={!presets[selected]} onClick={()=>void copy()}>Копировать</button>
   {editing && <button onClick={onLock}>Закрепить</button>}
  </div>
  {status&&<small role="status">{status}</small>}
 </div>;
}
