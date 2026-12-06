import React,{useState} from 'react';
import {buildSearchQuery,searchLimit} from '../shared/searchQuery';

export function SearchBuilder({onUse}:{onUse:(query:string)=>void}){
 const [wanted,setWanted]=useState('');
 const [avoided,setAvoided]=useState('');
 const [mode,setMode]=useState<'any'|'all'>('any');
 const [sample,setSample]=useState('');
 const [message,setMessage]=useState('');
 let result: ReturnType<typeof buildSearchQuery>|undefined;
 let error='';
 try {result=buildSearchQuery(wanted,avoided,mode)} catch (e) {error=(e as Error).message}
 const query=result?.output??'';
 const valid=!!query&&query.length<=searchLimit;
 return <>
  <div className="rx-step">
   <div className="rx-step-head"><span className="rx-step-n">2</span><h3>Фразы</h3><small>Пиши так, как текст выглядит в игре (английский клиент), по одной фразе на строку</small></div>
   <div className="fields">
    <label>Подсветить, если есть<textarea rows={4} value={wanted} onChange={e=>setWanted(e.target.value)} placeholder={'movement speed\nto maximum life'}/></label>
    <label>Не подсвечивать, если есть<textarea rows={4} value={avoided} onChange={e=>setAvoided(e.target.value)} placeholder="corrupted"/></label>
   </div>
   <div className="segmented" role="group" aria-label="Как совмещать фразы">
    <button type="button" className="seg" aria-pressed={mode==='any'} onClick={()=>setMode('any')}>Хватит любой фразы</button>
    <button type="button" className="seg" aria-pressed={mode==='all'} onClick={()=>setMode('all')}>Нужны все фразы</button>
   </div>
   <details className="rx-sample"><summary>Проверить на тексте предмета</summary>
    <textarea rows={4} value={sample} onChange={e=>setSample(e.target.value)} placeholder="Скопируй предмет в игре (Ctrl+C) и вставь сюда"/>
    {valid&&sample.trim()&&<p role="status" className={result!.matches(sample)?'delta-pos':'delta-neg'}>{result!.matches(sample)?'✓ Предмет подсветится':'✗ Предмет не подсветится'}</p>}
   </details>
  </div>
  <div className="rx-result" aria-live="polite">
   <div className="rx-result-main">
    <code className={query ? '' : 'rx-placeholder'}>{query || 'Впиши фразы — здесь появится строка для поиска'}</code>
    <span className={query.length>searchLimit?'rx-count over':'rx-count'}>{query.length}/{searchLimit}</span>
    <button type="button" disabled={!valid} onClick={()=>{navigator.clipboard.writeText(query).then(()=>setMessage('Скопировано — вставь в поиск в игре (Ctrl+F)')).catch(e=>setMessage(String(e)))}}>Копировать</button>
    <button type="button" className="primary" disabled={!valid} onClick={()=>onUse(query)}>Сохранить в мои regex</button>
   </div>
   {error&&<small role="alert">{error}</small>}
   {query.length>searchLimit&&<small role="alert" className="atlas-limit-over">Сократи фразы или убери лишние условия.</small>}
   {message&&<small role="status">{message}</small>}
  </div>
 </>;
}
