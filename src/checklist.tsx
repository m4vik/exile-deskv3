import React,{useEffect,useRef,useState} from 'react';
import {read,write} from './native';

type Task={id:string;text:string;done:boolean};
type List={id:string;name:string;tasks:Task[]};
export function Checklist(){
 const [lists,setLists]=useState<List[]>([]),[selected,setSelected]=useState(''),[draft,setDraft]=useState(''),[title,setTitle]=useState(''),[error,setError]=useState('');
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false);
 const saving=useRef(false);
 useEffect(()=>{let mounted=true;read<List[]>('checklists',[]).then(data=>{
   if(mounted){setLists(data);setSelected(data[0]?.id??'');setReady(true)}
 }).catch(e=>mounted&&setError(String(e)));return()=>{mounted=false}},[]);
 const current=lists.find(list=>list.id===selected);
 async function save(next:List[],after?:()=>void){
   if(!ready||saving.current)return;
   saving.current=true;setBusy(true);setError('');
   try{await write('checklists',next);setLists(next);after?.()}catch(e){setError(String(e))}
   finally{saving.current=false;setBusy(false)}
 }
 function update(tasks:Task[],after?:()=>void){
   void save(lists.map(list=>list.id===selected?{...list,tasks}:list),after);
 }
 return <section><h2>Checklists</h2><fieldset disabled={!ready||busy} style={{border:0,padding:0,margin:0}}>
 <form className="actions" onSubmit={e=>{e.preventDefault();if(!title.trim())return;
 const list={id:crypto.randomUUID(),name:title.trim(),tasks:[]};void save([...lists,list],()=>{setSelected(list.id);setTitle('');setDraft('')})}}>
 <input aria-label="New list name" placeholder="List name, e.g. “Act 1 shopping”" value={title} onChange={e=>setTitle(e.target.value)}/><button disabled={!title.trim()}>Create list</button></form>
 {current&&<><select aria-label="Checklist" value={selected} onChange={e=>{setSelected(e.target.value);setDraft('')}}>{lists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select>
 <p>Done {current.tasks.filter(t=>t.done).length} of {current.tasks.length}</p>
 {current.tasks.map(task=><div key={task.id} className="checkrow"><label><input type="checkbox" checked={task.done} onChange={()=>update(current.tasks.map(t=>t.id===task.id?{...t,done:!t.done}:t))}/>{task.text}</label>
 <button aria-label={'Delete item '+task.text} onClick={()=>update(current.tasks.filter(t=>t.id!==task.id))}>×</button></div>)}
 <form className="actions" onSubmit={e=>{e.preventDefault();if(draft.trim())update([...current.tasks,{id:crypto.randomUUID(),text:draft.trim(),done:false}],()=>setDraft(''))}}>
 <input aria-label="New item" placeholder="What to do?" value={draft} onChange={e=>setDraft(e.target.value)}/><button disabled={!draft.trim()}>Add item</button></form>
 <button disabled={!current.tasks.some(t=>t.done)} onClick={()=>update(current.tasks.map(t=>({...t,done:false})))}>Uncheck all</button> <button onClick={()=>{if(confirm('Delete list “'+current.name+'”?')){const next=lists.filter(l=>l.id!==selected);void save(next,()=>{setSelected(next[0]?.id??'');setDraft('')})}}}>Delete list</button></>}
 </fieldset>{error&&<p role="alert">{error}</p>}</section>
}
