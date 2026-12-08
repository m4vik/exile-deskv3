import {ZoneObjectives} from './zoneObjectives';
import {GuideLegend, RewardChips, TrickList, useGuideMode} from './campaignRewardHint';
import {rewardsAt, rewardsBySteps, stepLocations, tricksAt, tricksBySteps} from '../shared/campaignGuide';
import {groupByLocation} from '../shared/campaignBlocks';
import React, {useMemo, useState} from 'react';
import {
  classifyStepKind,
  summarizeActs,
  tagStepActs,
  type ActId,
  type ActSummary,
} from '../shared/campaignTracker';
import {actFiveSixTemplate} from './actFiveSixRoute';
import {actFourRoute} from './actFourRoute';
import {actOneRoute, displayZone} from './actOneRoute';
import {actThreeRoute} from './actThreeRoute';
import {actTwoRoute} from './actTwoRoute';
import {BuildImport} from './buildImport';
import {BuildProfilePanel} from './buildProfile';
import {starterPicked, useGuideState} from './guideStore';
import {stripStarterHint} from '../shared/starterGate';
import {BuildZoneLines} from './buildNow';
import {startOf} from './campaignPosition';
import {CurrencyIcon} from './currencyArt';
import {StepKindIcon, StepKindLabel} from './gameIcons';
import {HudStepHint} from './hudStepHint';
import {interludeRoute} from './interludeRoute';
import {
  broadcast,
  call,
  clock,
  forestDrill,
  isTauri,
  write,
  type Run,
  type Snapshot,
  type Step,
} from './native';
import {importReference} from './reference';
import {RouteBoard} from './routeBoard';
import {RouteLibrary} from './routes';
import {RunHistory} from './runHistory';
import {actPace, livePace, locationPace, stepPace} from '../shared/campaignPace';
import {locationTotals} from '../shared/campaignLocationTimes';
import {detectStepAct} from '../shared/campaignTracker';
import {sameRoute} from './reference';
import {recordEndingAt, speedrunCheckedAt} from './speedrunRecords';
import {EmptyState, Help} from './ui/components';
import {UiIcon} from './ui/icons';
import './campaign.css';

const earlyActs = [actOneRoute,actTwoRoute,actThreeRoute,actFourRoute];
export const campaignVersions = {
  "0.5.5": {available:true, acts:[...earlyActs,interludeRoute]},
  "1.0-preview": {available:false, acts:[...earlyActs,actFiveSixTemplate]},
} as const;
export const activeCampaignVersion = "0.5.5";
export const FULL_CAMPAIGN_STEPS: Step[] = campaignVersions[activeCampaignVersion].acts.flat();

const ROUTE_PRESETS: Array<{
  id: string;
  label: string;
  subtitle: string;
  build: string;
  icon: string;
  steps: Step[];
}> = [
  {
    id: 'full',
    label: 'Full campaign',
    subtitle: 'Acts 1–4 + Interludes',
    build: 'Campaign to Atlas · 0.5.5',
    icon: 'waystone',
    steps: FULL_CAMPAIGN_STEPS,
  },
  {
    id: 'act1',
    label: 'Act 1',
    subtitle: 'Clearfell → Geonor',
    build: 'Act 1 · full route',
    icon: 'transmute',
    steps: actOneRoute,
  },
  {
    id: 'act2',
    label: 'Act 2',
    subtitle: 'Vastiri → Dreadnought',
    build: 'Act 2 · Vastiri → Dreadnought · 0.5.5',
    icon: 'augment',
    steps: actTwoRoute,
  },
  {
    id: 'act3',
    label: 'Act 3',
    subtitle: 'Ziggurat → Doryani',
    build: 'Act 3 · Sandswept → Doryani · 0.5.5',
    icon: 'regal',
    steps: actThreeRoute,
  },
  {
    id: 'act4',
    label: 'Act 4',
    subtitle: 'Kingsmarch → Tavakai',
    build: 'Act 4 · Kingsmarch → Tavakai · 0.5.5',
    icon: 'exalted',
    steps: actFourRoute,
  },
  {
    id: 'interlude',
    label: 'Interludes',
    subtitle: 'Tavakai → Atlas',
    build: 'Interludes · Tavakai → Atlas · 0.5.5',
    icon: 'divine',
    steps: interludeRoute,
  },
  {
    id: 'drill',
    label: 'Grelwood Drill',
    subtitle: 'Act 1 opening drill',
    build: 'Act 1 · Grelwood drill',
    icon: 'artificers',
    steps: forestDrill,
  },
  {
    id: 'act56',
    label: 'Acts 5–6 (1.0)',
    subtitle: 'Template for release',
    build: 'Acts 5–6 · 1.0 template',
    icon: 'chaos',
    steps: actFiveSixTemplate,
  },
];


