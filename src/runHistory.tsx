import {clock,type Run} from './native';
import {exportReference,sameRoute,segments} from './reference';
import {CampaignLocations, previousLocationRun} from './campaignLocations';

function time(ms:number){return clock(ms)+'.'+String(Math.floor(ms/10)%100).padStart(2,'0')}
export function RunHistory({history,reference,onPractice}:{history:Run[];reference:Run|null;onPractice?:(run:Run,index:number)=>void}){
 return <section><h2>История тренировок</h2>{!history.length&&<p>Здесь появятся завершённые попытки.</p>}
 {history.map((run,index)=>{
  const compatible=(other:Run)=>other.build===run.build&&sameRoute(other.steps,run.steps);
  const external=reference&&compatible(reference)?reference:null;
  const previous=history.slice(index+1).filter(compatible).reduce<Run|null>((best,r)=>!best||r.elapsed<best.elapsed?r:best,null);
  const target=external??previous;
  return <details key={index}><summary>{run.build}　·　{time(run.elapsed)}</summary>
   <p>{external?'Сравнение с импортированным эталоном':previous?'Сравнение с лучшей предыдущей попыткой':'Первая попытка на этом маршруте'}</p>
   <table><thead><tr><th>Этап</th><th>Сегмент</th><th>Общее время</th><th>Разница сегмента</th><th></th></tr></thead><tbody>
   {segments(run.times,target?.times).map((s,i)=><tr key={i}><td>{run.steps[i].name}</td><td>{time(s.duration)}</td><td>{time(s.end)}</td><td>{s.delta===null?'—':(s.delta<0?'−':'+')+time(Math.abs(s.delta))}</td><td><button disabled={!onPractice} onClick={()=>onPractice?.(run,i)}>Тренировать</button></td></tr>)}
   </tbody></table>
   {!!run.locationTimes?.length && <CampaignLocations run={run} previous={previousLocationRun(run, history.slice(index + 1))}/>}
   <button onClick={()=>exportReference(run)}>Экспорт сплитов</button></details>
 })}</section>
}
