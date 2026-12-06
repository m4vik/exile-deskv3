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
   <div className="rx-step-head"><span className="rx-step-n">2</span><h3>Phrases</h3><small>Write them as the text appears in game (English client), one phrase per line</small></div>
   <div className="fields">
    <label>Highlight if it has<textarea rows={4} value={wanted} onChange={e=>setWanted(e.target.value)} placeholder={'movement speed\nto maximum life'}/></label>
    <label>Don't highlight if it has<textarea rows={4} value={avoided} onChange={e=>setAvoided(e.target.value)} placeholder="corrupted"/></label>
   </div>
   <div className="segmented" role="group" aria-label="How to combine phrases">
    <button type="button" className="seg" aria-pressed={mode==='any'} onClick={()=>setMode('any')}>Any phrase is enough</button>
    <button type="button" className="seg" aria-pressed={mode==='all'} onClick={()=>setMode('all')}>All phrases required</button>
   </div>
   <details className="rx-sample"><summary>Test on item text</summary>
    <textarea rows={4} value={sample} onChange={e=>setSample(e.target.value)} placeholder="Copy an item in game (Ctrl+C) and paste it here"/>
    {valid&&sample.trim()&&<p role="status" className={result!.matches(sample)?'delta-pos':'delta-neg'}>{result!.matches(sample)?'✓ Item will be highlighted':'✗ Item will not be highlighted'}</p>}
   </details>
  </div>
  <div className="rx-result" aria-live="polite">
   <div className="rx-result-main">
    <code className={query ? '' : 'rx-placeholder'}>{query || 'Enter phrases — the search string appears here'}</code>
    <span className={query.length>searchLimit?'rx-count over':'rx-count'}>{query.length}/{searchLimit}</span>
    <button type="button" disabled={!valid} onClick={()=>{navigator.clipboard.writeText(query).then(()=>setMessage('Copied — paste it into the in-game search (Ctrl+F)')).catch(e=>setMessage(String(e)))}}>Copy</button>
    <button type="button" className="primary" disabled={!valid} onClick={()=>onUse(query)}>Save to my regex</button>
   </div>
   {error&&<small role="alert">{error}</small>}
   {query.length>searchLimit&&<small role="alert" className="atlas-limit-over">Shorten the phrases or remove extra conditions.</small>}
   {message&&<small role="status">{message}</small>}
  </div>
 </>;
}
