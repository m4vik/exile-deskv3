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
 const views=[{id:'saved',label:'Мои regex',icon:'gold'},{id:'build',label:'Собрать regex',icon:'alchemy'},{id:'keys',label:'Клавиши в игре',icon:'divine'}] as const;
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
   if(!guide.title.trim()||!guide.steps.some(s=>s.trim()))throw Error('Нужны название и хотя бы один шаг');
   const items=[...guides];const i=selected>=0?selected:items.length;items[i]=guide;await write('guides',items);setGuides(items);setG(guide);select(i);setMsg('Сохранено');
 }
 function branch(){
  select(-1);setG({...g,title:g.title+" — вариант",branchFrom:{title:g.title,step:g.pos+1}});setMsg("Вариант открыт. Нажми «Сохранить», чтобы добавить отдельный рецепт.");
 }
 const videoId=youtubeVideoId(g.source),seconds=craftTimestamp(g.steps[g.pos]??'');
 const savedGuide=guides[selected];
 const stepText=savedGuide?.steps[g.pos];
 const recipeStep=savedGuide&&stepText?.trim() ? {title:savedGuide.title,position:g.pos,text:stepText} : undefined;
 return <>{msg&&<p role="status">{msg}</p>}{craft?<>
 <div className="market-views" role="tablist" aria-label="Разделы крафта">
   <button type="button" aria-pressed={craftTab==='ready'} onClick={()=>setCraftTab('ready')}><CurrencyIcon id="Gold Ring" size={20}/> Готовые крафты</button>
   <button type="button" aria-pressed={craftTab==='sim'} onClick={()=>setCraftTab('sim')}>
     <CurrencyIcon id="regal" size={20}/> Тренировка
   </button>
   <button type="button" aria-pressed={craftTab==='budget'} onClick={()=>setCraftTab('budget')}>
     <CurrencyIcon id="divine" size={20}/> Список покупок
   </button>
   <button type="button" aria-pressed={craftTab==='recipes'} onClick={()=>setCraftTab('recipes')}>
     <CurrencyIcon id="alchemy" size={20}/> Мои рецепты{guides.length?` (${guides.length})`:''}
   </button>
   <button type="button" aria-pressed={craftTab==='items'} onClick={()=>setCraftTab('items')}>
     <CurrencyIcon id="mirror" size={20}/> Сравнение и сундук
   </button>
 </div>
 {craftTab==='ready'&&<ReadyCrafts onBudget={(title,items)=>{setRecipeBudget({title,rows:items.map(item=>({...item,id:crypto.randomUUID(),price:null}))});setCraftTab('budget')}}/>}
 {craftTab==='sim'&&<CraftSimulator recipe={recipeStep} jump={craftJump}/>}
 {craftTab==='budget'&&<>{recipeBudget&&<div className="actions"><button onClick={()=>setRecipeBudget(undefined)}>Мой список покупок</button></div>}<CraftBudget host={host} token={token} key={selected+":"+String(g.branchFrom?.step??0)} title={recipeBudget?.title} rows={recipeBudget?.rows??g.budget??[]} onChange={budget=>recipeBudget?setRecipeBudget({...recipeBudget,rows:budget}):setG({...g,budget})}/></>}
 {craftTab==='items'&&<Items host={host} token={token} preview={preview}/>}
 {craftTab==='recipes'&&<><section><div className="sectionhead"><h2>Мои рецепты</h2><button onClick={()=>{select(-1);setG(blank())}}>Новый рецепт</button></div>
 <select value={selected} onChange={e=>{const i=Number(e.target.value);select(i);setG(i<0?blank():guides[i])}}><option value="-1">Новый рецепт</option>{guides.map((v,i)=><option key={i} value={i}>{v.title}</option>)}</select>
 <label>Название<input value={g.title} onChange={e=>setG({...g,title:e.target.value})}/></label><label>Источник<input value={g.source} onChange={e=>setG({...g,source:e.target.value})}/></label><label>Материалы<textarea value={g.materials} onChange={e=>setG({...g,materials:e.target.value})}/></label>
 <label>Шаги · по одному на строку, таймкод в начале строки, например 02:35<textarea rows={5} value={g.steps.join('\n')} onChange={e=>setG({...g,steps:e.target.value.split('\n'),pos:0})}/></label><div className="actions"><button className="primary" onClick={()=>guard(()=>save(g))}>Сохранить</button>
 <label className="file">Импорт JSON<input type="file" accept=".json" onChange={e=>{const file=e.target.files?.[0];if(!file)return;guard(async()=>{const raw=JSON.parse(await file.text());if(typeof raw.title!=='string'||!Array.isArray(raw.steps)||!raw.steps.length)throw Error('Неверный формат рецепта');
 const steps=raw.steps.map((s:unknown)=>{if(typeof s==='string')return s;if(s&&typeof s==='object'&&'text' in s&&typeof s.text==='string')return importedStep(s.text,'time' in s?s.time:undefined);throw Error('Неверный шаг')});select(-1);setG({title:raw.title,steps,source:String(raw.source??''),materials:String(raw.materials??''),pos:0});setMsg('Рецепт открыт. Сохрани его в библиотеку.')})}}/></label></div></section>
 {g.steps.length>0&&<section><small>Текущий шаг</small>{g.branchFrom&&<p>Вариант рецепта «{g.branchFrom.title}» с шага {g.branchFrom.step}</p>}<h2>{g.steps[g.pos]}</h2>{videoId&&seconds!==null&&<div className="actions"><button onClick={()=>guard(()=>call<void>("open_craft_video",{videoId,seconds}))}>Открыть видео на этом шаге ↗</button></div>}<select aria-label="Перейти к шагу" value={g.pos} onChange={e=>guard(()=>save({...g,pos:Number(e.target.value)}))}>{g.steps.map((_,i)=><option value={i} key={i}>Шаг {i+1} / {g.steps.length}</option>)}</select> <button disabled={g.pos>=g.steps.length-1} onClick={()=>guard(()=>save({...g,pos:g.pos+1}))}>Далее</button> <button disabled={selected<0} onClick={branch}>Создать вариант с этого шага</button> {recipeStep&&<button onClick={()=>{setCraftJump({...recipeStep});setCraftTab('sim')}}>Открыть состояние в симуляторе</button>}</section>}</>}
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
 return <>{msg&&<p role="status">{msg}</p>}<Checklist/><section><h2>Заметки</h2><textarea rows={5} value={note} onChange={e=>setNote(e.target.value)}/><button onClick={()=>{setMsg('');write('notes',note).then(()=>setMsg('Заметка сохранена')).catch(e=>setMsg(String(e)))}}>Сохранить заметку</button></section>
 {Object.keys(legacy).length>0&&<section><h2>Архив прежней версии</h2><select value={entry} onChange={e=>setEntry(e.target.value)}><option value="">Выбери запись</option>{Object.keys(legacy).map(k=><option key={k}>{k}</option>)}</select><pre>{legacy[entry]}</pre></section>}</>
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
 return <><section><h2>Сравнить предмет с экипировкой</h2><p>Наведи курсор на предмет в игре, нажми Ctrl+C и вставь текст ниже. Выбери слот в панели PoB2 или импортируй туда сборку.</p><textarea rows={5} placeholder="Скопируй предмет в игре и вставь сюда" value={raw} onChange={e=>setRaw(e.target.value)}/><div className="actions"><button disabled={!raw.trim()} onClick={()=>setPin(raw)}>Закрепить для сравнения</button>
 <button disabled={!raw.trim()} onClick={()=>{const next=[raw,...recent.filter(x=>x!==raw)].slice(0,10);write('item-history',next).then(()=>setRecent(next)).catch(e=>setMsg(String(e)))}}>В историю</button></div>{msg}</section><PobGearPanel candidate={raw}/><TradeSearch raw={raw}/><Stash host={host} token={token}/><Appraisal host={host} token={token} raw={raw}/><div className="marketgrid">{raw.trim()&&card(raw)}{pin&&card(pin)}</div>{pin&&raw.trim()&&<ItemComparison baseline={pin} candidate={raw}/>}{recent.length>0&&<section><h2>История</h2>{recent.map((r,i)=><button key={i} onClick={()=>setRaw(r)}>{r.split(/\r?\n/).filter(l=>!l.includes(':'))[0]||'Предмет'}</button>)}</section>}</>
}
