import {zoneMatches} from '../shared/campaignZoneMatch';
import {buildZoneNotes, loadoutForAct} from '../shared/guide/resolve';
import type {BuildGuide, BuildSkill} from '../shared/guide/schema';
import {Gem} from './gemChip';
import {useGuideData, useGuideState} from './guideStore';
import {HintText, HintTooltipLayer} from './hintText';
import './buildNow.css';

/** The active build, unless the player turned its layer off on the Features tab. */
export function useShownBuild(): BuildGuide | null {
  const guide = useGuideState();
  return guide.settings.showBuildLayer ? guide.active : null;
}

/**
 * The build's own lines for one zone (gems to pick up or socket, build notes, bosses). They sit under
 * the generic route lines, never replace them. Renders nothing without an active build or lines here.
 */
export function BuildZoneLines({zone, build}: {zone?: string; build?: BuildGuide | null}) {
  const guide = useGuideState();
  const data = useGuideData();
  const shown = build === undefined ? (guide.settings.showBuildLayer ? guide.active : null) : build;
  if (!shown || !zone) return null;
  const notes = buildZoneNotes(shown, zone);
  const bosses = (shown.bosses ?? []).filter(boss => boss.zone && zoneMatches(boss.zone, zone));
  const actions = (shown.gemPlan?.points ?? []).filter(point => zoneMatches(point.zone, zone)).flatMap(point => point.actions);
  const lines = [
    ...(notes.gems ?? []).map(text => ({key: 'gem:' + text, text: '◇ ' + text})),
    ...(notes.notes ?? []).map(text => ({key: 'note:' + text, text})),
    ...bosses.map(boss => ({key: 'boss:' + boss.boss, text: `${boss.boss}: ${boss.text}`})),
  ];
  if (!lines.length && !actions.length) return null;
  return <HintTooltipLayer entities={data?.entities ?? {}} modifier={guide.settings.previewModifier}>
    <div className="build-zone" aria-label="Build notes for this zone">
      <small className="build-zone-head">Build · {shown.name}</small>
      {actions.length > 0 && <ul className="build-zone-gems">{actions.map((action, i) => <li key={action.gem + i}>
        <span className="build-zone-chain">
          {action.from && <><Gem name={action.from}/><i>→</i></>}
          <Gem name={action.gem}/>
          {action.target && <><i>→</i><Gem name={action.target}/></>}
        </span>
        <small>{action.source}{action.replace ? ' · replaces ' + action.replace : ''}</small>
      </li>)}</ul>}
      {lines.length > 0 && <ul>{lines.map((line, i) => <li key={line.key + i}><HintText text={line.text}/></li>)}</ul>}
    </div>
  </HintTooltipLayer>;
}

/** Skill links of the build's planner variant for an act, drawn like the route's CURRENT LINKS. */
export function BuildLinks({skills}: {skills: BuildSkill[]}) {
  if (!skills.length) return null;
  return <div className="drop-links build-links">
    {skills.map((skill, i) => <div className="gem-link" key={skill.gem + i}>
      <Gem name={skill.gem}/>
      {skill.supports.map(support => <Gem key={support} name={support}/>)}
    </div>)}
  </div>;
}

/** The build's skill links for an act, or nothing when the build has no variant for that act. */
export function buildLinksFor(build: BuildGuide | null, act: string | undefined) {
  const variant = loadoutForAct(build, act);
  return variant && variant.skills.length ? variant.skills : null;
}
