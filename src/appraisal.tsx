import React,{useEffect,useState} from 'react';
import {read} from './native';
import {parseItemPreview} from '../shared/itemPreview';
type Quote={name:string;variant?:string;primaryValue:number;listingCount:number;corrupted?:boolean};
const categories={UniqueAccessories:'Аксессуары',UniqueWeapons:'Оружие',UniqueArmours:'Броня',UniqueJewels:'Самоцветы',UniqueFlasks:'Флаконы',UniqueCharms:'Обереги',UniqueTablets:'Таблички'};
export function Appraisal({host,token,raw,compact=false}:{host:string;token:string;raw:string;compact?:boolean}){
 const [league,setLeague]=useState(''),[category,setCategory]=useState('UniqueAccessories'),[query,setQuery]=useState('');
 const [quotes,setQuotes]=useState<Quote[]>([]),[unit,setUnit]=useState(''),[received,setReceived]=useState(0),[message,setMessage]=useState('');
 useEffect(()=>{void read('league','Standard').then(setLeague).catch(e=>setMessage(String(e)))},[]);
 useEffect(()=>{
  const parsed=parseItemPreview(raw);
  if(parsed){setQuery(parsed.name);setCategory(parsed.category)}
 },[raw]);
 useEffect(()=>{if(!league)return;const controller=new AbortController();setReceived(0);setQuotes([]);setMessage('Загрузка цен…');
 fetch(host+'/v1/overview?'+new URLSearchParams({league,type:category}),{signal:controller.signal,headers:token?{Authorization:'Bearer '+token}:{}})
 .then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);const body=await r.json();if(controller.signal.aborted)return;
 if(!Array.isArray(body.data?.lines))throw Error('Неожиданный формат сводки');
 setQuotes(body.data.lines);setReceived(body.received);setUnit(String(body.data.core?.primary??'в валюте лиги'));setMessage(body.stale?'Сохранённая сводка':'')})
 .catch(e=>{if(!controller.signal.aborted)setMessage('Сервис цен недоступен · '+String(e))});return()=>controller.abort()},[league,category,host,token]);
 const lookup=query.trim().toLowerCase();
 const matches=quotes.filter(q=>lookup&&typeof q.name==='string'&&Number.isFinite(q.primaryValue)&&
  (compact?q.name.toLowerCase()===lookup:q.name.toLowerCase().includes(lookup))).slice(0,compact?6:20);
 const search=<div className="fields"><label>Название на английском<input value={query} onChange={e=>setQuery(e.target.value)}/></label><label>Категория<select value={category} onChange={e=>setCategory(e.target.value)}>{Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>;
 return <section className={compact?'quick-quote':undefined}><h2>{compact?'Оценка по объявлениям':'Оценка уникального предмета'}</h2>
  {compact?<details><summary>Изменить название или категорию</summary>{search}</details>:search}
  <small>poe.ninja · {league} {received>0&&' · '+new Date(received).toLocaleString('ru')}</small>
  {message&&<p role="status">{message}</p>}
  {matches.map((q,i)=><p key={i}><strong>{q.name}</strong> {q.variant} {q.corrupted?'· осквернён':''}　{q.primaryValue} {unit}　·　объявлений: {q.listingCount}</p>)}
  {received>0&&query&&!matches.length&&<p>В этой категории совпадений нет.{compact?' Для локализованного названия попробуй английское.':''}</p>}
 </section>
}
