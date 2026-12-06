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
   if(!Number.isFinite(stashValue(next).total))throw Error('Total is too large.');
   await write('stash-divine:'+league,next);setRows(next);
   onSuccess?.();
  }catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{pending.current=false;setBusy(false)}
 }
 function submit(){
  const count=Number(quantity),cost=price.trim()===''?null:Number(price.replace(',','.'));
  if(!name.trim()||!Number.isSafeInteger(count)||count<=0||(cost!==null&&(!Number.isFinite(cost)||cost<0||!Number.isFinite(cost*count)))){
   setError('Enter a name, a positive whole quantity and a valid price.');return;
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
   if(!imported.length)throw Error('Add at least one line.');
   return [...rows,...imported.map(row=>({...row,id:crypto.randomUUID()}))];
  },()=>{setBulk('');setNotice('Items added.')});
 }
 function fillPrices(){
  let updated=0;
  void commit(async()=>{
   const {quotes,source}=await loadMaterialMarket(host,token,category,AbortSignal.timeout(12000));
   if(source.league!==league)throw Error('The league changed. Reopen this section.');
   const next=fillUnpricedHoldings(rows,quotes,source);
   updated=next.filter((row,index)=>row!==rows[index]).length;
   return next;
  },()=>setNotice(updated?'Prices filled: '+updated+'.':'No exact matches for unpriced items.'));
 }
 const {total,missing}=stashValue(rows);
 return <section><details><summary>Personal stash · {league} · {total.toLocaleString('en-US')} Divine</summary>
 <p>Total of items with a price. Unpriced: {missing.length}.</p>
 {rows.map(r=><p key={r.id}><strong><CurrencyIcon id={r.name} /> {r.name}</strong>　×{r.quantity}　{r.price===null?'Unpriced':(r.quantity*r.price).toLocaleString('en-US')+' Divine'}　<button disabled={busy} onClick={()=>{setEditing(r.id);setName(r.name);setQuantity(String(r.quantity));setPrice(r.price===null?'':String(r.price))}}>Edit</button> <button disabled={busy} onClick={()=>{if(confirm('Delete "'+r.name+'"?'))void commit(async()=>rows.filter(x=>x.id!==r.id),()=>{if(editing===r.id){setEditing('');setName('');setQuantity('1');setPrice('')}})}}>Delete</button>
 {r.quote&&<><br/><small>poe.ninja · {new Date(r.quote.received).toLocaleString('en-US')}{r.quote.stale?' · archived snapshot':''}</small></>}</p>)}
 <div className="fields"><label>Item<input value={name} onChange={e=>setName(e.target.value)}/></label><label>Quantity<input type="number" min="1" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label><label>Price each, Divine<input inputMode="decimal" placeholder="Unknown" value={price} onChange={e=>setPrice(e.target.value)}/></label></div>
 <button disabled={busy} onClick={submit}>{editing?'Save changes':'Add item'}</button>
 <details><summary>Add a list</summary>
  <p>One line per item. Format: name | quantity | price each in Divine. Price is optional.</p>
  <label>Materials list<textarea rows={5} value={bulk} onChange={e=>setBulk(e.target.value)} placeholder="Exalted Orb | 25"/></label>
  <button disabled={busy||!bulk.trim()} onClick={addBulk}>Add all items</button>
 </details>
 <div className="actions">
  <select aria-label="Category for pricing the stash" value={category} onChange={e=>setCategory(e.target.value as MaterialCategory)}>
   {Object.entries(materialCategories).map(([id,label])=><option value={id} key={id}>{label}</option>)}
  </select>
  <button disabled={busy||!missing.length} onClick={fillPrices}>Fill unknown prices</button>
 </div>
 {notice&&<p role="status">{notice}</p>}
 {missing.length>0&&<p>Unpriced: {missing.map(r=>r.name+' × '+r.quantity).join(', ')}</p>}{error&&<p role="alert">{error}</p>}</details></section>
}

