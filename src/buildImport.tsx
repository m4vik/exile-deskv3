import {openPob} from './pob';
import React,{useState} from 'react';
export function BuildImport({onImport}:{onImport:(title:string,gems:string[])=>void}){
 const [text,setText]=useState(''),[error,setError]=useState('');
 async function load(){
 try{
  const {doc,title}=await openPob(text);
  const skills=doc.querySelector('Skills'),active=skills?.getAttribute('activeSkillSet');
  const set=Array.from(skills?.querySelectorAll('SkillSet')??[]).find(s=>s.getAttribute('id')===active)??skills;
  const gems=Array.from(new Set(Array.from(set?.querySelectorAll('Skill:not([enabled="false"]) Gem')??[]).map(n=>n.getAttribute('nameSpec')).filter((v):v is string=>!!v)));
  if(!gems.length)throw Error('В наборе нет именованных камней');
  onImport(title,gems);setError('Камни добавлены в маршрут. Сохрани изменения.');
 }catch(e){setError(String(e))}
 }
 return <div><label>Билд из Path of Building 2<textarea value={text} onChange={e=>setText(e.target.value)} placeholder="Вставь код экспорта или XML"/></label><button disabled={!text.trim()} onClick={()=>void load()}>Применить билд</button><p>{error}</p></div>
}
