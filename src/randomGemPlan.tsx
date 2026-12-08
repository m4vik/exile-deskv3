import React,{useState} from 'react';
import {dropPlans,nextDrops,pickKey} from '../shared/dropPriority';
import {Gem} from './gemChip';
import type {BuildDropPlan} from '../shared/guide/schema';

/** `plan` is the active build's drop plan; without one `starter` picks the built-in data. `build` only keys the saved ✓ marks. */
export function RandomGemPlan({act,build,starter,plan:buildPlan}:{act:string;build:string;starter:string;plan?:BuildDropPlan}){
 const guide=buildPlan??dropPlans[starter];
 const plan=guide?.plans[act];
 const key='exile:drop-plan:'+JSON.stringify([build,act]);
 const [done,setDone]=useState<string[]>(()=>{try{const v=JSON.parse(localStorage.getItem(key)??'[]');return Array.isArray(v)?v:[]}catch{return []}});
 const [tiers,setTiers]=useState({Skill:0,Support:0});
 function save(v:string[]){setDone(v);try{localStorage.setItem(key,JSON.stringify(v))}catch{}}
 if(!guide||!plan)return null;
 const swap=guide.swaps[act];
 return <div className="drop-plan"><header><b>Random drop priorities</b>{done.length>0&&<button onClick={()=>save([])}>Reset</button>}</header><small className="drop-help">Match your uncut gem level. Already have a pick? Mark it ✓.</small>
 {(['Skill','Support'] as const).map(kind=>{
 const rows=nextDrops(plan[kind],tiers[kind],done);
 const row=(p:typeof rows[number],i:number)=><div className="drop-row" key={pickKey(p)}><span className="drop-rank">{i+1}</span><div><div className="drop-chain"><Gem name={p[1]}/>{p[2]&&<> → <Gem name={p[2]}/></>}</div><small>{p[0]?'Gem level '+p[0]+'+':'Level upgrade'}{p[3]?' · '+p[3]:''}</small></div><button title="Already owned — show next" aria-label={'Already own: '+p[1]+(p[2]?' for '+p[2]: '')} onClick={()=>save([...done,pickKey(p)])}>✓</button></div>;
 return <div key={kind} className="drop-column"><label><img width="20" height="20" src={'/icons/uncut-'+kind+'.png'} alt=""/><strong>Uncut {kind}</strong><select aria-label={'Level of Uncut '+kind} value={tiers[kind]} onChange={e=>setTiers({...tiers,[kind]:Number(e.target.value)})}><option value={0}>All levels</option>{Array.from({length:kind==='Skill'?20:5},(_,i)=><option key={i} value={i+1}>Lv. {i+1}</option>)}</select></label>
 {rows.length?rows.map(row):<small>Save this gem. No remaining picks at this level.</small>}
 </div>})}<div className="drop-targets"><b>Target links</b>{(guide.targets[act]??[]).map(([skill,...supports])=><div key={skill} className="gem-link"><Gem name={skill}/>{supports.map(s=><Gem key={s} name={s}/>)}</div>)}</div>{swap&&<aside className="gear-strip"><div><b>Skill swap</b>{swap[0]}</div><div><b>Weapon check</b>{swap[1]}</div></aside>}</div>
}
