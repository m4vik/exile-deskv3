import {RandomGemPlan} from './randomGemPlan';
import {BuildLinks, buildLinksFor, useShownBuild} from './buildNow';
import React from 'react';
import {splitCampaignHint} from '../shared/campaignStarters';
import {starterPicked, useGuideState} from './guideStore';
import {gemProgress,type GemAction} from '../shared/gemProgress';
import {actionReadiness} from '../shared/guide/position';
import {Gem} from './gemChip';
import {FULL_ROUTE, useCampaignPosition} from './campaignPosition';
import type {Run} from './native';
import './gemHud.css';

function Chain({a,level}:{a:GemAction;level?:number|null}){const needs=actionReadiness(a,level).needs;return <div className="gem-chain"><small>{a.source}{a.replace && ' · replaces '+a.replace}{needs ? ' · needs level '+needs : ''}</small><div>
 {a.from ? <Gem name={a.from}/> : <span className="gem-chip"><img width="22" height="22" alt="" src={'/icons/uncut-'+(a.kind??'Skill')+'.png'}/>{a.kind??'Skill'}{a.level && ' '+a.level}</span>}
 <i>→</i><Gem name={a.gem}/>{a.target && <><i>→</i><Gem name={a.target}/></>}</div></div>}

/**
 * The gem progress the HUD shows, at the shared campaign position (running timer, else Client.txt).
 * The active build's gem plan drives it; built-in starters carry theirs as a build too.
 */
function useGemProgress(run?:Run,zone?:string){
 const build=useShownBuild();
 const plan=build?.gemPlan;
 const steps=run?.steps.length?run.steps:FULL_ROUTE;
 const {position,start}=useCampaignPosition({steps,run,observed:zone});
 const index=position?.stepIndex??0;
 return {progress:gemProgress(steps,index,plan,start),build,position,steps};
}

export function SkillPlan({run,zone}:{run?:Run;zone?:string}) {
 const {progress:{links,active,drops},build,position}=useGemProgress(run,zone);
 const act=position?.act;
 // Without route progress to add up (no gem plan), the build's links for the act still show.
 const buildSkills=!links.size ? buildLinksFor(build,act) : null;
 const label=build?.gemPlan ? 'Build plan' : buildSkills ? 'Build loadout' : 'Route plan';
 return <div className="skill-board"><div className="current-links"><div className="hudtop"><b>CURRENT LINKS</b><span>{label}</span></div>
  {links.size ? <div className="drop-links">{Array.from(links,([skill,supports])=><div className="gem-link" key={skill}><Gem name={skill}/>{Array.from(supports,s=><Gem key={s} name={s}/>)}</div>)}</div>
   : buildSkills ? <BuildLinks skills={buildSkills}/>
   : <small>Pick a build on the Builds tab, or apply PoB2 gems to your route.</small>}</div>
  {active && act && !run?.finished && <RandomGemPlan key={(build?.id ?? run?.build ?? '')+':'+act} build={build?.id ?? run?.build ?? ''} starter="" plan={drops} act={act}/>}</div>
}

export function HudStepHint({hint,run,zone}: {hint?: string;run?:Run;zone?:string}) {
 const guide=useGuideState();
 const starterOn=starterPicked(guide);
 const {progress:{now},position,steps}=useGemProgress(run,zone);
 if (!hint) return null;
 const {instruction,starter,build}=splitCampaignHint(hint);
 const pob=!!steps[position?.stepIndex??-1]?.pobActions?.length;
 return <>{instruction && <div className="muted">{instruction}</div>}{now.map((a,i)=><Chain key={i} a={a} level={position?.level}/>)}{starterOn && starter && !now.length && <div className="hud-build">{starter}</div>}{build && !pob && <div className="hud-build">{build}</div>}</>
}
