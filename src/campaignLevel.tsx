import {useState,useEffect} from 'react';
import levels from '../shared/campaignAreaLevels.json';
import {zoneMatches} from '../shared/campaignZoneMatch';
import {read,write,subscribe} from './native';

// Monster levels from the PoE2DB Act 1–4 area tables, checked 2026-12-04.
export function CampaignLevel({zone,edit=false}:{zone?:string;edit?:boolean}) {
  const [player,setPlayer] = useState<number|null>(null);
  const [error,setError] = useState('');
  useEffect(() => {
    let live=true;
    const load=()=>read<number|null>('character-level',null).then(n=>{if(live)setPlayer(n);});
    const stop=subscribe('character-level-changed',load);
    void stop.then(load).catch(e=>setError(String(e)));
    return ()=>{live=false;void stop.then(fn=>fn());};
  },[]);
  const area=zone && Object.entries(levels).find(([name])=>zoneMatches(name,zone))?.[1];
  const delta=player && area ? player-area : null;
  return <div className="hud-next-line">
    {edit ? <label>Уровень персонажа <input aria-label="Уровень персонажа" type="number" min={1} max={100} value={player ?? ''}
      onChange={e=>{const n=e.target.value ? Number(e.target.value) : null;
        if(n!==null && (!Number.isInteger(n)||n<1||n>100))return;
        setPlayer(n);void write('character-level',n).catch(e=>setError(String(e)));}}/></label> : player && <span>Персонаж {player}</span>}
    {area && <span>Зона {area}{delta!==null && ' · '+(delta<0?'−':delta>0?'+':'')+Math.abs(delta)}</span>}
    {error && <small role="alert">{error}</small>}
  </div>;
}
