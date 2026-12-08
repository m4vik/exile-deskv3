import {useEffect, useState} from 'react';
import {dropIconOf, kindLabels, pickLabels, rewardsAt, tricksAt, type CampaignReward, type CampaignTrick} from '../shared/campaignGuide';
import {ItemIcon} from './ui/components';
import {broadcast, read, subscribe, write} from './native';

export type GuideMode = 'full' | 'speed' | 'off';
const key = 'campaign-guide-mode';
const event = 'campaign-guide-mode-changed';

/** A plain chest, drawn in the frame's colour. */
function ChestGlyph() {
  return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 10v8.5a1.5 1.5 0 0 0 1.5 1.5h15a1.5 1.5 0 0 0 1.5-1.5V10z" fill="none" stroke="currentColor" strokeWidth="1.8"/>
    <path d="M3 10V7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5V10" fill="none" stroke="currentColor" strokeWidth="1.8"/>
    <rect x="10" y="12.5" width="4" height="4" rx="0.6" fill="currentColor"/>
  </svg>;
}

/** The reward's picture: a gem's own icon, the base type or currency it drops, or a plain chest. Items
 *  without a picture show only their kind label. */
function rewardPicture(item:CampaignReward) {
  const gem = item.reward.match(/Uncut (Support|Skill|Spirit) Gem/);
  if (gem) return <img alt="" width="22" height="22" src={"/icons/uncut-"+gem[1]+".png"}/>;
  if (item.kind !== 'chest' && item.kind !== 'item') return null;
  const drop = dropIconOf(item.reward);
  if (drop.type === 'chest') return item.kind === 'chest' ? <ChestGlyph/> : null;
  return <ItemIcon id={drop.name} size={22} link={false}/>;
}

/** The rarity frame of a chest or item reward (its base type or chest). */
function rarityOf(item: CampaignReward) {
  return item.kind === 'chest' || item.kind === 'item' ? dropIconOf(item.reward).rarity : null;
}

/** Shared between the main window and the in-game HUD. */
export function useGuideMode() {
  const [mode, setMode] = useState<GuideMode>('full');
  useEffect(() => {
    let live = true;
    const load = () => void read<GuideMode>(key, 'full').then(value => {if (live) setMode(value);}).catch(() => undefined);
    load();
    const stop = subscribe(event, load);
    return () => {live = false;void stop.then(fn => fn()).catch(() => undefined);};
  }, []);
  const change = (next: GuideMode) => {
    setMode(next);
    void write(key, next).then(() => broadcast(event)).catch(() => undefined);
  };
  return [mode, change] as const;
}

export function RewardChips({items, mode, detailed = false}: {items: CampaignReward[]; mode: GuideMode; detailed?: boolean}) {
  if (mode === 'off' || !items.length) return null;
  return <ul className="reward-list" data-mode={mode} data-detailed={detailed}>
    {items.map(item => <li key={item.zone + item.reward} className="reward" data-pick={item.pick} data-kind={item.kind}
      title={`${item.task}${item.note ? ' · ' + item.note : ''}`}>
      {rewardPicture(item) && <span className="reward-icon" aria-hidden="true" data-rarity={rarityOf(item) ?? undefined}>{rewardPicture(item)}</span>}
      <span className="reward-body">
        <span className="reward-main">
          <span className="reward-tag">{kindLabels[item.kind]}</span>
          {item.detour && <span className="reward-detour">{item.detour} ·</span>}
          <b>{item.reward}</b>
          {mode === 'speed' && <span className="reward-pick">{pickLabels[item.pick].short}</span>}
          {detailed && item.source && <a className="reward-src" href={item.source} target="_blank" rel="noreferrer" title="Source" aria-label="Source">↗</a>}
        </span>
        {detailed && <small>{item.task}{(mode === 'speed' || item.kind === 'league') && item.note ? ' — ' + item.note : ''}</small>}
      </span>
    </li>)}
  </ul>;
}

/** Skips and abuses, marked apart from rewards so they read as "how to move", not "what to get". */
export function TrickList({items, mode, detailed = false}: {items: CampaignTrick[]; mode: GuideMode; detailed?: boolean}) {
  if (mode === 'off' || !items.length) return null;
  return <ul className="trick-list" data-detailed={detailed}>
    {items.map(item => <li key={item.zone + item.title} className="trick" data-type={item.type} title={detailed ? undefined : item.how}>
      <span className="trick-mark">{item.type === 'skip' ? '⚡ Skip' : '➜ Route'}</span>
      <span className="reward-body">
        <span className="reward-main"><b>{item.title}</b>{item.saves && <span className="trick-saves">{item.saves}</span>}</span>
        {detailed && <small>{item.how}</small>}
        {detailed && item.source && <a href={item.source} target="_blank" rel="noreferrer">Source</a>}
        {detailed && item.risk && <small className="trick-risk">⚠ {item.risk}</small>}
      </span>
    </li>)}
  </ul>;
}

export function GuideLegend() {
  return <p className="reward-legend">
    {(['core', 'useful', 'skip', 'auto'] as const).map(pick =>
      <span key={pick} data-pick={pick} title={pickLabels[pick].long}><i aria-hidden="true"/>{pickLabels[pick].short}</span>)}
  </p>;
}

/** Rewards of the area the player is standing in (HUD and current objective). */
export function CampaignRewardHint({zone, detailed = false}: {zone?: string; detailed?: boolean}) {
  const [mode] = useGuideMode();
  if (!zone) return null;
  return <>
    <RewardChips items={detailed ? rewardsAt(zone) : rewardsAt(zone).slice().sort((a,b) => Number(b.pick === "core") - Number(a.pick === "core")).slice(0,1)} mode={mode} detailed={detailed}/>
    {detailed && <TrickList items={tricksAt(zone)} mode={mode} detailed/>}
  </>;
}
