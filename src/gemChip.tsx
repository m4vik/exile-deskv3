import React from 'react';
import {CurrencyIcon} from './currencyArt';
import cachedArt from './gemArt.json';
import type {GemAction, GemStep} from '../shared/gemProgress';
import {campaignGemHighlights, gemActionTitle, type ShownGemAction} from '../shared/gemCampaign';
import type {BuildGemPlan} from '../shared/guide/schema';
import './gemHud.css';
export function Gem({name}:{name:string}){return <span className="gem-chip">{name in cachedArt ? <img alt="" width="21" height="21" src={cachedArt[name as keyof typeof cachedArt]}/> : <CurrencyIcon id={name} size={21}/>}{name}</span>}

/** The gem's picture: cached art first, the item catalog otherwise (it has every gem). */
export function GemArt({name, size = 22}: {name: string; size?: number}) {
  const art = cachedArt as Record<string, string>;
  return name in art ? <img alt="" width={size} height={size} src={art[name]}/> : <CurrencyIcon id={name} size={size}/>;
}

/** Short second line for a gem action: where it goes and what it replaces. */
function actionDetail(action: GemAction): string {
  const parts: string[] = [];
  if (action.level) parts.push('Lv ' + action.level);
  if (action.from && action.target) parts.push(action.from + ' → ' + action.target);
  else if (action.target) parts.push('→ ' + action.target);
  if (action.replace) parts.push('replaces ' + action.replace);
  return parts.join(' · ');
}

/**
 * Gem chip with its picture and name, so nobody has to hover to read it. A short line under the name says
 * where it goes; the full source stays in the tooltip. `readiness` flags a gem the character cannot use yet.
 */
export function GemIcon({action, tone, readiness, levelNeeded}: {
  action: GemAction; tone: 'now' | 'next'; readiness?: 'ready' | 'needs-level'; levelNeeded?: number;
}) {
  const title = gemActionTitle(action) + (readiness === 'needs-level' && levelNeeded ? ` · needs character level ${levelNeeded}` : '');
  const detail = actionDetail(action);
  return <span className={'gem-icon gem-icon-' + tone + (readiness === 'needs-level' ? ' gem-icon-blocked' : '')} role="img" aria-label={title} title={title}>
    <span className="gem-icon-art"><GemArt name={action.gem}/></span>
    <span className="gem-icon-text">
      <b>{action.gem}</b>
      {detail && <small>{detail}</small>}
    </span>
    {readiness === 'needs-level' && levelNeeded ? <em className="gem-icon-lv">Lv {levelNeeded}</em> : null}
  </span>;
}

/** Band/HUD row: gems to take at the current step (highlighted) plus the next unlock, as icon + name chips. */
export function CampaignGemRow({steps, index, plan, start, level}: {steps: GemStep[]; index: number; plan?: BuildGemPlan; start?: string; level?: number | null}) {
  const {unlocking, next} = campaignGemHighlights(steps, index, plan, {start, level});
  if (!unlocking.length && !next) return null;
  const flag = (action: ShownGemAction) => action.needsLevel ? {readiness: 'needs-level' as const, levelNeeded: action.needsLevel} : {};
  return <div className="gem-icon-row" aria-label="Campaign gems">
    {unlocking.length > 0 && <span className="gem-icon-group">
      <small>Take now</small>
      {unlocking.map((action, i) => <GemIcon key={'now-' + i} action={action} tone="now" {...flag(action)}/>)}
    </span>}
    {next && <span className="gem-icon-group gem-icon-group-next">
      <small>Next · {next.zone}</small>
      {next.actions.slice(0, 4).map((action, i) => <GemIcon key={'next-' + i} action={action} tone="next" {...flag(action)}/>)}
    </span>}
  </div>;
}
