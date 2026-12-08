import {CurrencyIcon,currencyShortName} from './currencyArt';
import {EmptyState} from './ui/components';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {read,write} from './native';
import {addSale,journalSummary,replaceSale,positionResult,positionTurnover,type TradePosition,type TradeSale} from '../shared/tradeJournal';

const money=(amount:number)=>amount.toLocaleString('en-US',{maximumFractionDigits:6});
const key='trade-positions';
const parse=(text:string)=>Number(text.trim().replace(',','.'));
const date=(at:number)=>new Date(at).toLocaleString('en-US');
const signed=(amount:number)=>(amount>0?'+':'')+money(amount);
const positionStatus=(remaining:number)=>remaining>0?'Open':'Closed';

function localDateTime(at:number){
 const timestamp=new Date(at);
 return Number.isFinite(timestamp.getTime())?new Date(at-timestamp.getTimezoneOffset()*60000).toISOString().slice(0,19):'';
}

function duration(ms:number) {
 const minutes=Math.floor(ms/60000);
 const days=Math.floor(minutes/1440);
 const hours=Math.floor(minutes/60)%24;
 if(days>0)return `${days}d ${hours}h`;
 if(hours>0)return `${hours}h ${minutes%60}m`;
 return minutes>0?`${minutes}m`:'< 1m';
}

function Position({value,busy,onSale}:{value:TradePosition;busy:boolean;onSale:(sale:TradeSale,index:number|null)=>Promise<void>}){
 const [editing,setEditing]=useState<number|null>(null);
 const [quantity,setQuantity]=useState('');
 const [price,setPrice]=useState('');
 const [cost,setCost]=useState('');
 const [gold,setGold]=useState('');
 const saleTimeInput=useRef<HTMLInputElement>(null);
 const [error,setError]=useState('');
 const result=positionResult(value);
 const turnover=positionTurnover(value,result);
 const exchange=value.exchange;
 const buyCurrency=exchange?.buyCurrency??value.quote;

 function setForm(index:number|null) {
  const sale=index===null?undefined:value.sales[index];
  setEditing(index);
  setQuantity(sale?String(sale.quantity):'');
  setPrice(sale?String(sale.price):'');
  setCost(sale?String(sale.cost):'');
  setGold(sale?.gold===undefined?'':String(sale.gold));
  setError('');
 }

 const original=editing===null?undefined:value.sales[editing];
 const saleForm=<form key={editing??'add'} onSubmit={event=>{
  event.preventDefault();
  setError('');
  const now=Date.now();
  const saleAt=saleTimeInput.current?.value;
  const at=saleAt
   ? original&&localDateTime(original.at)===saleAt?original.at:new Date(saleAt).getTime()
   : now;
  if(at>now){setError('The sale time is in the future.');return;}
  void onSale({quantity:parse(quantity),price:parse(price),cost:parse(cost),at,gold:gold.trim()?parse(gold):undefined},editing)
   .then(()=>{
    if(saleTimeInput.current)saleTimeInput.current.value='';
    setForm(null);
   }).catch(e=>setError(e instanceof Error?e.message:String(e)));
 }}>
  <div className="fields">
   <label>Sold<input autoFocus={editing!==null} inputMode="numeric" required value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
   <label>Actual price per unit, {value.quote}<input inputMode="decimal" required value={price} onChange={e=>setPrice(e.target.value)}/></label>
   <label>Costs for this sale, {value.quote}<input inputMode="decimal" value={cost} onChange={e=>setCost(e.target.value)}/></label>
   <label>Gold spent on sale<input inputMode="numeric" placeholder="0 if none" value={gold} onChange={e=>setGold(e.target.value)}/></label>
   <label>Sold at {editing===null&&<small>Defaults to now</small>}
    <input required={editing!==null} type="datetime-local" step="1" ref={saleTimeInput} defaultValue={original?localDateTime(original.at):''}/>
   </label>
  </div>
  <div className="actions">
   <button disabled={busy}>{editing===null?'Record sale':'Save sale'}</button>
   {editing!==null&&<button type="button" disabled={busy} onClick={()=>setForm(null)}>Cancel</button>}
  </div>
  {error&&<p role="alert" className="ui-notice ui-notice-negative">{error}</p>}
 </form>;

 return <details className="journal-position">
  <summary>
   <span className="journal-position-row">
    <CurrencyIcon id={value.base} size={34}/>
    <span><strong>{value.base}</strong><small>{date(value.at)}</small></span>
    <span><strong className={result.realized<0?'delta-neg':'delta-pos'}>{signed(result.realized)} {currencyShortName(value.quote)}</strong>
      <small>{positionStatus(result.remaining)} · {money(result.remaining)} of {money(value.quantity)} left</small></span>
   </span>
  </summary>
  <div className="market-results">
   <div><small>Opened</small><strong>{date(value.at)}</strong></div>
   <div><small>To first sale</small><strong>{turnover.firstSaleMs===null?'—':duration(turnover.firstSaleMs)}</strong></div>
   <div><small>To full exit</small><strong>{turnover.exitMs===null?'—':duration(turnover.exitMs)}</strong></div>
   <div>
    <small>Profit per 10,000 gold</small>
    <strong>{turnover.per10kGold===null?'—':money(turnover.per10kGold)+' '+value.quote}</strong>
    <small>{result.remaining>0?'After full exit':turnover.gold===null?'Gold cost not known for every operation':
     turnover.gold===0?'No gold spent':money(turnover.gold)+' gold spent'}</small>
   </div>
  </div>
  <p>Holding {money(result.remaining)} of {money(value.quantity)} {value.base}. Cost basis of the rest: {money(result.invested)} {value.quote}. Planned profit: {money(result.target)} {value.quote}.</p>
  <p>Bought at {money(value.buy)} {buyCurrency} per unit · costs {money(value.cost)} {buyCurrency} · {
   (value.goldKnown??value.gold>0)?money(value.gold)+' gold':'gold cost not set'}.</p>
  {exchange&&<p>At calculation time 1 Divine Orb = {money(exchange.exaltedPerDivine)} Exalted Orb · {
   exchange.source==='manual'?'manual rate':exchange.source==='demo'?'demo snapshot':'GGG Currency Exchange'
  }{exchange.hour!==undefined?' · '+new Date(exchange.hour*1000).toLocaleString('en-US'):''}.</p>}
  <p>Realized {money(result.realized)} {value.quote}, after the cost basis of the sold part and its selling costs.</p>
  {value.sales.map((sale,i)=><div key={i}>
   <div className="actions">
    <span>{date(sale.at)} · {sale.quantity} × {money(sale.price)} {value.quote} · costs {money(sale.cost)} · {
     sale.gold===undefined?'gold cost not set':money(sale.gold)+' gold'}</span>
    <button type="button" disabled={busy||editing===i} onClick={()=>setForm(i)} aria-label={'Edit sale #'+(i+1)}>Edit</button>
   </div>
   {editing===i&&saleForm}
  </div>)}
  {editing===null&&result.remaining>0&&saleForm}
 </details>;
}

