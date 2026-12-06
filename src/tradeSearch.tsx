import {UniqueRolls} from './uniqueRolls';
import React,{useEffect,useState} from 'react';
import {compareItems} from '../shared/itemComparison';
import {itemTradeFilters,itemTradeUrl,tradeHome} from '../shared/tradeQuery';
import {call,read,write} from './native';

type Link={id:string;title:string;url:string};
const key='saved-trade-searches';

export function TradeSearch({raw}:{raw:string}){
 const [league,setLeague]=useState('Standard');
 const [links,setLinks]=useState<Link[]>([]);
 const [selected,setSelected]=useState<string[]>([]);
 const [budget,setBudget]=useState('');
 const [base,setBase]=useState('');
 const [name,setName]=useState('');
 const [bounds,setBounds]=useState<Record<string,{min:string;max:string}>>({});
 const [url,setUrl]=useState('');
 const [title,setTitle]=useState('');
 const [busy,setBusy]=useState(false);
 const [ready,setReady]=useState(false);
 const [status,setStatus]=useState('');
 const heading=raw.split(/\r?\n-{4,}/)[0].split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.includes(':'));
 const stats=compareItems(raw,raw);
 const filters=itemTradeFilters(raw);
 useEffect(()=>{
  const item=itemTradeFilters(raw);
  setSelected([]);setBounds({});setBase(item?.base??'');setName(item?.name??'');
 },[raw]);
 useEffect(()=>{
  let live=true;
  void Promise.all([read('league','Standard'),read<Link[]>(key,[])]).then(([l,data])=>{
   if(live){setLeague(l);setLinks(data);setReady(true)}
  },e=>{if(live)setStatus(String(e))});
  return ()=>{live=false};
 },[]);
 async function run(action:()=>Promise<unknown>){
  setBusy(true);setStatus('');
  try{await action()}catch(error){setStatus(error instanceof Error?error.message:String(error))}
  finally{setBusy(false)}
 }
 async function save(){
  const official=await call<string>('trade_link',{url,open:false});
  if(links.some(link=>link.url===official))throw Error('This link is already saved.');
  const next=[{id:crypto.randomUUID(),title:title.trim(),url:official},...links];
  await write(key,next);setLinks(next);setUrl('');setTitle('');setStatus('Search saved.');
 }
 function open(url:string){void run(()=>call('trade_link',{url,open:true}))}
 async function openPrepared(copy:boolean){
  if(filters?.unique&&!name.trim())throw Error('Enter the English name of the unique item.');
  const parse=(value:string|undefined)=>value?.trim()?Number(value.replace(',','.')):undefined;
  const checked=Object.entries(bounds).map(([id,{min,max}])=>({id,min:parse(min),max:parse(max)}));
  const url=await itemTradeUrl(league,{base,name,rare:filters?.rare,maxPrice:parse(budget),stats:checked});
  if(copy){await navigator.clipboard.writeText(url);setStatus('Search link copied.')}
  else await call('trade_link',{url,open:true});
 }
 function copyFilters(){
  const lines=[...heading,league,budget.trim()?'Up to '+budget.trim()+' Divine':'',
   ...stats.filter(stat=>selected.includes(stat.key)).map(stat=>[stat.after,stat.percent?'%':'',' ',stat.label].join(''))];
  void run(async()=>{await navigator.clipboard.writeText(lines.filter(Boolean).join('\n'));setStatus('Reference stats copied.')});
 }
 return <><section><details><summary>Upgrade search and Trade links</summary>
  <p>League {league} · instant buyout listings. The link opens the official Trade site with the selected filters.</p>
  {filters&&<fieldset disabled={!ready||busy} style={{border:0,padding:0}}>
   <div className="fields">
    <label>Trade base type (English)<input value={base} onChange={event=>setBase(event.target.value)} /></label>
    {filters.unique&&<label>Unique name (English)<input value={name} onChange={event=>setName(event.target.value)} /></label>}
    <label>Up to, Divine<input inputMode="decimal" value={budget} onChange={event=>setBudget(event.target.value)}/></label>
   </div>
   {filters.stats.map(stat=><div className="fields" key={stat.id}>
    <label className="checkrow">
     <input type="checkbox" checked={Boolean(bounds[stat.id])} onChange={event=>{
      const next={...bounds};
      if(event.target.checked)next[stat.id]={min:String(stat.value),max:''};else delete next[stat.id];
      setBounds(next);
     }}/>
     {stat.label} · {stat.value}{stat.unit}
    </label>
    {bounds[stat.id]&&(['min','max'] as const).map(field=><label key={field}>{field==='min'?'Min':'Max'} · {stat.label}
     <input inputMode="decimal" value={bounds[stat.id][field]} onChange={event=>setBounds(current=>({
      ...current,[stat.id]:{...current[stat.id],[field]:event.target.value},
     }))}/></label>)}
   </div>)}
   {filters.stats.length===0&&<p>For this item you can search by base type and budget.</p>}
   <div className="actions">
    <button className="primary" disabled={!base.trim()||(filters.unique&&!name.trim())} onClick={()=>void run(()=>openPrepared(false))}>Open search ↗</button>
    <button disabled={!base.trim()||(filters.unique&&!name.trim())} onClick={()=>void run(()=>openPrepared(true))}>Copy Trade link</button>
   </div>
  </fieldset>}
  {stats.length>0&&<>
   {heading.length>0&&<p>{heading.join(' · ')}</p>}
   <details><summary>Other stats for manual search</summary><fieldset disabled={busy} style={{border:0,padding:0}}>
    {stats.map(stat=><div className="checkrow" key={stat.key}><label>
     <input type="checkbox" checked={selected.includes(stat.key)} onChange={e=>setSelected(e.target.checked?[...selected,stat.key]:selected.filter(id=>id!==stat.key))}/>
     {stat.after}{stat.percent?'%':''} {stat.label}
    </label></div>)}
    <button disabled={!selected.length} onClick={copyFilters}>Copy reference stats</button>
   </fieldset></details>
  </>}
  <button disabled={busy||!ready} onClick={()=>open(tradeHome(league))}>Open Trade without filters ↗</button>
  <form onSubmit={e=>{e.preventDefault();if(title.trim()&&url.trim())void run(save)}}>
   <div className="fields">
    <label>Search name<input value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label>Trade search results link<input type="url" value={url} onChange={e=>setUrl(e.target.value)}/></label>
   </div>
   <button disabled={!ready||busy||!title.trim()||!url.trim()}>Save search</button>
  </form>
  {links.map(link=><p key={link.id}><button disabled={busy} onClick={()=>open(link.url)}>{link.title} ↗</button> <button disabled={busy} onClick={()=>{
   if(confirm('Delete saved search "'+link.title+'"?'))void run(async()=>{
    const next=links.filter(row=>row.id!==link.id);await write(key,next);setLinks(next);
   });
  }}>Delete</button></p>)}
  {status&&<p role="status">{status}</p>}
 </details></section><UniqueRolls key={heading.join("|")} baseline={raw}/></>;
}
