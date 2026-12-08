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
 {a.from ? <Gem name={a.from}/> : <span className="gem-chip"><img width="22" height="22" alt="" src={'/icons/uncut-'+a.kind+'.png'}/>{a.kind}{a.level && ' '+a.level}</span>}
 <i>→</i><Gem name={a.gem}/>{a.target && <><i>→</i><Gem name={a.target}/></>}</div></div>}
export function SkillPlan({run,zone}:{run?:Run;zone?:string}) {
 const starterOn=starterPicked(useGuideState());
 const {links,active,starter}=gemProgress(starterOn?run?.steps??[]:withoutStarterHints(run?.steps??[]),run?.times.length??0);
 const act=run ? tagStepActs(run.steps)[run.times.length] : zone ? actOfZone(zone) : undefined;
 // The active build's own links for this act take the place of the route's gem plan when it has a variant for the act.
 const buildSkills=buildLinksFor(useShownBuild(),act);
 return <div className="skill-board"><div className="current-links"><div className="hudtop"><b>CURRENT LINKS</b><span>{buildSkills ? 'Build plan' : 'Route plan'}</span></div>{buildSkills ? <BuildLinks skills={buildSkills}/> : links.size ? <div className="drop-links">{Array.from(links,([skill,supports])=><div className="gem-link" key={skill}><Gem name={skill}/>{Array.from(supports,s=><Gem key={s} name={s}/>)}</div>)}</div> : <small>Apply a starter or PoB2 gems to your route.</small>}</div>{active && run && act && !run.finished && <RandomGemPlan key={run.build+':'+act} build={run.build} starter={starter} act={act}/>}</div>
}
export function HudStepHint({hint,run}: {hint?: string;run?:Run}) {
 const starterOn=starterPicked(useGuideState());
 if (!hint) return null;
 const {instruction,starter,build}=splitCampaignHint(hint);
 const {now}=gemProgress(starterOn?run?.steps??[]:withoutStarterHints(run?.steps??[]),run?.times.length??0);
 return <>{instruction && <div className="muted">{instruction}</div>}{now.map((a,i)=><Chain key={i} a={a}/>)}{starterOn && starter && !now.length && <div className="hud-build">{starter}</div>}{build && !run?.steps[run.times.length]?.pobActions?.length && <div className="hud-build">{build}</div>}</>
}
