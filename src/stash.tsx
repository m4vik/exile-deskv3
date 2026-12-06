import {CurrencyIcon} from './currencyArt';
import React,{useEffect,useRef,useState} from 'react';
import {read,write} from './native';
import {fillUnpricedHoldings,parseHoldings,stashValue,type Holding} from '../shared/stash';
import {loadMaterialMarket,materialCategories,type MaterialCategory} from './materialMarket';

export function Stash({host,token}:{host:string;token:string}){
 const [league,setLeague]=useState(''),[rows,setRows]=useState<Holding[]>([]);
 const [name,setName]=useState(''),[quantity,setQuantity]=useState('1'),[price,setPrice]=useState(''),[editing,setEditing]=useState('');
 const [busy,setBusy]=useState(true),[error,setError]=useState('');
 const [bulk,setBulk]=useState(''),[category,setCategory]=useState<MaterialCategory>('Currency');
 const [notice,setNotice]=useState('');
 const pending=useRef(false);
 useEffect(()=>{let live=true;(async()=>{
   const l=await read('league','Standard');const stored=await read<Holding[]>('stash-divine:'+l,[]);
   if(live){setLeague(l);setRows(stored);setBusy(false)}
 })().catch(e=>{if(live)setError(String(e))});return()=>{live=false}},[]);
 async function commit(build:()=>Promise<Holding[]>,onSuccess?:()=>void){
  if(!league||pending.current)return;
  pending.current=true;setBusy(true);setError('');setNotice('');
  try{
   const next=await build();
   if(!Number.isFinite(stashValue(next).total))throw Error('Сумма слишком велика.');
   await write('stash-divine:'+league,next);setRows(next);
   onSuccess?.();
  }catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{pending.current=false;setBusy(false)}
 }
 function submit(){
  const count=Number(quantity),cost=price.trim()===''?null:Number(price.replace(',','.'));
  if(!name.trim()||!Number.isSafeInteger(count)||count<=0||(cost!==null&&(!Number.isFinite(cost)||cost<0||!Number.isFinite(cost*count)))){
   setError('Укажи название, целое положительное количество и корректную цену.');return;
  }
  const previous=rows.find(row=>row.id===editing);
  const quote=previous?.name===name.trim()&&previous.price===cost?previous.quote:undefined;
  const item={id:editing||crypto.randomUUID(),name:name.trim(),quantity:count,price:cost,quote};
  void commit(async()=>editing?rows.map(r=>r.id===editing?item:r):[...rows,item],()=>{
   setEditing('');setName('');setQuantity('1');setPrice('');
  });
 }
 function addBulk(){
  void commit(async()=>{
   const imported=parseHoldings(bulk);
   if(!imported.length)throw Error('Добавь хотя бы одну строку.');
   return [...rows,...imported.map(row=>({...row,id:crypto.randomUUID()}))];
  },()=>{setBulk('');setNotice('Позиции добавлены.')});
 }
 function fillPrices(){
  let updated=0;
  void commit(async()=>{
   const {quotes,source}=await loadMaterialMarket(host,token,category,AbortSignal.timeout(12000));
   if(source.league!==league)throw Error('Лига изменилась. Открой раздел заново.');
   const next=fillUnpricedHoldings(rows,quotes,source);
   updated=next.filter((row,index)=>row!==rows[index]).length;
   return next;
  },()=>setNotice(updated?'Добавлено оценок: '+updated+'.':'Точных совпадений для позиций без цены нет.'));
 }
 const {total,missing}=stashValue(rows);
 return <section><details><summary>Личный сундук · {league} · {total.toLocaleString('ru')} Divine</summary>
 <p>Сумма по позициям с указанной ценой. Без оценки: {missing.length}.</p>
 {rows.map(r=><p key={r.id}><strong><CurrencyIcon id={r.name} /> {r.name}</strong>　{r.quantity} шт.　{r.price===null?'Без оценки':(r.quantity*r.price).toLocaleString('ru')+' Divine'}　<button disabled={busy} onClick={()=>{setEditing(r.id);setName(r.name);setQuantity(String(r.quantity));setPrice(r.price===null?'':String(r.price))}}>Изменить</button> <button disabled={busy} onClick={()=>{if(confirm('Удалить позицию «'+r.name+'»?'))void commit(async()=>rows.filter(x=>x.id!==r.id),()=>{if(editing===r.id){setEditing('');setName('');setQuantity('1');setPrice('')}})}}>Удалить</button>
 {r.quote&&<><br/><small>poe.ninja · {new Date(r.quote.received).toLocaleString('ru')}{r.quote.stale?' · архивная сводка':''}</small></>}</p>)}
 <div className="fields"><label>Предмет<input value={name} onChange={e=>setName(e.target.value)}/></label><label>Количество<input type="number" min="1" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label><label>Цена за штуку, Divine<input inputMode="decimal" placeholder="Неизвестно" value={price} onChange={e=>setPrice(e.target.value)}/></label></div>
 <button disabled={busy} onClick={submit}>{editing?'Сохранить изменения':'Добавить позицию'}</button>
 <details><summary>Добавить список</summary>
  <p>Одна строка на позицию. Формат: название | количество | цена за штуку в Divine. Цена необязательна.</p>
  <label>Список материалов<textarea rows={5} value={bulk} onChange={e=>setBulk(e.target.value)} placeholder="Exalted Orb | 25"/></label>
  <button disabled={busy||!bulk.trim()} onClick={addBulk}>Добавить все позиции</button>
 </details>
 <div className="actions">
  <select aria-label="Категория для оценки сундука" value={category} onChange={e=>setCategory(e.target.value as MaterialCategory)}>
   {Object.entries(materialCategories).map(([id,label])=><option value={id} key={id}>{label}</option>)}
  </select>
  <button disabled={busy||!missing.length} onClick={fillPrices}>Заполнить неизвестные цены</button>
 </div>
 {notice&&<p role="status">{notice}</p>}
 {missing.length>0&&<p>Без оценки: {missing.map(r=>r.name+' × '+r.quantity).join(', ')}</p>}{error&&<p role="alert">{error}</p>}</details></section>
}

