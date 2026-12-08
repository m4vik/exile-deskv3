import {RandomGemPlan} from './randomGemPlan';
import {tagStepActs} from '../shared/campaignTracker';
import {actOfZone} from '../shared/characterHelp';
import {BuildLinks, buildLinksFor, useShownBuild} from './buildNow';
import React from 'react';
import {splitCampaignHint} from '../shared/campaignStarters';
import {withoutStarterHints} from '../shared/starterGate';
import {starterPicked, useGuideState} from './guideStore';
import {gemProgress,type GemAction} from '../shared/gemProgress';
import {Gem} from './gemChip';
import type {Run} from './native';
import './gemHud.css';

function Chain({a}:{a:GemAction}){return <div className="gem-chain"><small>{a.source}{a.replace && ' · replaces '+a.replace}</small><div>
 {a.from ? <Gem name={a.from}/> : <span className="gem-chip"><img width="22" height="22" alt="" src={'/icons/uncut-'+(a.kind??'Skill')+'.png'}/>{a.kind??'Skill'}{a.level && ' '+a.level}</span>}
 <i>→</i><Gem name={a.gem}/>{a.target && <><i>→</i><Gem name={a.target}/></>}</div></div>}

/**
 * The gem progress the HUD shows. A build with a gem plan drives it (any build, same as the starters);
 * otherwise the route's starter data does, and only when a starter is picked on the Builds tab.
 */
function useGemProgress(run?:Run){
 const guide=useGuideState();
 const build=useShownBuild();
 const plan=build?.gemPlan;
 const starterOn=starterPicked(guide);
 const steps=plan||starterOn?run?.steps??[]:withoutStarterHints(run?.steps??[]);
 return {progress:gemProgress(steps,run?.times.length??0,plan),build,starterOn};
}

export function SkillPlan({run,zone}:{run?:Run;zone?:string}) {
 const {progress:{links,active,starter,drops},build}=useGemProgress(run);
 const act=run ? tagStepActs(run.steps)[run.times.length] : zone ? actOfZone(zone) : undefined;
 // Without route progress to add up (no gem plan, or no run), the build's links for the act still show.
 const buildSkills=!links.size ? buildLinksFor(build,act) : null;
 const label=build?.gemPlan ? 'Build plan' : buildSkills ? 'Build loadout' : 'Route plan';
 return <div className="skill-board"><div className="current-links"><div className="hudtop"><b>CURRENT LINKS</b><span>{label}</span></div>
  {links.size ? <div className="drop-links">{Array.from(links,([skill,supports])=><div className="gem-link" key={skill}><Gem name={skill}/>{Array.from(supports,s=><Gem key={s} name={s}/>)}</div>)}</div>
   : buildSkills ? <BuildLinks skills={buildSkills}/>
   : <small>Pick a build on the Builds tab, or apply PoB2 gems to your route.</small>}</div>
  {active && run && act && !run.finished && <RandomGemPlan key={(build?.id ?? run.build)+':'+act} build={build?.id ?? run.build} starter={starter} plan={drops} act={act}/>}</div>
}

export function HudStepHint({hint,run}: {hint?: string;run?:Run}) {
 const {progress:{now},starterOn}=useGemProgress(run);
 if (!hint) return null;
 const {instruction,starter,build}=splitCampaignHint(hint);
 return <>{instruction && <div className="muted">{instruction}</div>}{now.map((a,i)=><Chain key={i} a={a}/>)}{starterOn && starter && !now.length && <div className="hud-build">{starter}</div>}{build && !run?.steps[run.times.length]?.pobActions?.length && <div className="hud-build">{build}</div>}</>
}
