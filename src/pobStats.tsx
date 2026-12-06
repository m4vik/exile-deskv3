import {itemTradeFilters, itemTradeUrl} from '../shared/tradeQuery';
import {call, read} from './native';
import React,{useState} from 'react';
import {getPobGearSets,openPob} from './pob';

const labels:Record<string,string>={
 FullDPS:'Full DPS',CombinedDPS:'Main skill combined DPS',TotalDPS:'Hit DPS',
 TotalEHP:'Effective health pool',Life:'Life',EnergyShield:'Energy Shield',
 Armour:'Armour',Evasion:'Evasion',FireResist:'Fire resistance',ColdResist:'Cold resistance',
 LightningResist:'Lightning resistance',ChaosResist:'Chaos resistance',
};
const number=(value:number)=>value.toLocaleString('en',{maximumFractionDigits:3});

function xmlShape(node: Element | null): unknown {
 if (!node) return null;
 return [
  node.tagName,
  [...node.attributes].map(a=>[a.name,a.value]).sort(([a],[b])=>a.localeCompare(b)),
  [...node.childNodes].flatMap(child=>{
   if(child.nodeType===Node.ELEMENT_NODE)return [xmlShape(child as Element)];
   const text=child.nodeType===Node.TEXT_NODE||child.nodeType===Node.CDATA_SECTION_NODE ? child.textContent?.trim() : '';
   return text?[text]:[];
  }),
 ];
}

async function readStats(input:string){
 const {doc,title}=await openPob(input);
 const build=doc.querySelector('PathOfBuilding > Build')!;
 const stats=new Map<string,number>();
 for(const stat of build.querySelectorAll(':scope > PlayerStat, :scope > MinionStat')){
  const name=stat.getAttribute('stat'),raw=stat.getAttribute('value');
  if(!name||!raw?.trim()||!Number.isFinite(Number(raw)))continue;
  stats.set(stat.tagName==='MinionStat'?'minion:'+name:name,Number(raw));
 }
 if(!stats.size)throw Error('The export has no numeric PoB2 calculation results.');
 const {active,sets}=getPobGearSets(doc);
 const activeSet=sets.find(set=>set.id===active);
 const items=doc.querySelector('PathOfBuilding > Items');
 const activeElement=[...items?.children??[]].find(child=>child.tagName==='ItemSet'&&child.getAttribute('id')===active)??items;
 const itemSettings=activeElement?.cloneNode(true) as Element | undefined;
 for(const child of itemSettings?.querySelectorAll('Item,ItemSet,Slot')??[])child.remove();
 itemSettings?.removeAttribute('title');
 const context={
  character:JSON.stringify(['className','ascendClassName','secondaryAscendClassName','level','targetVersion'].map(attr=>build.getAttribute(attr))),
  skills:JSON.stringify([build.getAttribute('mainSocketGroup'),xmlShape(doc.querySelector('PathOfBuilding > Skills'))]),
  tree:JSON.stringify(xmlShape(doc.querySelector('PathOfBuilding > Tree'))),
  config:JSON.stringify(xmlShape(doc.querySelector('PathOfBuilding > Config'))),
  gear:JSON.stringify([active,activeSet?.weaponSet,xmlShape(itemSettings??null)]),
 };
 return {title,stats,context,slots:new Map(activeSet?.slots.map(slot=>[slot.name,slot.text.replace(/\r\n/g,'\n')]))};
}

