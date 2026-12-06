import {ZoneObjectives} from './zoneObjectives';
import {GuideLegend, RewardChips, TrickList, useGuideMode} from './campaignRewardHint';
import {rewardsAt, rewardsBySteps, stepLocations, tricksAt, tricksBySteps} from '../shared/campaignGuide';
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
import {CampaignPrep, StarterHints} from './campaignPrep';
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
    label: 'Вся кампания',
    subtitle: 'Акты 1–4 + Интерлюдии',
    build: 'Кампания до Атласа · 0.5.5',
    icon: 'waystone',
    steps: FULL_CAMPAIGN_STEPS,
  },
  {
    id: 'act1',
    label: 'Акт 1',
    subtitle: 'Клирфелл → Геонор',
    build: 'Акт 1 · полный маршрут',
    icon: 'transmute',
    steps: actOneRoute,
  },
  {
    id: 'act2',
    label: 'Акт 2',
    subtitle: 'Вастири → Дредноут',
    build: 'Акт 2 · Vastiri → Dreadnought · 0.5.5',
    icon: 'augment',
    steps: actTwoRoute,
  },
  {
    id: 'act3',
    label: 'Акт 3',
    subtitle: 'Зиккурат → Дориани',
    build: 'Акт 3 · Sandswept → Doryani · 0.5.5',
    icon: 'regal',
    steps: actThreeRoute,
  },
  {
    id: 'act4',
    label: 'Акт 4',
    subtitle: 'Кингсмарч → Тавакай',
    build: 'Акт 4 · Kingsmarch → Tavakai · 0.5.5',
    icon: 'exalted',
    steps: actFourRoute,
  },
  {
    id: 'interlude',
    label: 'Интерлюдии',
    subtitle: 'Тавакай → Атлас',
    build: 'Интерлюдии · Tavakai → Атлас · 0.5.5',
    icon: 'divine',
    steps: interludeRoute,
  },
  {
    id: 'drill',
    label: 'Grelwood Drill',
    subtitle: 'Тренировка старта А1',
    build: 'Акт 1 · тренировка Grelwood',
    icon: 'artificers',
    steps: forestDrill,
  },
  {
    id: 'act56',
    label: 'Акты 5–6 (1.0)',
    subtitle: 'Шаблон под релиз',
    build: 'Акты 5–6 · шаблон 1.0',
    icon: 'chaos',
    steps: actFiveSixTemplate,
  },
];


