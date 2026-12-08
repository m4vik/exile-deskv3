import React,{useState} from 'react';
import {Help, ItemIcon} from './ui/components';
import {compareItems} from '../shared/itemComparison';
import {rankUniqueRolls,uniqueIdentity,type RollListing} from '../shared/uniqueRolls';

const number=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:6});
export function UniqueRolls({baseline}:{baseline:string}){
 const [text,setText]=useState('');
 const [price,setPrice]=useState('');
 const [budget,setBudget]=useState('');
 const [stat,setStat]=useState('');
 const [direction,setDirection]=useState<'higher'|'lower'>('higher');
 const [listings,setListings]=useState<RollListing[]>([]);
 const [error,setError]=useState('');
 const identity=uniqueIdentity(baseline);
 if(!identity)return null;
 const stats=compareItems(baseline,baseline);
 const selected=stats.find(row=>row.key===stat)??stats[0];
 const limit=budget.trim()?Number(budget.replace(',','.')):Number.MAX_VALUE;
 const ranked=selected?rankUniqueRolls(baseline,listings,selected.key,limit,direction):[];

 function add(event:React.FormEvent){
  event.preventDefault();setError('');
  if(uniqueIdentity(text)!==identity){setError('Paste an item with the same unique name and base.');return}
  const cost=Number(price.replace(',','.'));
  if(!price.trim()||!Number.isFinite(cost)||cost<0){setError('Enter the listing price in Divine.');return}
  if(listings.some(row=>row.text===text.trim()&&row.price===cost)){setError('This listing is already in the list.');return}
  setListings([...listings,{id:crypto.randomUUID(),text:text.trim(),price:cost}]);setText('');setPrice('');
 }
 return <section><details><summary className="ui-row">Compare rolls of this unique<Help>Paste listings of the same unique from Trade with their price in Divine, then pick the stat to compare. The table shows which listings are an upgrade within your budget.</Help></summary>
  <form onSubmit={add}>
   <label>Listing text<textarea rows={3} value={text} onChange={e=>setText(e.target.value)}/></label>
   <label>Price in Divine<input inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)}/></label>
   <button disabled={!text.trim()||!price.trim()}>Add listing</button>
  </form>
  {error&&<p role="alert">{error}</p>}
  {selected?<div className="fields">
   <label>Stat<select value={selected.key} onChange={e=>setStat(e.target.value)}>{stats.map(row=><option key={row.key} value={row.key}>{row.label}</option>)}</select></label>
   <label>Better roll<select value={direction} onChange={e=>setDirection(e.target.value==='higher'?'higher':'lower')}><option value="higher">Higher is better</option><option value="lower">Lower is better</option></select></label>
   <label>Max, Divine<input inputMode="decimal" value={budget} onChange={e=>setBudget(e.target.value)}/></label>
  </div>:<p>No numeric stats found on the source item to compare yet.</p>}
  {ranked.length>0&&<table className="item-differences"><thead><tr><th>Price <ItemIcon id="divine" size={14} link={false}/></th><th>Roll</th><th>Difference</th><th>Result</th><th></th></tr></thead><tbody>
   {ranked.map(({listing,value,delta,improves})=><tr key={listing.id}><td>{number(listing.price)}</td><td>{number(value)}{selected?.percent?'%':''}</td><td>{delta>0?'+':''}{number(delta)}{selected?.percent?' pp':''}</td><td>{improves?'Upgrade':delta===0?'Same roll':'Worse'}</td><td><button onClick={()=>setListings(listings.filter(row=>row.id!==listing.id))}>Remove</button></td></tr>)}
  </tbody></table>}
  {listings.length>ranked.length&&<p>Over budget or missing a comparable stat: {listings.length-ranked.length}.</p>}
  {listings.length>0&&<button className="danger" onClick={()=>setListings([])}>Clear listings</button>}
 </details></section>;
}
