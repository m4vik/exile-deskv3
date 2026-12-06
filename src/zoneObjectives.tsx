import {useEffect,useState} from 'react';
import objectives from '../shared/campaignObjectives.json';
import {zoneMatches} from '../shared/campaignZoneMatch';
import {read,write} from './native';

function Objective({entry}:{entry:typeof objectives[number]}) {
  const [done,setDone]=useState(false);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState('');
  const key='campaign-objective:'+entry.id;
  useEffect(()=>{
    let live=true;
    void read(key,false).then(value=>{if(live){setDone(value);setReady(true);}}).catch(e=>setError(String(e)));
    return ()=>{live=false;};
  },[key]);
  return <li><label><input type="checkbox" checked={done} disabled={!ready} onChange={async event=>{
    const checked=event.target.checked;setReady(false);
    try {await write(key,checked);setDone(checked);} catch(e){setError(String(e));} finally{setReady(true);}
  }}/>{entry.description}</label>{entry.reward && <strong>{entry.reward}</strong>}{entry.hint && <small>{entry.hint}</small>}
  {error && <small role="alert">{error}</small>}</li>;
}

export function ZoneObjectives({zone}:{zone:string}) {
  const [open,setOpen]=useState(false);
  const rows=objectives.filter(entry=>zoneMatches(zone,entry.zone));
  if(!rows.length)return null;
  return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>Zone objectives · {rows.length}</summary>
    <small>MultiTool · Wex · campaign-route-poe2 v2.0</small>
    {open && <ul>{rows.map(entry=><Objective key={entry.id} entry={entry}/>)}</ul>}</details>;
}
