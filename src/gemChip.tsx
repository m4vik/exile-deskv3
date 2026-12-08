import React from 'react';
import {CurrencyIcon} from './currencyArt';
import cachedArt from './gemArt.json';
import type {GemAction, GemStep} from '../shared/gemProgress';
import {campaignGemHighlights, gemActionTitle} from '../shared/gemCampaign';
import type {BuildGemPlan} from '../shared/guide/schema';
export function Gem({name}:{name:string}){return <span className="gem-chip">{name in cachedArt ? <img alt="" width="21" height="21" src={cachedArt[name as keyof typeof cachedArt]}/> : <CurrencyIcon id={name} size={21}/>}{name}</span>}

/** Icon-only gem chip; the name lives in the tooltip. Gems without art fall back to a text chip. */
export function GemIcon({action, tone}: {action: GemAction; tone: 'now' | 'next'}) {
  const title = gemActionTitle(action);
  const art = cachedArt as Record<string, string>;
  const cls = 'gem-icon-' + tone;
  if (action.gem in art) {
    return <span className={'gem-icon ' + cls} role="img" aria-label={title} title={title}><img alt="" width="22" height="22" src={art[action.gem]}/></span>;
  }
  // Every gem has its picture in the item catalog; the cached art only covers the starters' gems.
  return <span className={'gem-icon ' + cls} role="img" aria-label={title} title={title}><CurrencyIcon id={action.gem} size={22}/></span>;
}

/** Band/HUD row: gems to take at the current step (highlighted) plus the next unlock, as icons. */
export function CampaignGemRow({steps, index, plan}: {steps: GemStep[]; index: number; plan?: BuildGemPlan}) {
  const {unlocking, next} = campaignGemHighlights(steps, index, plan);
  if (!unlocking.length && !next) return null;
  return <div className="gem-icon-row" aria-label="Campaign gems">
    {unlocking.map((action, i) => <GemIcon key={'now-' + i} action={action} tone="now"/>)}
    {next && <span className="gem-icon-next">
      <small>Next · {next.zone}</small>
      {next.actions.slice(0, 4).map((action, i) => <GemIcon key={'next-' + i} action={action} tone="next"/>)}
    </span>}
  </div>;
}
