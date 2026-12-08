import React,{useEffect,useMemo,useState} from 'react';
import {tagStepActs, type ActId, isTownZone} from '../shared/campaignTracker';
import zones from '../shared/campaignZones.json' with {type:'json'};
import {subscribe, type Step} from './native';
import './miniGuide.css';
import {guideSources,locateGuide} from '../shared/guideFollow';
import {BuildZoneLines} from './buildNow';

const names:Record<ActId,string>={act1:'Act I',act2:'Act II',act3:'Act III',act4:'Act IV',interlude:'Interludes',act56:'Acts V–VI',custom:'Route'};
function area(raw:string){const first=raw.split('|')[0].trim();return zones[first as keyof typeof zones]??first}

/** The guide's own cursor survives restarts, so it keeps following Client.txt without a running timer. */
const cursorKey=(route:Step[])=>'exile:mini-guide:'+JSON.stringify([route.length,route[0]?.name,route[route.length-1]?.name]);
function savedCursor(key:string){try{const n=Number(localStorage.getItem(key));return Number.isInteger(n)&&n>0?n:0}catch{return 0}}

export function MiniGuide({steps,defaults,index,observed,finished,logStatus,onSplit}:{steps:Step[];defaults:Step[];index:number;observed:string;finished:boolean;logStatus?:string;onSplit?:()=>void}){
 const route=steps.length?steps:defaults;
 const tags=tagStepActs(route);
 const key=cursorKey(route);
 const [browse,setBrowse]=useState<number|null>(null);
 const [last,setLast]=useState(()=>savedCursor(key));
 useEffect(()=>{setLast(savedCursor(key))},[key]);
 // A run reset (any window) forgets the saved position: the guide starts again from the campaign start.
 useEffect(()=>{
   let live=true, stop:(()=>void)|undefined;
   void subscribe('campaign-run-reset',()=>{
     try{Object.keys(localStorage).filter(k=>k.startsWith('exile:mini-guide:')).forEach(k=>localStorage.removeItem(k))}catch{}
     setLast(0);setBrowse(null);
   }).then(off=>{if(live)stop=off;else off()},()=>{});
   return ()=>{live=false;stop?.()};
 },[]);
 const sources=useMemo(()=>{
   const first=defaults.findIndex(s=>s.name===route[0]?.name && s.zone===route[0]?.zone);
   const start=first<0?'Campaign start':guideSources(defaults,'The Riverbank')[first];
   return guideSources(route,start);
 },[route,defaults]);
 const zone=logStatus?'':observed;
 // A running timer is authoritative (its auto-splits use the same Client.txt); otherwise follow our own cursor.
 const running=!!onSplit;
 const anchor=running?index:last;
 const found=locateGuide(sources,zone,anchor);
 const live=found??anchor;
 useEffect(()=>{
   const next=found??(running?index:null);
   if(next===null)return;
   setLast(next);
   try{localStorage.setItem(key,String(next))}catch{}
 },[found,running,index,key]);
 // Browsing is only a temporary preview, not a persistent pause in tracking.
 useEffect(()=>{setBrowse(null)},[observed,index]);
 const i=Math.max(0,Math.min(browse??live,route.length-1)), step=route[i];
 if(!step)return <p>No campaign route selected.</p>;
 const act=tags[i], groups=Array.from(new Set(tags)), group=groups.indexOf(act);
 const here=area(sources[i]);
 const matched=defaults.find(s=>s.name===step.name && s.zone===step.zone);
 const brief=step.mini || matched?.mini;
 const target=area(step.zone);
 const end=finished && browse===null && !zone;
 const rows=end?['Campaign complete']:brief?brief.split(' • '):[step.name];
 if(!end && target && (brief || !step.name.includes(target)))rows.push((isTownZone(target)?'Travel to ': 'Enter ')+target);
 const prev=()=>setBrowse(tags.indexOf(groups[group-1]));
 const next=()=>setBrowse(tags.indexOf(groups[group+1]));
 // Pinning a step by hand moves the cursor too, so tracking resumes from there.
 const pin=()=>{if(browse===null)return;setLast(browse);try{localStorage.setItem(key,String(browse))}catch{};setBrowse(null)};
 return <section aria-label="Campaign field guide">
 <header><div className="mini-kicker"><span className="mini-dot"/>{browse!==null?'BROWSING':found!==null?'LIVE · CLIENT.TXT':'ROUTE GUIDE'}</div><div className="mini-nav"><button disabled={group<1} onClick={prev} aria-label="Previous act">‹</button><b>{names[act]}</b><button disabled={group>=groups.length-1} onClick={next} aria-label="Next act">›</button></div></header>
 <h2>{end?'Route finished':here}</h2>
 {!end && browse===null && zone && found===null && <small className="mini-location">Off route: {area(observed)}</small>}
 {browse===null && logStatus && <small className="mini-location">{logStatus}</small>}
 <ul>{rows.map((row,k)=>{const [task,reward]=row.split(' → '),optional=task.startsWith('Optional: ');return <li key={k}><span>{task.replace(/^Optional: /,'')}{optional && <em>optional</em>}</span>{reward && <strong>{reward}</strong>}</li>})}</ul>
 <BuildZoneLines zone={step.zone}/>
 <footer><span>{i+1} / {route.length}</span><button aria-label="Previous step" disabled={!i} onClick={()=>setBrowse(i-1)}>←</button><button aria-label="Next step" disabled={i===route.length-1} onClick={()=>setBrowse(i+1)}>→</button>{browse!==null?<>{!onSplit&&<button className="mini-follow" onClick={pin} title="Continue tracking from this step">I am here</button>}<button className="mini-follow" onClick={()=>setBrowse(null)}>↩ Follow route</button></>:onSplit&&i===index&&!target&&!end?<button className="mini-follow" onClick={onSplit}>Mark split ✓</button>:null}</footer>
 </section>
}