function LocationList({zones, target, currentZone, acts, hasComparison}: {
  zones: {zone: string; duration: number}[]; target?: {zone: string; duration: number}[]; currentZone?: string; acts?: ActId; hasComparison: boolean;
}) {
  const rows = locationPace(zones, target, currentZone)
    .filter(row => !acts || detectStepAct({name: '', zone: row.zone, hint: ''}, acts) === acts);
  if (!rows.length) return <p className="pace-empty">Время по локациям появится, когда трекер увидит смену зоны в Client.txt. Повторные заходы суммируются, паузы не считаются.</p>;
  const longest = Math.max(...rows.map(row => row.durationMs));
  return <div className="pace-table" role="table" aria-label="Время по локациям">
    <div className="pace-row pace-row-head" role="row">
      <span role="columnheader">Локация</span>
      <span role="columnheader">Этот забег</span>
      <span role="columnheader">{hasComparison ? 'Раньше' : ''}</span>
    </div>
    {rows.map(row => <div key={row.zone} role="row" className="pace-row" data-status={row.current ? 'current' : 'done'}>
      <span role="cell" className="pace-step">
        <span className="pace-name"><strong>{displayZone(row.zone)}</strong>
          <span className="zone-bar"><i style={{width: `${Math.max(3, row.durationMs / longest * 100)}%`}}/></span></span>
      </span>
      <span role="cell" className="pace-time"><span className="mono" data-live={row.current}>{short(row.durationMs)}</span>{row.current ? <small>ты здесь</small> : <Delta ms={row.deltaMs}/>}</span>
      <span role="cell" className="pace-time">{row.targetMs !== null ? <small className="mono">{short(row.targetMs)}</small> : <small>{hasComparison ? 'нет данных' : ''}</small>}</span>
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
    {ahead ? '−' : '+'}{short(ms)}{words && (ahead ? ' впереди' : ' позади')}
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
  const [drawerTab, setDrawerTab] = useState<'none' | 'starters' | 'pob' | 'editor' | 'board' | 'history'>('none');
  const [logNotice, setLogNotice] = useState('');
  const [comparisonId, setComparisonId] = useState<Comparison['id']>();
  const [detailView, setDetailView] = useState<'steps' | 'zones'>('steps');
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
    if (fits(reference)) list.push({id: 'reference', label: 'Эталон', hint: 'Импортированные сплиты', run: reference});
    if (pb) list.push({id: 'pb', label: 'Личный рекорд', hint: 'Твой самый быстрый забег', run: pb});
    if (last && last !== pb) list.push({id: 'last', label: 'Прошлый забег', hint: 'Последняя завершённая попытка', run: last});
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
  // Rewards follow the area a step is played in; Act 1 routes begin on the Riverbank.
  const routeStart = sourceSteps[0] && sameRoute([sourceSteps[0]], [actOneRoute[0]]) ? 'The Riverbank' : '';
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
      setLogNotice(`Подключён журнал: ${connected}`);
    });
  }

  const currentKind = current ? classifyStepKind(current) : 'zone';
  const status = run?.finished ? 'Финиш' : active ? (run?.running ? 'Идёт забег' : 'Пауза') : 'Не начат';
  const logState = snap?.logError ? 'error' : snap?.log ? 'on' : 'off';
  const zones = run?.steps.length ? locationTotals(run, liveElapsed || run.elapsed) : [];

  return (
    <div className="campaign-shell">
      <section className="run-hero" data-state={run?.finished ? 'finished' : active ? (run?.running ? 'running' : 'paused') : 'idle'}>
        <div className="run-hero-top">
          <div className="run-kicker">
            <span className="run-status"><i aria-hidden="true"/>{status}</span>
            <strong>{active ? run?.build : build}</strong>
            <span className="run-log" data-state={logState} title={snap?.logError ?? snap?.log ?? ''}>
              {logState === 'error' ? 'Client.txt: ошибка' : logState === 'on' ? `Client.txt · ${snap?.zone ? displayZone(snap.zone) : 'ждёт смену зоны'}` : 'Client.txt не подключён'}
            </span>
          </div>
          {comparisons.length > 0 ? <div className="segmented run-compare" role="group" aria-label="С чем сравнивать">
            <small>Сравнивать с</small>
            {comparisons.map(item => <button key={item.id} type="button" className="seg" title={`${item.hint} · ${short(item.run.elapsed)}`}
              aria-pressed={item === comparison} onClick={() => setComparisonId(item.id)}>{item.label}</button>)}
          </div> : <small className="run-compare-empty">Сравнение появится после первого завершённого забега или импорта эталона</small>}
        </div>

        <div className="run-hero-main">
          <div className="run-clock">
            <div className="timer">
              {clock(liveElapsed)}
              <em>.{String(Math.floor(liveElapsed / 10) % 100).padStart(2, '0')}</em>
            </div>
            {(comparison && (active || run?.finished)) && <div className="run-pace" data-trend={pace === null ? 'none' : pace <= 0 ? 'ahead' : 'behind'}>
              {pace === null ? <span className="run-pace-empty">Темп появится после первого сплита</span> : <>
                <strong>{pace <= 0 ? '−' : '+'}{short(pace)}</strong>
                <span>{pace <= 0 ? 'опережаешь' : 'отстаёшь'} · {comparison?.label.toLowerCase()}</span>
              </>}
            </div>}
            {comparison && <dl className="run-facts">
              <div><dt>{comparison.label}</dt><dd className="mono">{short(comparison.run.elapsed)}</dd></div>
              {pace !== null && !run?.finished && <div><dt>Прогноз финиша</dt><dd className="mono">{short(comparison.run.elapsed + pace)}</dd></div>}
            </dl>}
          </div>

          <div className="exile-objective-col">
            <div className="exile-current-card">
              <div className="exile-obj-header">
                <span className="exile-obj-type">
                  <StepKindIcon kind={currentKind} size={18} />
                  <span>{active ? `Сейчас · ${StepKindLabel(currentKind)}` : run?.finished ? 'Готово' : 'Первый этап'}</span>
                </span>
                {current?.zone && !(run?.finished && !active) && <span className="mono exile-zone-code">{displayZone(current.zone)}</span>}
              </div>
              <h3>{run?.finished && !active ? 'Кампания завершена!' : current?.name || 'Выбери маршрут'}</h3>
              {active && paces[completedCount]?.segmentMs !== null && <div className="run-step-clock">
                <span className="mono">{short(paces[completedCount].segmentMs!)}</span>
                {paces[completedCount].targetSegmentMs !== null && <small>обычно {short(paces[completedCount].targetSegmentMs!)}</small>}
              </div>}
              {!(run?.finished && !active) && <>
                <HudStepHint hint={current?.hint} />
                {guideMode !== 'off' && hereZone && <ZoneObjectives zone={hereZone}/>}
                {guideMode !== 'off' && (hereRewards.length > 0 || hereTricks.length > 0) && <div className="run-here-rewards">
                  <small>{hereRewards.length ? 'Награды' : 'Скипы'} в зоне{hereZone ? ' · ' + displayZone(hereZone).replace(/ \([^)]*\)$/, '') : ''}</small>
                  <RewardChips items={hereRewards} mode={guideMode} detailed/>
                  <TrickList items={hereTricks} mode={guideMode} detailed/>
                </div>}
              </>}
            </div>
            {nextStep && !run?.finished && (
              <div className="exile-next-card">
                <span className="exile-next-label"><StepKindIcon kind={classifyStepKind(nextStep)} size={15} /><span>Далее</span></span>
                <strong>{nextStep.name}</strong>
                {nextStep.zone && <small className="mono">{displayZone(nextStep.zone)}</small>}
              </div>
            )}
          </div>
        </div>

        <div className="run-acts-bar" aria-label={`Пройдено ${completedCount} из ${sourceSteps.length} этапов`}>
          {acts.map(act => <span key={act.id} style={{flexGrow: act.totalSteps}} data-status={act.status} title={act.label}>
            <i style={{width: `${Math.round(act.completedSteps / act.totalSteps * 100)}%`}}/>
            <small>{act.shortLabel}</small>
          </span>)}
        </div>

        <div className="actions run-actions">
          {active ? <>
            <button type="button" className="primary" onClick={() => onAction(run?.running ? 'pause' : 'resume')}>{run?.running ? '❚❚ Пауза' : '▶ Продолжить'}</button>
            <button type="button" disabled={!run?.running} onClick={() => onAction('split')}>Сплит вручную</button>
            <button type="button" disabled={!run?.times.length} onClick={() => onAction('undo')}>↶ Шаг назад</button>
            <button type="button" onClick={onOpenHud}>HUD в игре</button>
            <button type="button" className="run-reset" onClick={() => {if (confirm('Сбросить текущую попытку?')) onAction('reset');}}>Сбросить</button>
          </> : <>
            <button type="button" className="primary" disabled={!ready || editor} onClick={() => onAction('start')}>▶ Начать забег</button>
            <button type="button" onClick={onOpenHud}>HUD в игре</button>
            {logState !== 'on' && <button type="button" onClick={handleAutoConnectLog}>{isTauri() ? 'Найти Client.txt' : 'Подключить Client.txt'}</button>}
            {!active && <small className="run-start-hint">Забег стартует сам при входе в первую зону маршрута</small>}
          </>}
        </div>
        {logNotice && <small role="status">{logNotice}</small>}
        {!isTauri() && upcomingZonedChoices.length > 0 && <div className="sim-zone-pills" role="group" aria-label="Симуляция входа в локацию">
          <small>Тест без игры · войти в зону:</small>
          {upcomingZonedChoices.map(choice => <button key={choice.stepIndex} type="button"
            title={`Симулировать запись Client.txt для «${choice.zone}»`} onClick={() => onGuard(() => call('simulate_zone', {zone: choice.zone}))}>
            → {choice.zone}{choice.skipsBoss ? ' (авто-босс)' : ''}
          </button>)}
        </div>}
      </section>

      {acts.length > 1 && <div className="act-strip" role="tablist" aria-label="Акты">
        <button type="button" role="tab" aria-selected={shownAct === 'all'} className="act-tile act-tile-all" onClick={() => setSelectedAct('all')}>
          <span className="act-tile-head"><strong>Все акты</strong><small>{completedCount}/{sourceSteps.length}</small></span>
          <span className="act-tile-time mono">{liveElapsed ? short(liveElapsed) : '—'}</span>
          <span className="act-tile-cmp">{comparison ? <>{short(comparison.run.elapsed)} <Delta ms={pace}/></> : 'весь маршрут'}</span>
        </button>
        {acts.map(act => {
          const p = actPace(act, times, liveElapsed, active, target);
          const record = wrFor(act);
          return <button key={act.id} type="button" role="tab" aria-selected={shownAct === act.id}
            className="act-tile" data-status={act.status} onClick={() => setSelectedAct(act.id)}>
            <span className="act-tile-head"><strong>{act.shortLabel}</strong>
              <small>{act.status === 'done' ? '✓ пройден' : act.status === 'active' ? (active ? 'сейчас' : `${act.completedSteps}/${act.totalSteps}`) : `${act.totalSteps} эт.`}</small></span>
            <span className="act-tile-time mono" data-live={p.live}>{p.durationMs !== null ? short(p.durationMs) : '—'}</span>
            <span className="act-tile-cmp">
              {p.targetDurationMs !== null ? <>{short(p.targetDurationMs)} <Delta ms={p.deltaMs}/></> : comparison ? 'нет данных' : ' '}
            </span>
            {record && <span className="act-tile-wr" title={`Мировой рекорд ${record.label}: ${record.runner}, версия ${record.version}`}>WR {short(record.ms)}</span>}
            <span className="act-bar"><span style={{width: `${Math.round(act.completedSteps / act.totalSteps * 100)}%`}}/></span>
          </button>;
        })}
      </div>}

      <section className="act-detail">
        <div className="act-detail-head">
          <div>
            <h2>{shownAct === 'all' ? 'Весь маршрут' : acts.find(a => a.id === shownAct)?.label ?? 'Маршрут'}</h2>
            <small>{comparison ? `Сравнение: ${comparison.label.toLowerCase()} · ${short(comparison.run.elapsed)}` : 'Время этапов записывается автоматически по смене зон'}</small>
          </div>
          <div className="act-detail-controls">
          <div className="segmented" role="group" aria-label="Награды и подсказки">
            <small>Награды</small>
            {([['full', 'Все'], ['speed', 'Спидран'], ['off', 'Скрыть']] as const).map(([id, label]) =>
              <button key={id} type="button" className="seg" aria-pressed={guideMode === id} onClick={() => setGuideMode(id)}
                title={id === 'full' ? 'Все награды и бонусы по зонам' : id === 'speed' ? 'Что брать, а что можно пропустить ради скорости' : 'Без наград'}>{label}</button>)}
          </div>
          <div className="segmented" role="group" aria-label="Вид">
            <button type="button" className="seg" aria-pressed={detailView === 'steps'} onClick={() => setDetailView('steps')}>Этапы</button>
            <button type="button" className="seg" aria-pressed={detailView === 'zones'} onClick={() => setDetailView('zones')}>Локации{zones.length ? ` · ${zones.length}` : ''}</button>
          </div>
          </div>
        </div>
        {guideMode === 'speed' && <GuideLegend/>}
        {guideMode !== 'off' && detailView === 'steps' && (() => {
          const core = detailActs.flatMap(act => stepRewards.slice(act.startIndex, act.endIndex + 1).flat()).filter(item => item.pick === 'core');
          return core.length > 0 && <div className="act-core">
            <small>Постоянные бонусы {shownAct === 'all' ? 'маршрута' : 'акта'} — проверь, что ничего не пропустил</small>
            <RewardChips items={core} mode="full"/>
          </div>;
        })()}

        {detailActs.map(act => {
          const record = wrFor(act);
          if (!record) return null;
          const end = times[act.endIndex] ?? (act.status === 'active' && active && liveElapsed > record.ms ? liveElapsed : null);
          return <div key={record.id} className="wr-strip">
            <span className="wr-badge">WR</span>
            <span><b>{record.label}: {short(record.ms)}</b> · {record.runner} · speedrun.com, версия {record.version}</span>
            {end !== null && <Delta ms={end - record.ms}/>}
            <a href={record.url} target="_blank" rel="noreferrer">видео ↗</a>
          </div>;
        })}

        {detailView === 'steps' ? <div className="pace-table" role="table" aria-label="Этапы и время">
          <div className="pace-row pace-row-head" role="row">
            <span role="columnheader">Этап</span>
            <span role="columnheader">Время этапа</span>
            <span role="columnheader">С начала</span>
          </div>
          {detailActs.map(act => <React.Fragment key={act.id}>
            {shownAct === 'all' && <div className="pace-group" role="row"><span role="cell">{act.label}</span></div>}
            {sourceSteps.slice(act.startIndex, act.endIndex + 1).map((step, offset) => {
              const index = act.startIndex + offset;
              const row = paces[index];
              const isCurrent = row.status === 'current';
              return <div key={index} role="row" className="pace-row" data-status={row.status}>
                <span role="cell" className="pace-step">
                  <span className="pace-index">{row.status === 'done' ? '✓' : index + 1}</span>
                  <StepKindIcon kind={classifyStepKind(step)} size={16}/>
                  <span className="pace-name">
                    <strong>{step.name}</strong>
                    {step.zone && <small>{displayZone(step.zone)}</small>}
                    {(isCurrent || (!active && !run?.finished)) && step.hint && <HudStepHint hint={step.hint}/>}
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
                    : row.targetEndMs !== null ? <small className="mono">план {short(row.targetEndMs)}</small> : <small>{step.zone ? 'авто' : 'авто по след. зоне'}</small>}
                </span>
              </div>;
            })}
          </React.Fragment>)}
        </div> : <LocationList zones={zones} target={comparison?.run.locationTimes} currentZone={run?.running ? run.locationEntry?.zone : undefined}
          acts={shownAct === 'all' ? undefined : shownAct} hasComparison={!!comparison}/>}
      </section>

      {!active && (
        <section className="preset-grid-section">
          <div className="sectionhead">
            <h2>Маршрут</h2>
            <small>Выбери, что бежишь · сплиты ставятся сами по зонам из Client.txt</small>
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
                    <small>{preset.subtitle} · {preset.steps.length} эт.</small>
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
          <h2>Дополнительно</h2>
          <div className="segmented" role="tablist" aria-label="Дополнительные инструменты кампании">
            {(
              [
                ['starters', 'Стартеры 0.5.5'],
                ['pob', 'PoB2 билд'],
                ['board', 'Схема зон'],
                ['editor', 'Редактор маршрута'],
                ['history', `История (${history.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`seg ${drawerTab === id ? 'on' : ''}`}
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

        {drawerTab === 'starters' && (
          <>
            <StarterHints steps={steps} onApply={onApplyHints} editing={false} />
            <CampaignPrep />
          </>
        )}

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
                      ? {...s, hint: s.hint.split(' · Камни билда:')[0] + ' · Камни билда: ' + gems.join(', ')}
                      : s,
                  ),
                );
              }}
            />
            <label>
              Название профиля и маршрута
              <input value={build} onChange={e => onSetBuild(e.target.value)} />
            </label>
            {steps.map((s, i) => (
              <div className="editrow" key={i}>
                {(['name', 'zone', 'hint'] as const).map((k, j) => (
                  <input
                    key={k}
                    aria-label={['Этап', 'Зона журнала', 'Подсказка'][j]}
                    placeholder={['Этап', 'Зона или ID для автосплита', 'Подсказка'][j]}
                    value={s[k]}
                    onChange={e =>
                      onSetSteps(steps.map((old, n) => (i === n ? {...old, [k]: e.target.value} : old)))
                    }
                  />
                ))}
                <button
                  type="button"
                  aria-label={`Удалить этап ${i + 1}`}
                  onClick={() => onSetSteps(steps.filter((_, n) => n !== i))}
                >
                  ×
                </button>
              </div>
            ))}
            <div className="actions">
              <button type="button" onClick={() => onSetSteps([...steps, {name: '', zone: '', hint: ''}])}>
                Добавить этап
              </button>
              <button
                type="button"
                className="primary"
                onClick={() =>
                  onGuard(async () => {
                    if (!build.trim() || !steps.length || steps.some(s => !s.name.trim())) {
                      throw Error('Заполни названия этапов');
                    }
                    await write('route', {build, steps});
                    setEditor(false);
                    setDrawerTab('none');
                  })
                }
              >
                Сохранить маршрут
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
                <h3>Эталонный забег</h3>
                {reference ? (
                  <p>
                    {reference.build} · {clock(reference.elapsed)} · {reference.times.length} этапов
                  </p>
                ) : (
                  <p>Загрузи JSON-сплиты для сравнения темпа с эталоном.</p>
                )}
              </div>
              <div className="actions">
                <label className="file">
                  Импорт сплитов JSON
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
                    Сравнивать с личным рекордом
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