export function PobStats({baseXml}:{baseXml?:string}){
 const [before,setBefore]=useState('');
 const [after,setAfter]=useState('');
 const [error,setError]=useState('');
 const [result,setResult]=useState<Awaited<ReturnType<typeof readStats>>[]>();
 const [busy,setBusy]=useState(false);
 const [problem,setProblem]=useState('');
 const [focus,setFocus]=useState('');
 const [tradeMessage,setTradeMessage]=useState('');
 async function compare(){
  setBusy(true);setError('');setResult(undefined);
  try{setResult(await Promise.all([readStats(before.trim()||baseXml||''),...(after.trim()?[readStats(after)]:[])]))}
  catch(e){setError(e instanceof Error?e.message:String(e))}
  finally{setBusy(false)}
 }
 const [a,b]=result??[];
 const contextLabels={character:'character or version',skills:'skills',tree:'tree',config:'calculation config',gear:'active item set or its settings'} as const;
 const changed=a&&b?(Object.keys(contextLabels) as (keyof typeof contextLabels)[]).filter(key=>a.context[key]!==b.context[key]):[];
 const changedSlots=a&&b?[...new Set([...a.slots.keys(),...b.slots.keys()])].filter(key=>a.slots.get(key)!==b.slots.get(key)):[];
 const common=a&&b?[...new Set([...Object.keys(labels),...a.stats.keys()])].filter(key=>a.stats.has(key)&&b.stats.has(key)):[];
 function table(keys:string[]){
  return <table className="item-differences"><thead><tr><th>PoB2 stat</th><th>Before</th><th>After</th><th>Difference</th></tr></thead><tbody>
   {keys.map(key=>{
    const left=a.stats.get(key)!,right=b.stats.get(key)!,delta=right-left;
    return <tr key={key}><td>{labels[key]??key.replace(/^minion:/,'Minion · ')}</td><td>{number(left)}</td><td>{number(right)}</td><td>{delta>0?'+':''}{number(delta)}</td></tr>;
   })}
  </tbody></table>;
 }
 const main=common.filter(key=>Object.hasOwn(labels,key)),extra=common.filter(key=>!Object.hasOwn(labels,key));
 const defenses = ['FireResist','ColdResist','LightningResist','ChaosResist'];
 const gaps = Object.keys(labels).filter(key => a?.stats.has(key) && b?.stats.has(key) && a.stats.get(key)! < b.stats.get(key)!);
 const priority = /урон|dps|damage|босс|boss|kill/i.test(focus) ? gaps.filter(key => key.includes('DPS')) :
   /защит|смер|ваншот|resist|defen|умира|die|dying|death|one.?shot|tank/i.test(focus) ? gaps.filter(key => !key.includes('DPS')) : gaps;
 async function findGear(raw: string) {
  setTradeMessage('');
  try {
   const item = itemTradeFilters(raw);
   if (!item?.base) throw Error('Searching needs an English base type in the PoB2 export.');
   const league = await read('league','Standard');
   const url = await itemTradeUrl(league, {base:item.base, name:item.name, rare:item.rare,
     stats:item.stats.filter(stat => stat.value > 0).map(stat => ({id:stat.id,min:stat.value}))});
   await call('trade_link',{url,open:true});
  } catch (error) {setTradeMessage(String(error));}
 }
 return <section className="catalog"><h2>Build Checker · PoB2</h2>
  <div className="fields">
   <label>Your build<textarea rows={3} disabled={busy} value={before} placeholder={baseXml?'Uses the imported gear by default':undefined} onChange={e=>{setBefore(e.target.value);setResult(undefined)}}/></label>
   <label>Reference · optional<textarea rows={3} disabled={busy} value={after} onChange={e=>{setAfter(e.target.value);setResult(undefined)}}/></label>
  </div>
  <div className="actions">
   {([['Build file',setBefore],['Reference file',setAfter]] as const).map(([label,setInput])=>
    <label key={label} className="file">{label}<input type="file" accept=".xml,.txt" disabled={busy} onChange={event=>{
      const file=event.target.files?.[0];
      if(file) void file.text().then(text=>{setInput(text);setResult(undefined);}).catch(error=>setError(String(error)));
    }}/></label>)}
  </div>
  <button disabled={busy||!(before.trim()||baseXml)} onClick={()=>void compare()}>{after.trim() ? 'Compare builds' : 'Check build'}</button>
  {error&&<p role="alert">{error}</p>}
  {a&&<>
   <h3>{a.title}</h3>
   <div className="catalog-grid build-stats">{Object.entries(labels).filter(([key])=>a.stats.has(key)).map(([key,label])=>
    <div key={key} className="catalog-item"><small>{label}</small><strong>{number(a.stats.get(key)!)}</strong></div>)}</div>
   <div className="actions">{defenses.filter(key=>a.stats.has(key)).filter(key=>a.stats.get(key)!<(a.stats.get(key.replace('Resist','ResistMax')) ?? 75)).map(key=>
    <small key={key} className="craft-affix">{labels[key]} · {number(a.stats.get(key)!)}%</small>)}</div>
   <label>What’s holding the build back?<input value={problem} onChange={event=>setProblem(event.target.value)} placeholder="For example, I die in maps"/></label>
   <div className="actions">
    <button disabled={!problem.trim()} onClick={()=>setFocus(problem.trim())}>Suggest checks</button>
    <button onClick={()=>void navigator.clipboard.writeText(JSON.stringify({problem,build:a.title,stats:Object.fromEntries(a.stats),
      reference:b&&{title:b.title,stats:Object.fromEntries(b.stats)},changedSlots},null,2))
      .then(()=>setTradeMessage('Chat summary copied')).catch(error=>setTradeMessage(String(error)))}>Copy summary for chat</button>
   </div>
   {focus&&<ol>
    {priority.slice(0,5).map(key=><li key={key}>{labels[key]} · {number(a.stats.get(key)!)} → {number(b.stats.get(key)!)}</li>)}
    {!priority.length&&<li>{/урон|dps|damage/i.test(focus) ? 'Check the selected main skill and calculation config in PoB2.' :
      'Check resistances, life and energy shield in the cards above.'}</li>}
    {changedSlots.length>0&&<li>Open the reference slot searches below and compare what is available.</li>}
   </ol>}
  </>}
  {a&&b&&<>
   <p>{a.title} → {b.title}</p>
   {changed.length>0&&<p role="status">Different: {changed.map(key=>contextLabels[key]).join(', ')}. The delta includes every change between the exports.</p>}
   {changedSlots.length>0&&<div className="actions">{changedSlots.map(slot=>{const gear=b.slots.get(slot);return <button key={slot} disabled={!gear} onClick={()=>gear&&void findGear(gear)}>{slot} · Trade ↗</button>})}</div>}
   {changedSlots.length===0&&<p>No gear changes in the active item set between the exports.</p>}
   {changed.length===0&&changedSlots.length===1&&<p>Only one slot changed in the checked sections; everything else matches.</p>}
   {main.length>0&&table(main)}
   {extra.length>0&&<details><summary>Other shared stats · {extra.length}</summary>{table(extra)}</details>}
   {common.length===0&&<p>The exports have no shared numeric stats.</p>}
  </>}
 {tradeMessage&&<p role="status">{tradeMessage}</p>}
 </section>;
}