export function TradeJournal({league}:{league:string}){
 const [positions,setPositions]=useState<TradePosition[]>([]);
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [filter,setFilter]=useState<'all'|'open'|'closed'>('all');
 const [search,setSearch]=useState('');
 const saving=useRef(false);
 useEffect(()=>{
  let live=true;
  void read<TradePosition[]>(key,[]).then(data=>{if(live){setPositions(data);setReady(true)}},e=>{if(live)setError(String(e))});
  return ()=>{live=false};
 },[]);

 async function save(next:TradePosition[]){
  if(!ready||saving.current)throw Error('The journal is still saving.');
  saving.current=true;setBusy(true);
  try{await write(key,next);setPositions(next)}
  finally{saving.current=false;setBusy(false)}
 }
 const leaguePositions=useMemo(()=>positions.filter(position=>position.league===league),[positions,league]);
 const overview=useMemo(()=>journalSummary(leaguePositions),[leaguePositions]);
 const words=search.trim().toLowerCase().split(/\s+/).filter(Boolean);
 const visible=leaguePositions.filter(position=>{
  const open=positionResult(position).remaining>0;
  const label=`${position.base} ${position.quote}`.toLowerCase();
  return (filter==='all'||(filter==='open')===open) && words.every(word=>label.includes(word));
 });
 return <section>
  <h2>Positions and sales</h2>
  {!!leaguePositions.length&&<>
   <div className="journal-overview" aria-label="League summary">
    <div className="journal-headline">
     <span>{overview.open} open · {overview.closed} closed</span>
     {overview.median!==null&&<span>Median time to full exit <strong>{duration(overview.median)}</strong> · {overview.measured} positions</span>}
    </div>
    <div className="journal-currencies">
     {overview.buckets.map(bucket=><article key={bucket.currency}>
      <div className="journal-currency"><CurrencyIcon id={bucket.currency} size={29}/><strong>{currencyShortName(bucket.currency)}</strong></div>
      <dl>
       <dt>Realized profit</dt><dd className={bucket.realized<0?'delta-neg':'delta-pos'}>{signed(bucket.realized)}</dd>
       <dt>Cost basis of holdings</dt><dd>{money(bucket.invested)}</dd>
      </dl>
     </article>)}
    </div>
    <small>Profit counts sold units and costs. Cross-currency totals use the rate saved when the purchase was recorded.</small>
   </div>
   <div className="journal-filters">
    <div className="ui-segmented" aria-label="Position status">
     {([['all','All'],['open','Open'],['closed','Closed']] as const).map(([id,label])=>
      <button key={id} type="button" aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}</button>)}
    </div>
    <input aria-label="Find a position" placeholder="Item or currency" value={search} onChange={event=>setSearch(event.target.value)}/>
   </div>
  </>}
  {visible.map(position=><Position key={position.id} value={position} busy={busy} onSale={async(sale,index)=>{
   const updated=index===null?addSale(position,sale):replaceSale(position,index,sale);
   await save(positions.map(row=>row.id===position.id?updated:row));
  }}/>)}
  {ready&&!visible.length&&<EmptyState icon="artificers" title={leaguePositions.length?'No positions found':'No purchases in this league yet'}>{leaguePositions.length?'Clear the filter to see all positions.':'Record a purchase from the Flip view.'}</EmptyState>}
  {error&&<p role="alert" className="ui-notice ui-notice-negative">{error}</p>}
 </section>;
}

