import React,{useEffect,useState} from 'react';
import {read} from './native';
import {parseItemPreview} from '../shared/itemPreview';
type Quote={name:string;variant?:string;primaryValue:number;listingCount:number;corrupted?:boolean};
const categories={UniqueAccessories:'Accessories',UniqueWeapons:'Weapons',UniqueArmours:'Armour',UniqueJewels:'Jewels',UniqueFlasks:'Flasks',UniqueCharms:'Charms',UniqueTablets:'Tablets'};
export function Appraisal({host,token,raw,compact=false}:{host:string;token:string;raw:string;compact?:boolean}){
 const [league,setLeague]=useState(''),[category,setCategory]=useState('UniqueAccessories'),[query,setQuery]=useState('');
 const [quotes,setQuotes]=useState<Quote[]>([]),[unit,setUnit]=useState(''),[received,setReceived]=useState(0),[message,setMessage]=useState('');
 useEffect(()=>{void read('league','Standard').then(setLeague).catch(e=>setMessage(String(e)))},[]);
 useEffect(()=>{
  const parsed=parseItemPreview(raw);
  if(parsed){setQuery(parsed.name);setCategory(parsed.category)}
 },[raw]);
 useEffect(()=>{if(!league)return;const controller=new AbortController();setReceived(0);setQuotes([]);setMessage('Loading prices…');
 fetch(host+'/v1/overview?'+new URLSearchParams({league,type:category}),{signal:controller.signal,headers:token?{Authorization:'Bearer '+token}:{}})
 .then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);const body=await r.json();if(controller.signal.aborted)return;
 if(!Array.isArray(body.data?.lines))throw Error('Unexpected snapshot format');
 setQuotes(body.data.lines);setReceived(body.received);setUnit(String(body.data.core?.primary??'in league currency'));setMessage(body.stale?'Saved snapshot':'')})
 .catch(e=>{if(!controller.signal.aborted)setMessage('Price service unavailable · '+String(e))});return()=>controller.abort()},[league,category,host,token]);
 const lookup=query.trim().toLowerCase();
 const matches=quotes.filter(q=>lookup&&typeof q.name==='string'&&Number.isFinite(q.primaryValue)&&
  (compact?q.name.toLowerCase()===lookup:q.name.toLowerCase().includes(lookup))).slice(0,compact?6:20);
 const search=<div className="fields"><label>English name<input value={query} onChange={e=>setQuery(e.target.value)}/></label><label>Category<select value={category} onChange={e=>setCategory(e.target.value)}>{Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>;
 return <section className={compact?'quick-quote':undefined}><h2>{compact?'Listing-based estimate':'Unique item estimate'}</h2>
  {compact?<details><summary>Change name or category</summary>{search}</details>:search}
  <small>poe.ninja · {league} {received>0&&' · '+new Date(received).toLocaleString('en-US')}</small>
  {message&&<p role="status">{message}</p>}
  {matches.map((q,i)=><p key={i}><strong>{q.name}</strong> {q.variant} {q.corrupted?'· corrupted':''}　{q.primaryValue} {unit}　·　listings: {q.listingCount}</p>)}
  {received>0&&query&&!matches.length&&<p>No matches in this category.{compact?' For a localized name, try the English one.':''}</p>}
 </section>
}
