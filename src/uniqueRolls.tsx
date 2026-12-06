import React,{useState} from 'react';
import {compareItems} from '../shared/itemComparison';
import {rankUniqueRolls,uniqueIdentity,type RollListing} from '../shared/uniqueRolls';

const number=(n:number)=>n.toLocaleString('ru',{maximumFractionDigits:6});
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
  if(uniqueIdentity(text)!==identity){setError('Вставь предмет с тем же уникальным названием и базой.');return}
  const cost=Number(price.replace(',','.'));
  if(!price.trim()||!Number.isFinite(cost)||cost<0){setError('Укажи цену лота в Divine.');return}
  if(listings.some(row=>row.text===text.trim()&&row.price===cost)){setError('Такой лот уже в списке.');return}
  setListings([...listings,{id:crypto.randomUUID(),text:text.trim(),price:cost}]);setText('');setPrice('');
 }
 return <section><details><summary>Подбор ролла этого уникального предмета</summary>
  <p>Добавь текст лотов из Trade и цену каждого в Divine. Выбери характеристику, по которой сравнивать роллы.</p>
  <form onSubmit={add}>
   <label>Текст лота<textarea rows={3} value={text} onChange={e=>setText(e.target.value)}/></label>
   <label>Цена лота, Divine<input inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)}/></label>
   <button disabled={!text.trim()||!price.trim()}>Добавить лот</button>
  </form>
  {error&&<p role="alert">{error}</p>}
  {selected?<div className="fields">
   <label>Свойство<select value={selected.key} onChange={e=>setStat(e.target.value)}>{stats.map(row=><option key={row.key} value={row.key}>{row.label}</option>)}</select></label>
   <label>Лучший ролл<select value={direction} onChange={e=>setDirection(e.target.value==='higher'?'higher':'lower')}><option value="higher">Чем больше, тем лучше</option><option value="lower">Чем меньше, тем лучше</option></select></label>
   <label>Максимум, Divine<input inputMode="decimal" value={budget} onChange={e=>setBudget(e.target.value)}/></label>
  </div>:<p>В исходном предмете пока не найдено числовых свойств для сравнения.</p>}
  {ranked.length>0&&<table className="item-differences"><thead><tr><th>Цена, Divine</th><th>Ролл</th><th>Разница</th><th>Итог</th><th></th></tr></thead><tbody>
   {ranked.map(({listing,value,delta,improves})=><tr key={listing.id}><td>{number(listing.price)}</td><td>{number(value)}{selected?.percent?'%':''}</td><td>{delta>0?'+':''}{number(delta)}{selected?.percent?' п. п.':''}</td><td>{improves?'Улучшение':delta===0?'Тот же ролл':'Хуже'}</td><td><button onClick={()=>setListings(listings.filter(row=>row.id!==listing.id))}>Убрать</button></td></tr>)}
  </tbody></table>}
  {listings.length>ranked.length&&<p>За пределами бюджета или без сопоставимого свойства: {listings.length-ranked.length}.</p>}
  {listings.length>0&&<button onClick={()=>setListings([])}>Очистить список лотов</button>}
 </details></section>;
}