function LocationList({zones, target, currentZone, acts, hasComparison}: {
  zones: {zone: string; duration: number}[]; target?: {zone: string; duration: number}[]; currentZone?: string; acts?: ActId; hasComparison: boolean;
}) {
  const rows = locationPace(zones, target, currentZone)
    .filter(row => !acts || detectStepAct({name: '', zone: row.zone, hint: ''}, acts) === acts);
  if (!rows.length) return <EmptyState icon="waystone" title="No location times yet">They appear after the first zone change in Client.txt.</EmptyState>;
  const longest = Math.max(...rows.map(row => row.durationMs));
  return <div className="pace-table" role="table" aria-label="Time per location">
    <div className="pace-row pace-row-head" role="row">
      <span role="columnheader">Location</span>
      <span role="columnheader">This run</span>
      <span role="columnheader">{hasComparison ? 'Before' : ''}</span>
    </div>
    {rows.map(row => <div key={row.zone} role="row" className="pace-row" data-status={row.current ? 'current' : 'done'}>
      <span role="cell" className="pace-step">
        <span className="pace-name"><strong>{displayZone(row.zone)}</strong>
          <span className="zone-bar"><i style={{width: `${Math.max(3, row.durationMs / longest * 100)}%`}}/></span></span>
      </span>
      <span role="cell" className="pace-time"><span className="mono" data-live={row.current}>{short(row.durationMs)}</span>{row.current ? <small>you are here</small> : <Delta ms={row.deltaMs}/>}</span>
      <span role="cell" className="pace-time">{row.targetMs !== null ? <small className="mono">{short(row.targetMs)}</small> : <small>{hasComparison ? 'no data' : ''}</small>}</span>
    </div>)}
  </div>;
}

