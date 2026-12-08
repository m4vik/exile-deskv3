import {ReadyCrafts} from './readyCrafts';
import {AtlasCatalog} from './atlasCatalog';
import {TradeSearch} from './tradeSearch';
import {CraftSimulator} from './craftSimulator';
import {PobGearPanel} from './pobGear';
import {ItemComparison} from './itemComparison';
import {StashRegexCheck} from './stashRegexCheck';
import {unfiledRegex, type RegexEntry} from '../shared/regexLibrary';
import type {Bindings} from './hotkeys';
import {RegexSettings,RegexEditor, type BuilderKind, type useRegexLibrary} from './regexLibrary';
import {CraftBudget} from './craftBudget';
import type {BudgetRow} from './craftBudget';
import {craftTimestamp,importedStep,youtubeVideoId} from './craftVideo';
import {Checklist} from './checklist';
import {parseItemPreview} from '../shared/itemPreview';
import {CurrencyIcon} from './currencyArt';
import {EmptyState, Help} from './ui/components';
import {UiIcon} from './ui/icons';
import {Stash} from './stash';
import {Appraisal} from './appraisal';
import React,{useEffect,useRef,useState} from 'react';
import {call,read,write} from './native';
import type {CraftRecipeStep} from '../shared/craftProject';
type Guide={title:string;source:string;steps:string[];pos:number;materials:string;budget?:BudgetRow[];branchFrom?:{title:string;step:number}};
function blank():Guide{return {title:'',source:'',steps:[],pos:0,materials:''}}
export function Library({craft,host,token,regex,bindings,onBindings,preview}:{bindings:Bindings;onBindings:(value:Bindings)=>void;craft:boolean;host:string;token:string;regex:ReturnType<typeof useRegexLibrary>;preview?:{raw:string}}){
 const [guides,setGuides]=useState<Guide[]>([]),[g,setG]=useState<Guide>(blank),[selected,select]=useState(-1);
 const [msg,setMsg]=useState('');
 const [regexDraft,setRegexDraft]=useState<RegexEntry>({id:'',title:'',category:unfiledRegex,query:''});
 const views=[{id:'saved',label:'My regex',icon:'gold'},{id:'build',label:'Build regex',icon:'alchemy'},{id:'keys',label:'In-game keys',icon:'divine'}] as const;
 const [view,setView]=useState<typeof views[number]['id']>('saved');
 const [builderKind,setBuilderKind]=useState<BuilderKind>('waystones');
 const searchInput=useRef<HTMLTextAreaElement>(null);
 const [craftJump,setCraftJump]=useState<CraftRecipeStep>();
 const [recipeBudget,setRecipeBudget]=useState<{title:string;rows:BudgetRow[]}>();
 const [craftTab,setCraftTab]=useState<'ready'|'sim'|'budget'|'recipes'|'items'>(preview ? 'items' : 'ready');
 useEffect(()=>{if(preview?.raw)setCraftTab('items');},[preview]);
 const guard=(fn:()=>Promise<void>)=>{setMsg('');void fn().catch(e=>setMsg(String(e)))};
 function useSearch(query:string,category=unfiledRegex,title=''){setView('saved');setRegexDraft({id:'',title,category,query});searchInput.current?.focus();}
 useEffect(()=>{guard(async()=>{setGuides(await read('guides',[]))})},[]);
 async function save(guide:Guide){
   if(!guide.title.trim()||!guide.steps.some(s=>s.trim()))throw Error('A name and at least one step are required');
   const items=[...guides];const i=selected>=0?selected:items.length;items[i]=guide;await write('guides',items);setGuides(items);setG(guide);select(i);setMsg('Saved');
 }
 function branch(){
  select(-1);setG({...g,title:g.title+" — variant",branchFrom:{title:g.title,step:g.pos+1}});setMsg("Variant opened. Press “Save” to add it as a separate recipe.");
 }
 const videoId=youtubeVideoId(g.source),seconds=craftTimestamp(g.steps[g.pos]??'');
 const savedGuide=guides[selected];
 const stepText=savedGuide?.steps[g.pos];
 const recipeStep=savedGuide&&stepText?.trim() ? {title:savedGuide.title,position:g.pos,text:stepText} : undefined;
 return <>{msg&&<p role="status">{msg}</p>}{craft?<>
 <div className="market-views" role="tablist" aria-label="Crafting sections">
   <button type="button" aria-pressed={craftTab==='ready'} onClick={()=>setCraftTab('ready')}><CurrencyIcon id="Gold Ring" size={20}/> Ready crafts</button>
   <button type="button" aria-pressed={craftTab==='sim'} onClick={()=>setCraftTab('sim')}>
     <CurrencyIcon id="regal" size={20}/> Practice
   </button>
   <button type="button" aria-pressed={craftTab==='budget'} onClick={()=>setCraftTab('budget')}>
     <CurrencyIcon id="divine" size={20}/> Shopping list
   </button>
   <button type="button" aria-pressed={craftTab==='recipes'} onClick={()=>setCraftTab('recipes')}>
     <CurrencyIcon id="alchemy" size={20}/> My recipes{guides.length?` (${guides.length})`:''}
   </button>
   <button type="button" aria-pressed={craftTab==='items'} onClick={()=>setCraftTab('items')}>
     <CurrencyIcon id="mirror" size={20}/> Compare and stash
   </button>
 </div>
 {craftTab==='ready'&&<ReadyCrafts onBudget={(title,items)=>{setRecipeBudget({title,rows:items.map(item=>({...item,id:crypto.randomUUID(),price:null}))});setCraftTab('budget')}}/>}
 {craftTab==='sim'&&<CraftSimulator recipe={recipeStep} jump={craftJump}/>}
 {craftTab==='budget'&&<>{recipeBudget&&<div className="actions"><button onClick={()=>setRecipeBudget(undefined)}>My shopping list</button></div>}<CraftBudget host={host} token={token} key={selected+":"+String(g.branchFrom?.step??0)} title={recipeBudget?.title} rows={recipeBudget?.rows??g.budget??[]} onChange={budget=>recipeBudget?setRecipeBudget({...recipeBudget,rows:budget}):setG({...g,budget})}/></>}
 {craftTab==='items'&&<Items host={host} token={token} preview={preview}/>}
 {craftTab==='recipes'&&<><section><div className="ui-card-head"><h2 className="ui-row">My recipes<Help>Write your own step-by-step crafts (or import a JSON recipe). Steps with a timestamp open the source video at that moment; a variant copies a recipe from the current step.</Help></h2><button onClick={()=>{select(-1);setG(blank())}}><UiIcon name="plus" size={15}/>New recipe</button></div>
 <select value={selected} onChange={e=>{const i=Number(e.target.value);select(i);setG(i<0?blank():guides[i])}}><option value="-1">New recipe</option>{guides.map((v,i)=><option key={i} value={i}>{v.title}</option>)}</select>
 <label>Name<input value={g.title} onChange={e=>setG({...g,title:e.target.value})}/></label><label>Source<input value={g.source} onChange={e=>setG({...g,source:e.target.value})}/></label><label>Materials<textarea value={g.materials} onChange={e=>setG({...g,materials:e.target.value})}/></label>
 <label>Steps<textarea rows={5} placeholder={'02:35 Alchemy the base\n03:10 Annul the worst suffix'} value={g.steps.join('\n')} onChange={e=>setG({...g,steps:e.target.value.split('\n'),pos:0})}/><small>One step per line; a timestamp at the start links the video.</small></label><div className="actions"><button className="primary" onClick={()=>guard(()=>save(g))}>Save</button>
 <label className="file">Import JSON<input type="file" accept=".json" onChange={e=>{const file=e.target.files?.[0];if(!file)return;guard(async()=>{const raw=JSON.parse(await file.text());if(typeof raw.title!=='string'||!Array.isArray(raw.steps)||!raw.steps.length)throw Error('Invalid recipe format');
 const steps=raw.steps.map((s:unknown)=>{if(typeof s==='string')return s;if(s&&typeof s==='object'&&'text' in s&&typeof s.text==='string')return importedStep(s.text,'time' in s?s.time:undefined);throw Error('Invalid step')});select(-1);setG({title:raw.title,steps,source:String(raw.source??''),materials:String(raw.materials??''),pos:0});setMsg('Recipe opened. Save it to your library.')})}}/></label></div></section>
 {g.steps.length>0&&<section><small>Current step</small>{g.branchFrom&&<p>Variant of recipe “{g.branchFrom.title}” from step {g.branchFrom.step}</p>}<h2>{g.steps[g.pos]}</h2>{videoId&&seconds!==null&&<div className="actions"><button onClick={()=>guard(()=>call<void>("open_craft_video",{videoId,seconds}))}>Video at this step <UiIcon name="external" size={14}/></button></div>}<select aria-label="Go to step" value={g.pos} onChange={e=>guard(()=>save({...g,pos:Number(e.target.value)}))}>{g.steps.map((_,i)=><option value={i} key={i}>Step {i+1} / {g.steps.length}</option>)}</select> <button disabled={g.pos>=g.steps.length-1} onClick={()=>guard(()=>save({...g,pos:g.pos+1}))}>Next</button> <button disabled={selected<0} onClick={branch}>Create a variant from this step</button> {recipeStep&&<button onClick={()=>{setCraftJump({...recipeStep});setCraftTab('sim')}}>Open this state in the simulator</button>}</section>}</>}
 </>:<>
 <nav className="market-views rx-tabs" aria-label="Regex">{views.map(item=><button key={item.id} type="button" aria-pressed={item.id===view} onClick={()=>setView(item.id)}><CurrencyIcon id={item.icon} size={20}/>{item.label}{item.id==='saved'&&<small>{regex.library.entries.length}</small>}</button>)}</nav>
 {regex.error&&<p role="alert">{regex.error}</p>}
 {view==='build'&&<AtlasCatalog key={builderKind} initial={builderKind} onUse={useSearch}/>}
 {view==='saved'&&<section><RegexEditor library={regex.library} update={regex.update} draft={regexDraft} setDraft={setRegexDraft} inputRef={searchInput}
   onBuild={kind=>{setBuilderKind(kind);setView('build')}}/>
 {regexDraft.query&&<StashRegexCheck query={regexDraft.query}/>}</section>}
 {view==='keys'&&<section><RegexSettings library={regex.library} update={regex.update} bindings={bindings} onBindings={onBindings}/></section>}</>}</>
}
export function Notes(){
 const [note,setNote]=useState(''),[msg,setMsg]=useState('');
 const [legacy,setLegacy]=useState<Record<string,string>>({}),[entry,setEntry]=useState('');
 useEffect(()=>{void (async()=>{setNote(await read('notes',''));setLegacy(await read('legacy-files',{}))})().catch(e=>setMsg(String(e)))},[]);
 return <>{msg&&<p role="status">{msg}</p>}<Checklist/><section><div className="ui-card-head"><h2>Notes</h2><button className="primary" onClick={()=>{setMsg('');write('notes',note).then(()=>setMsg('Note saved')).catch(e=>setMsg(String(e)))}}><UiIcon name="check" size={15}/>Save</button></div><textarea rows={8} placeholder="Anything you want to remember: trade contacts, prices, goals…" value={note} onChange={e=>setNote(e.target.value)}/></section>
 {Object.keys(legacy).length>0&&<details className="ui-card"><summary><b>Previous version archive</b> <small>{Object.keys(legacy).length} entries</small></summary><select value={entry} onChange={e=>setEntry(e.target.value)}><option value="">Pick an entry</option>{Object.keys(legacy).map(k=><option key={k}>{k}</option>)}</select>{entry?<pre>{legacy[entry]}</pre>:<EmptyState title="Pick an entry to read it"/>}</details>}</>
}
export function Items({host,token,preview}:{host:string;token:string;preview?:{raw:string}}){
 const [raw,setRaw]=useState(preview?.raw??''),[pin,setPin]=useState(''),[recent,setRecent]=useState<string[]>([]),[msg,setMsg]=useState('');
 useEffect(()=>{if(preview)setRaw(preview.raw)},[preview]);
 useEffect(()=>{read<string[]>('item-history',[]).then(setRecent).catch(e=>setMsg(String(e)))},[]);
 function card(input:string){
   const sections=input.trim().split(/\r?\n-{4,}\r?\n/);
   const header=sections[0].split(/\r?\n/);const parsed=parseItemPreview(input);return <article><small>{header.filter(s=>s.includes(':')).join('　')}</small><h2>{parsed&&<CurrencyIcon id={parsed.name} fallbackId={parsed.base} size={50}/>} {header.filter(s=>!s.includes(':')).join(' · ')}</h2>
   {sections.slice(1).map((s,i)=><pre key={i}>{s}</pre>)}</article>
 }
 return <><section><h2 className="ui-row">Compare an item with your gear<Help>Hover an item in game, press Ctrl+C and paste it here. Pick a slot in the PoB2 panel below (or import a build there) to see what changes. Pin an item to compare two of them side by side.</Help></h2><textarea rows={5} placeholder="Ctrl+C an item in game, paste it here" value={raw} onChange={e=>setRaw(e.target.value)}/><div className="actions"><button className="primary" disabled={!raw.trim()} onClick={()=>setPin(raw)}>Pin for comparison</button>
 <button disabled={!raw.trim()} onClick={()=>{const next=[raw,...recent.filter(x=>x!==raw)].slice(0,10);write('item-history',next).then(()=>setRecent(next)).catch(e=>setMsg(String(e)))}}>Add to history</button></div>{msg&&<p className="ui-notice ui-notice-negative" role="alert">{msg}</p>}</section><PobGearPanel candidate={raw}/><TradeSearch raw={raw}/><Stash host={host} token={token}/><Appraisal host={host} token={token} raw={raw}/><div className="marketgrid">{raw.trim()&&card(raw)}{pin&&card(pin)}</div>{pin&&raw.trim()&&<ItemComparison baseline={pin} candidate={raw}/>}{recent.length>0&&<section><h2>History</h2><div className="ui-row">{recent.map((r,i)=>{const p=parseItemPreview(r);const name=r.split(/\r?\n/).filter(l=>!l.includes(':'))[0]||'Item';return <button key={i} onClick={()=>setRaw(r)}>{p&&<CurrencyIcon id={p.name} fallbackId={p.base} size={20}/>}{name}</button>})}</div></section>}</>
}