/** 20:32 or 1:32:18 — shorter than the HH:MM:SS clock for tables. */
function short(ms: number) {
  const s = Math.floor(Math.abs(ms) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

function Delta({ms, words = false}: {ms: number | null; words?: boolean}) {
  if (ms === null) return null;
  const ahead = ms <= 0;
  return <span className={'pace ' + (ahead ? 'pace-ahead' : 'pace-behind')}>
    {ahead ? '−' : '+'}{short(ms)}{words && (ahead ? ' ahead' : ' behind')}
  </span>;
}

type Comparison = {id: 'reference' | 'pb' | 'last'; label: string; hint: string; run: Run};

export function CampaignTracker({
  snap,
  run,
  active,
  elapsed,
  best,
  ready,
  build,
  steps,
  history,
  reference,
  onSetBuild,
  onSetSteps,
  onApplyHints,
  onAction,
  onGuard,
  onOpenHud,
}: {
  snap?: Snapshot;
  run?: Run;
  active: boolean;
  elapsed: number;
  best?: Run;
  matchingReference: Run | null;
  delta: number | null;
  deltaText: string;
  ready: boolean;
  build: string;
  steps: Step[];
  history: Run[];
  reference: Run | null;
  onSetBuild: (b: string) => void;
  onSetSteps: (s: Step[]) => void;
  onApplyHints: (s: Step[]) => Promise<void>;
  onAction: (kind: string) => void;
  onGuard: (fn: () => Promise<unknown>) => void;
  onOpenHud: () => void;
}) {
  const [selectedAct, setSelectedAct] = useState<ActId | 'all'>();
  const [editor, setEditor] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'none' | 'pob' | 'editor' | 'board' | 'history'>('none');
  const [logNotice, setLogNotice] = useState('');
  const [comparisonId, setComparisonId] = useState<Comparison['id']>();
  const [detailView, setDetailView] = useState<'steps' | 'zones'>('steps');
  // Starter tips in a step's tooltip only when a starter build is picked on the Builds tab.
  const guideOn = starterPicked(useGuideState());
  // Locations whose open state the player flipped: finished ones start folded, the rest open.
  const [toggledBlocks, setToggledBlocks] = useState<Set<string>>(new Set());
  const toggleBlock = (key: string) => setToggledBlocks(current => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  const [guideMode, setGuideMode] = useGuideMode();

  const sourceSteps = active ? run!.steps : steps;
  const times = active || run?.finished ? run?.times ?? [] : [];
  const completedCount = active ? run!.times.length : run?.finished ? run.steps.length : 0;
  const current = active ? run!.steps[completedCount] : sourceSteps[0];
  const nextStep = active ? run!.steps[completedCount + 1] : sourceSteps[1];
  const liveElapsed = active || run?.finished ? elapsed : 0;

  // Everything the player can race against on this exact route, best-informed first.
  const comparisons = useMemo(() => {
    const fits = (other: Run | null | undefined): other is Run => !!other && other.times.length === sourceSteps.length && sameRoute(other.steps, sourceSteps);
    // A finished run is also the newest history entry; it can't be its own comparison.
    const self = (entry: Run) => !!run?.finished && entry.elapsed === run.elapsed && entry.times.every((time, i) => time === run.times[i]);
    const finished = history.filter(entry => entry.finished && fits(entry) && !self(entry));
    const pb = finished.reduce<Run | undefined>((fastest, entry) => !fastest || entry.elapsed < fastest.elapsed ? entry : fastest, undefined);
    const last = finished[0];
    const list: Comparison[] = [];
    if (fits(reference)) list.push({id: 'reference', label: 'Reference', hint: 'Imported splits', run: reference});
    if (pb) list.push({id: 'pb', label: 'Personal best', hint: 'Your fastest run', run: pb});
    if (last && last !== pb) list.push({id: 'last', label: 'Last run', hint: 'Most recent finished attempt', run: last});
    return list;
  }, [history, reference, sourceSteps, run]);
  const comparison = comparisons.find(item => item.id === comparisonId) ?? comparisons.find(item => item.run === best) ?? comparisons[0];
  const target = comparison?.run.times;

  const acts = useMemo(() => summarizeActs(sourceSteps, times, target), [sourceSteps, times, target]);
  const stepActs = useMemo(() => tagStepActs(sourceSteps), [sourceSteps]);
  const paces = stepPace(sourceSteps.length, times, liveElapsed, active, target);
  const pace = livePace(times, liveElapsed, active, target);
  const activeAct = acts.find(a => a.status === 'active') ?? acts.at(-1);
  // World records cover whole acts, so only compare when this route starts at Act 1 and runs the act to its end.
  const startsAtActOne = acts[0]?.id === 'act1' && !!sourceSteps[0] && sameRoute([sourceSteps[0]], [actOneRoute[0]]);
  const fullActEnds: Partial<Record<ActId, Step>> = {act1: actOneRoute.at(-1), act2: actTwoRoute.at(-1), act3: actThreeRoute.at(-1)};
  const wrFor = (act: ActSummary) => {
    const record = startsAtActOne ? recordEndingAt(act.id) : undefined;
    const last = fullActEnds[act.id];
    return record && last && sameRoute([sourceSteps[act.endIndex]], [last]) ? record : undefined;
  };
  const shownAct: ActId | 'all' = selectedAct && (selectedAct === 'all' || acts.some(a => a.id === selectedAct))
    ? selectedAct : acts.length > 1 && activeAct ? activeAct.id : 'all';
  const detailActs = shownAct === 'all' ? acts : acts.filter(a => a.id === shownAct);
  // Rewards and build lines follow the area a step is played in; a partial route finds its start on the full one.
  const routeStart = startOf(sourceSteps);
  const stepRewards = useMemo(() => rewardsBySteps(sourceSteps, routeStart), [sourceSteps, routeStart]);
  const hereZone = (active && snap?.zone) || (stepLocations(sourceSteps, routeStart)[completedCount] ?? '');
  const hereRewards = rewardsAt(hereZone);
  const stepTricks = useMemo(() => tricksBySteps(sourceSteps, routeStart), [sourceSteps, routeStart]);
  const hereTricks = tricksAt(hereZone);

  const upcomingZonedChoices = useMemo(() => {
    const start = active ? completedCount : 0;
    const out: Array<{stepIndex: number; zone: string; skipsBoss: boolean}> = [];
    for (let i = start; i < Math.min(sourceSteps.length, start + 5); i++) {
      const s = sourceSteps[i];
      if (!s.zone || out.some(item => item.zone === s.zone)) continue;
      out.push({stepIndex: i, zone: s.zone, skipsBoss: i > start && !sourceSteps[start].zone});
      if (out.length >= 3) break;
    }
    return out;
  }, [sourceSteps, active, completedCount]);

  async function selectPreset(preset: (typeof ROUTE_PRESETS)[number]) {
    onSetBuild(preset.build);
    onSetSteps(preset.steps);
    setSelectedAct(undefined);
    await write('route', {build: preset.build, steps: preset.steps});
  }

  function handleAutoConnectLog() {
    setLogNotice('');
    onGuard(async () => {
      const connected = await call<string>('detect_client_log');
      setLogNotice(`Log connected: ${connected}`);
    });
  }

  const currentKind = current ? classifyStepKind(current) : 'zone';
  const status = run?.finished ? 'Finished' : active ? (run?.running ? 'Running' : 'Paused') : 'Not started';
  const logState = snap?.logError ? 'error' : snap?.log ? 'on' : 'off';
  const zones = run?.steps.length ? locationTotals(run, liveElapsed || run.elapsed) : [];

  return (
    <div className="campaign-shell">
      {!active && !run?.finished && <ol className="ui-steps campaign-start" aria-label="Getting started">
        <li className={'ui-step' + (logState !== 'on' ? ' ui-step-live' : '')}>
          <span className="ui-step-num">{logState === 'on' ? '✓' : 1}</span>
          <b>Connect the game</b>
          <small>{logState === 'on' ? 'Client.txt connected' : 'Finds your Client.txt log'}</small>
        </li>
        <li className={'ui-step' + (logState === 'on' ? ' ui-step-live' : '')}>
          <span className="ui-step-num">2</span>
          <b>Pick a route</b>
          <small>Full campaign or one act, below</small>
        </li>
        <li className="ui-step">
          <span className="ui-step-num">3</span>
          <b>Play</b>
          <small>The timer starts and splits on zone changes</small>
        </li>
      </ol>}
      <section className="run-hero" data-state={run?.finished ? 'finished' : active ? (run?.running ? 'running' : 'paused') : 'idle'}>
        <div className="run-hero-top">
          <div className="run-kicker">
            <span className="run-status"><i aria-hidden="true"/>{status}</span>
            <strong>{active ? run?.build : build}</strong>
            <span className="run-log" data-state={logState} title={snap?.logError ?? snap?.log ?? ''}>
              {logState === 'error' ? 'Client.txt: error' : logState === 'on' ? `Client.txt · ${snap?.zone ? displayZone(snap.zone) : 'waiting for a zone change'}` : 'Client.txt not connected'}
            </span>
          </div>
          {comparisons.length > 0 ? <div className="run-compare">
            <small>Compare with</small>
            <div className="ui-segmented" role="group" aria-label="Compare against">
              {comparisons.map(item => <button key={item.id} type="button" title={`${item.hint} · ${short(item.run.elapsed)}`}
                aria-pressed={item === comparison} onClick={() => setComparisonId(item.id)}>{item.label}</button>)}
            </div>
          </div> : <span className="run-compare run-compare-empty">No comparison yet <Help>Finish a run or import reference splits (More → History) to see your pace.</Help></span>}
        </div>

        <div className="run-hero-main">
          <div className="run-clock">
            <div className="timer">
              {clock(liveElapsed)}
              <em>.{String(Math.floor(liveElapsed / 10) % 100).padStart(2, '0')}</em>
            </div>
            {(comparison && (active || run?.finished)) && <div className="run-pace" data-trend={pace === null ? 'none' : pace <= 0 ? 'ahead' : 'behind'}>
              {pace === null ? <span className="run-pace-empty">Pace appears after the first split</span> : <>
                <strong>{pace <= 0 ? '−' : '+'}{short(pace)}</strong>
                <span>{pace <= 0 ? 'ahead' : 'behind'} · vs {comparison?.label.toLowerCase()}</span>
              </>}
            </div>}
            {comparison && <div className="ui-stats run-facts">
              <div className="ui-stat"><small>{comparison.label}</small><b>{short(comparison.run.elapsed)}</b></div>
              {pace !== null && !run?.finished && <div className="ui-stat"><small>Projected finish</small><b>{short(comparison.run.elapsed + pace)}</b></div>}
            </div>}
          </div>

          <div className="exile-objective-col">
            <div className="exile-current-card">
              <div className="exile-obj-header">
                <span className="exile-obj-type">
                  <StepKindIcon kind={currentKind} size={18} />
                  <span>{active ? `Now · ${StepKindLabel(currentKind)}` : run?.finished ? 'Done' : 'First step'}</span>
                </span>
                {current?.zone && !(run?.finished && !active) && <span className="mono exile-zone-code">{displayZone(current.zone)}</span>}
              </div>
              <h3>{run?.finished && !active ? 'Campaign complete!' : current?.name || 'Pick a route'}</h3>
              {active && paces[completedCount]?.segmentMs !== null && <div className="run-step-clock">
                <span className="mono">{short(paces[completedCount].segmentMs!)}</span>
                {paces[completedCount].targetSegmentMs !== null && <small>usually {short(paces[completedCount].targetSegmentMs!)}</small>}
              </div>}
              {!(run?.finished && !active) && <>
                <HudStepHint hint={current?.hint} />
                {guideMode !== 'off' && hereZone && <ZoneObjectives zone={hereZone}/>}
                <BuildZoneLines steps={sourceSteps} index={completedCount} start={routeStart}/>
                {guideMode !== 'off' && (hereRewards.length > 0 || hereTricks.length > 0) && <div className="run-here-rewards">
                  <small>{hereRewards.length ? 'Rewards' : 'Skips'} in zone{hereZone ? ' · ' + displayZone(hereZone).replace(/ \([^)]*\)$/, '') : ''}</small>
                  <RewardChips items={hereRewards} mode={guideMode} detailed/>
                  <TrickList items={hereTricks} mode={guideMode} detailed/>
                </div>}
              </>}
            </div>
            {nextStep && !run?.finished && (
              <div className="exile-next-card">
                <span className="exile-next-label"><StepKindIcon kind={classifyStepKind(nextStep)} size={15} /><span>Next</span></span>
                <strong>{nextStep.name}</strong>
                {nextStep.zone && <small className="mono">{displayZone(nextStep.zone)}</small>}
              </div>
            )}
          </div>
        </div>

        <div className="run-acts-bar" aria-label={`Completed ${completedCount} of ${sourceSteps.length} steps`}>
          {acts.map(act => <span key={act.id} style={{flexGrow: act.totalSteps}} data-status={act.status} title={act.label}>
            <i style={{width: `${Math.round(act.completedSteps / act.totalSteps * 100)}%`}}/>
            <small>{act.shortLabel}</small>
          </span>)}
        </div>

        <div className="actions run-actions">
          {active ? <>
            <button type="button" className="primary" onClick={() => onAction(run?.running ? 'pause' : 'resume')}><UiIcon name={run?.running ? 'pause' : 'play'} size={15}/>{run?.running ? 'Pause' : 'Resume'}</button>
            <button type="button" disabled={!run?.running} onClick={() => onAction('split')}>Manual split</button>
            <button type="button" disabled={!run?.times.length} onClick={() => onAction('undo')}>Undo split</button>
            <button type="button" onClick={onOpenHud}><UiIcon name="timer" size={15}/>In-game HUD</button>
            <button type="button" className="run-reset danger" onClick={() => {if (confirm('Reset the current attempt?')) onAction('reset');}}>Reset</button>
          </> : <>
            <button type="button" className="primary" disabled={!ready || editor} onClick={() => onAction('start')}><UiIcon name="play" size={15}/>Start run</button>
            <button type="button" onClick={onOpenHud}><UiIcon name="timer" size={15}/>In-game HUD</button>
            {logState !== 'on' && <button type="button" onClick={handleAutoConnectLog}>{isTauri() ? 'Find Client.txt' : 'Connect Client.txt'}</button>}
            <Help>The run also starts by itself when you enter the route's first zone. Splits follow zone changes in Client.txt.</Help>
          </>}
        </div>
        {logNotice && <small role="status">{logNotice}</small>}
        {!isTauri() && upcomingZonedChoices.length > 0 && <div className="sim-zone-pills" role="group" aria-label="Simulate entering a location">
          <small>Test without the game · enter zone:</small>
          {upcomingZonedChoices.map(choice => <button key={choice.stepIndex} type="button"
            title={`Simulate a Client.txt entry for “${choice.zone}”`} onClick={() => onGuard(() => call('simulate_zone', {zone: choice.zone}))}>
            → {choice.zone}{choice.skipsBoss ? ' (auto boss)' : ''}
          </button>)}
        </div>}
      </section>

      {acts.length > 1 && <div className="act-strip" role="tablist" aria-label="Acts">
        <button type="button" role="tab" aria-selected={shownAct === 'all'} className="act-tile act-tile-all" onClick={() => setSelectedAct('all')}>
          <span className="act-tile-head"><strong>All acts</strong><small>{completedCount}/{sourceSteps.length}</small></span>
          <span className="act-tile-time mono">{liveElapsed ? short(liveElapsed) : '—'}</span>
          <span className="act-tile-cmp">{comparison ? <>{short(comparison.run.elapsed)} <Delta ms={pace}/></> : 'whole route'}</span>
        </button>
        {acts.map(act => {
          const p = actPace(act, times, liveElapsed, active, target);
          const record = wrFor(act);
          return <button key={act.id} type="button" role="tab" aria-selected={shownAct === act.id}
            className="act-tile" data-status={act.status} onClick={() => setSelectedAct(act.id)}>
            <span className="act-tile-head"><strong>{act.shortLabel}</strong>
              <small>{act.status === 'done' ? '✓ done' : act.status === 'active' ? (active ? 'now' : `${act.completedSteps}/${act.totalSteps}`) : `${act.totalSteps} steps`}</small></span>
            <span className="act-tile-time mono" data-live={p.live}>{p.durationMs !== null ? short(p.durationMs) : '—'}</span>
            <span className="act-tile-cmp">
              {p.targetDurationMs !== null ? <>{short(p.targetDurationMs)} <Delta ms={p.deltaMs}/></> : comparison ? 'no data' : ' '}
            </span>
            {record && <span className="act-tile-wr" title={`World record ${record.label}: ${record.runner}, version ${record.version}`}>WR {short(record.ms)}</span>}
            <span className="act-bar"><span style={{width: `${Math.round(act.completedSteps / act.totalSteps * 100)}%`}}/></span>
          </button>;
        })}
      </div>}

      <section className="act-detail">
        <div className="act-detail-head">
          <div>
            <h2>{shownAct === 'all' ? 'Whole route' : acts.find(a => a.id === shownAct)?.label ?? 'Route'}</h2>
            <small>{comparison ? `Comparing: ${comparison.label.toLowerCase()} · ${short(comparison.run.elapsed)}` : 'Step times record automatically'}</small>
          </div>
          <div className="act-detail-controls">
            <div className="ctl-group">
              <small>Rewards</small>
              <div className="ui-segmented" role="group" aria-label="Rewards and hints">
                {([['full', 'All'], ['speed', 'Speedrun'], ['off', 'Hide']] as const).map(([id, label]) =>
                  <button key={id} type="button" aria-pressed={guideMode === id} onClick={() => setGuideMode(id)}
                    title={id === 'full' ? 'All rewards and bonuses by zone' : id === 'speed' ? 'What to take and what to skip for speed' : 'No rewards'}>{label}</button>)}
              </div>
            </div>
            <div className="ui-segmented" role="group" aria-label="View">
              <button type="button" aria-pressed={detailView === 'steps'} onClick={() => setDetailView('steps')}>Steps</button>
              <button type="button" aria-pressed={detailView === 'zones'} onClick={() => setDetailView('zones')}>Locations{zones.length ? ` · ${zones.length}` : ''}</button>
            </div>
          </div>
        </div>
        {guideMode === 'speed' && <GuideLegend/>}
        {guideMode !== 'off' && detailView === 'steps' && (() => {
          const core = detailActs.flatMap(act => stepRewards.slice(act.startIndex, act.endIndex + 1).flat()).filter(item => item.pick === 'core');
          return core.length > 0 && <div className="act-core">
            <small>Permanent bonuses in this {shownAct === 'all' ? 'route' : 'act'}</small>
            <RewardChips items={core} mode="full"/>
          </div>;
        })()}

        {detailActs.map(act => {
          const record = wrFor(act);
          if (!record) return null;
          const end = times[act.endIndex] ?? (act.status === 'active' && active && liveElapsed > record.ms ? liveElapsed : null);
          return <div key={record.id} className="wr-strip">
            <span className="wr-badge">WR</span>
            <span><b>{record.label}: {short(record.ms)}</b> · {record.runner} · speedrun.com, version {record.version}</span>
            {end !== null && <Delta ms={end - record.ms}/>}
            <a href={record.url} target="_blank" rel="noreferrer">video ↗</a>
          </div>;
        })}

        {detailView === 'steps' && active && (() => {
          const nowIndex = paces.findIndex(row => row.status === 'current');
          if (nowIndex < 0) return null;
          const here = sourceSteps[nowIndex];
          const next = sourceSteps[nowIndex + 1];
          return <p className="loc-now">
            Now: <b>{here.zone || here.name}</b> · {here.name}
            {next ? <> · Next: <b>{next.zone || next.name}</b></> : ' · last step'}
          </p>;
        })()}

        {detailView === 'steps' ? <div className="pace-table" role="table" aria-label="Steps and times">
          <div className="pace-row pace-row-head" role="row">
            <span role="columnheader">Step</span>
            <span role="columnheader">Step time</span>
            <span role="columnheader">Since start</span>
          </div>
          {detailActs.map(act => <React.Fragment key={act.id}>
            {shownAct === 'all' && <div className="pace-group" role="row"><span role="cell">{act.label}</span></div>}
            {groupByLocation(sourceSteps, act.startIndex, act.endIndex).map(block => {
              const states = block.steps.map(index => paces[index].status);
              const state = states.includes('current') ? 'current' : states.every(status => status === 'done') ? 'done' : 'todo';
              const key = `${act.id}:${block.key}`;
              const open = (state !== 'done') !== toggledBlocks.has(key);
              const lastEnd = paces[block.steps[block.steps.length - 1]].endMs;
              return <React.Fragment key={key}>
                <div className="pace-group loc-head" role="row" data-state={state}>
                  <button type="button" className="loc-toggle" aria-expanded={open} onClick={() => toggleBlock(key)}>
                    <b>{block.title}</b>
                    <small>{block.steps.filter(index => paces[index].status === 'done').length}/{block.steps.length} steps</small>
                    {state === 'done' && lastEnd !== null && <small className="mono">{short(lastEnd)}</small>}
                    <span aria-hidden="true">{open ? '▾' : '▸'}</span>
                  </button>
                </div>
                {open && block.steps.map(index => {
              const step = sourceSteps[index];
              const row = paces[index];
              const isCurrent = row.status === 'current';
              return <div key={index} role="row" className="pace-row" data-status={row.status}>
                <span role="cell" className="pace-step">
                  <span className="pace-index">{row.status === 'done' ? '✓' : index + 1}</span>
                  <StepKindIcon kind={classifyStepKind(step)} size={16}/>
                  <span className="pace-name" title={!isCurrent && step.hint ? (guideOn ? step.hint : stripStarterHint(step.hint)) : undefined}>
                    <strong>{step.name}</strong>
                    {step.zone && <small>{displayZone(step.zone)}</small>}
                    {isCurrent && step.hint && <HudStepHint hint={step.hint}/>}
                    <RewardChips items={stepRewards[index] ?? []} mode={guideMode} detailed={isCurrent || (guideMode === 'full' && !active)}/>
                    <TrickList items={stepTricks[index] ?? []} mode={guideMode} detailed={isCurrent || !active}/>
                  </span>
                </span>
                <span role="cell" className="pace-time">
                  {row.segmentMs !== null ? <><span className="mono" data-live={isCurrent}>{short(row.segmentMs)}</span><Delta ms={isCurrent && row.targetSegmentMs !== null && row.segmentMs > row.targetSegmentMs ? row.segmentMs - row.targetSegmentMs : row.segmentDeltaMs}/></>
                    : row.targetSegmentMs !== null ? <small className="mono">~{short(row.targetSegmentMs)}</small> : <small>—</small>}
                </span>
                <span role="cell" className="pace-time">
                  {row.endMs !== null ? <><span className="mono">{short(row.endMs)}</span><Delta ms={row.endDeltaMs}/></>
                    : row.targetEndMs !== null ? <small className="mono">plan {short(row.targetEndMs)}</small> : <small>{step.zone ? 'auto' : 'auto on next zone'}</small>}
                </span>
              </div>;
                })}
              </React.Fragment>;
            })}
          </React.Fragment>)}
        </div> : <LocationList zones={zones} target={comparison?.run.locationTimes} currentZone={run?.running ? run.locationEntry?.zone : undefined}
          acts={shownAct === 'all' ? undefined : shownAct} hasComparison={!!comparison}/>}
      </section>

      {!active && (
        <section className="preset-grid-section">
          <div className="route-head">
            <h2>Route</h2>
          </div>
          <div className="route-preset-grid">
            {ROUTE_PRESETS.map(preset => {
              const isActivePreset = build === preset.build && steps.length === preset.steps.length;
              return (
                <button key={preset.id} type="button" disabled={preset.id === "act56" && !campaignVersions["1.0-preview"].available} aria-pressed={isActivePreset}
                  className={`route-preset-card ${isActivePreset ? 'on' : ''}`} onClick={() => onGuard(() => selectPreset(preset))}>
                  <CurrencyIcon id={preset.icon} size={30} />
                  <span className="route-preset-body">
                    <strong>{preset.label}</strong>
                    <small>{preset.subtitle} · {preset.steps.length} steps</small>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 6. Clean Secondary Tools Drawer (keeps primary view zero-input & visual) */}
      <section className="secondary-tools">
        <div className="sectionhead">
          <h2>More</h2>
          <div className="ui-segmented" role="group" aria-label="More campaign tools">
            {(
              [
                ['pob', 'PoB2 build'],
                ['board', 'Zone map'],
                ['editor', 'Route editor'],
                ['history', `History (${history.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={drawerTab === id}
                onClick={() => {
                  const next = drawerTab === id ? 'none' : id;
                  setDrawerTab(next);
                  setEditor(next === 'editor');
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>


        {drawerTab === 'pob' && (
          <BuildProfilePanel steps={steps} onApplyRoute={onApplyHints} />
        )}

        {drawerTab === 'board' && (
          <RouteBoard steps={sourceSteps} activeIndex={active ? completedCount : 0} />
        )}

        {drawerTab === 'editor' && (
          <div className="drawer-editor">
            <BuildImport
              onImport={(title, gems) => {
                onSetBuild(title);
                onSetSteps(
                  steps.map((s, i) =>
                    i === 1
                      ? {...s, hint: s.hint.split(/ · (?:Камни билда|Build gems):/)[0] + ' · Build gems: ' + gems.join(', ')}
                      : s,
                  ),
                );
              }}
            />
            <label>
              Profile and route name
              <input value={build} onChange={e => onSetBuild(e.target.value)} />
            </label>
            {steps.map((s, i) => (
              <div className="editrow" key={i}>
                {(['name', 'zone', 'hint'] as const).map((k, j) => (
                  <input
                    key={k}
                    aria-label={['Step', 'Log zone', 'Hint'][j]}
                    placeholder={['Step', 'Zone or ID for auto split', 'Hint'][j]}
                    value={s[k]}
                    onChange={e =>
                      onSetSteps(steps.map((old, n) => (i === n ? {...old, [k]: e.target.value} : old)))
                    }
                  />
                ))}
                <button
                  type="button"
                  aria-label={`Delete step ${i + 1}`}
                  onClick={() => onSetSteps(steps.filter((_, n) => n !== i))}
                >
                  ×
                </button>
              </div>
            ))}
            <div className="actions">
              <button type="button" onClick={() => onSetSteps([...steps, {name: '', zone: '', hint: ''}])}>
                Add step
              </button>
              <button
                type="button"
                className="primary"
                onClick={() =>
                  onGuard(async () => {
                    if (!build.trim() || !steps.length || steps.some(s => !s.name.trim())) {
                      throw Error('Fill in the step names');
                    }
                    await write('route', {build, steps});
                    setEditor(false);
                    setDrawerTab('none');
                  })
                }
              >
                Save route
              </button>
            </div>
            {!active && (
              <RouteLibrary
                current={{build, steps}}
                onSelect={async nextRoute => {
                  await write('route', {build: nextRoute.build, steps: nextRoute.steps});
                  onSetBuild(nextRoute.build);
                  onSetSteps(nextRoute.steps);
                  setEditor(false);
                  setDrawerTab('none');
                }}
              />
            )}
          </div>
        )}

        {drawerTab === 'history' && (
          <>
            <div className="reference-bar">
              <div>
                <h3>Reference run</h3>
                {reference ? (
                  <p>
                    {reference.build} · {clock(reference.elapsed)} · {reference.times.length} steps
                  </p>
                ) : (
                  <small>Import JSON splits to race against them.</small>
                )}
              </div>
              <div className="actions">
                <label className="file">
                  Import splits JSON
                  <input
                    type="file"
                    accept=".json"
                    disabled={active}
                    onChange={e => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) {
                        onGuard(async () => {
                          const ref = importReference(await file.text());
                          await write('reference', ref);
                          onSetSteps(ref.steps);
                          onSetBuild(ref.build);
                          await write('route', {steps: ref.steps, build: ref.build});
                          await broadcast('changed');
                        });
                      }
                    }}
                  />
                </label>
                {reference && (
                  <button
                    type="button"
                    onClick={() =>
                      onGuard(async () => {
                        await write('reference', null);
                        await broadcast('changed');
                      })
                    }
                  >
                    Compare with personal best
                  </button>
                )}
              </div>
            </div>
            <RunHistory
              history={history}
              reference={reference}
              onPractice={
                active
                  ? undefined
                  : (h, i) => {
                      onSetBuild(h.build);
                      onSetSteps([h.steps[i]]);
                      setDrawerTab('editor');
                      setEditor(true);
                      window.scrollTo(0, 0);
                    }
              }
            />
          </>
        )}
      </section>
    </div>
  );
}
