import React, {useEffect, useState} from 'react';
import levels from '../shared/campaignAreaLevels.json';
import {zoneMatches} from '../shared/campaignZoneMatch';
import {ACT_META, type ActId} from '../shared/campaignTracker';
import {rewardsAt} from '../shared/campaignGuide';
import {PERMANENT_BONUSES} from '../shared/poe2Reference';
import {iceNovaStages, type LevelingStage} from '../shared/iceNovaLeveling';
import {monkStages} from '../shared/monkLeveling';
import {
  actOfZone, characterAdvice, defenceTarget, experience, poolTarget, resistTarget, routeStarter, RESIST_PENALTY,
  vendorChecks, vendorStatus, verdict, type CharacterStats, type Defence, type Verdict,
} from '../shared/characterHelp';
import {
  ENDGAME_STAGES, activeEndgameStage, computeMapSessionStats, createMapSession, formatShortDuration,
  isEndgameZone, isHideoutZone, recordMapZone, resolveBandMode, stageProgress,
  type BandMode, type MapSession,
} from '../shared/endgameProgression';
import {displayZone} from './actOneRoute';
import {resolveInitialLeague} from './leagueState';
import {broadcast, call, isTauri, read, subscribe, write, type Snapshot, type Step} from './native';
import './helperBands.css';

type Role = 'character' | 'leveling' | 'all';
type BandState = {role: Role | null; enabled: boolean; follow: boolean};
type FarmStrategySummary = {name: string; investment?: string; atlas?: string | null; video?: string | null};
type MarketBarItem = {id: string; label: string; name: string; priceEx: number};
type MarketBarState = {league: string; source: string; received: number; stale?: boolean; items: MarketBarItem[]};

const OFFLINE_MARKET_ITEMS: MarketBarItem[] = [
  {id: 'divine', label: 'Divine', name: 'Divine Orb', priceEx: 118.5},
  {id: 'chaos', label: 'Chaos', name: 'Chaos Orb', priceEx: 4.35},
  {id: 'annul', label: 'Annul', name: 'Orb of Annulment', priceEx: 34.8},
  {id: 'vaal', label: 'Vaal', name: 'Vaal Orb', priceEx: 2.8},
  {id: 'perfect-jeweller', label: 'Perf. Jeweller', name: "Perfect Jeweller's Orb", priceEx: 408},
];

const STATS_KEY = 'character-stats';
const VENDOR_KEY = 'vendor-checks-done';
const BONUS_KEY = 'campaign-permanent-bonuses';
const MODE_KEY = 'band-mode';
const ENDGAME_CHECKLIST_KEY = 'endgame-checklist';
const ENDGAME_STAGE_KEY = 'endgame-stage';
const MAP_SESSION_KEY = 'endgame-map-session';

const STAGES: Record<string, LevelingStage[]> = {'ice-nova-stormweaver': iceNovaStages, 'glacial-cascade-monk': monkStages};
const ACT_NO: Record<ActId, number> = {act1: 1, act2: 2, act3: 3, act4: 4, interlude: 5, act56: 6, custom: 9};
/** PERMANENT_BONUSES label their act in Russian. */
const BONUS_ACT: Record<ActId, RegExp> = {act1: /^Акт 1/, act2: /^Акт 2/, act3: /^Акт 3/, act4: /^Акт 4/, interlude: /^Интерлюдия/, act56: /^$/, custom: /^$/};

function previewModeParam(): BandMode | null {
  if (isTauri()) return null;
  const raw = new URLSearchParams(location.search).get('mode');
  return raw === 'endgame' || raw === 'campaign' ? raw : null;
}

function useBandData() {
  const [snap, setSnap] = useState<Snapshot>();
  const [level, setLevel] = useState<number | null>(null);
  const [areaLevel, setAreaLevel] = useState<number | null>(null);
  const [who, setWho] = useState<{name: string; class: string} | null>(null);
  const [stats, setStats] = useState<CharacterStats>({});
  const [route, setRoute] = useState<Step[]>([]);
  const [vendorDone, setVendorDone] = useState<string[]>([]);
  const [bonuses, setBonuses] = useState<string[]>([]);
  const [mode, setModeState] = useState<BandMode>(() => previewModeParam() ?? 'campaign');
  const [endgameDone, setEndgameDone] = useState<string[]>([]);
  const [selectedStage, setSelectedStage] = useState<number | null>(null);
  const [session, setSession] = useState<MapSession>(() => createMapSession());

  useEffect(() => {
    let live = true;
    const loadStatus = () => call<Snapshot>('status').then(s => {if (live) setSnap(s);}).catch(() => {});
    const loadLevel = () => Promise.all([
      read<number | null>('character-level', null), read<number | null>('area-level', null),
      read<{name: string; class: string} | null>('character-name', null),
    ]).then(([n, a, w]) => {if (!live) return; setLevel(n); setAreaLevel(a); setWho(w);}).catch(() => {});
    const loadSaved = () => Promise.all([
      read<CharacterStats>(STATS_KEY, {}), read<{steps: Step[]} | null>('route', null),
      read<string[]>(VENDOR_KEY, []), read<string[]>(BONUS_KEY, []),
    ]).then(([s, r, v, b]) => {if (!live) return; setStats(s); setRoute(r?.steps ?? []); setVendorDone(v); setBonuses(b);}).catch(() => {});
    const loadEndgame = () => Promise.all([
      read<BandMode | null>(MODE_KEY, null),
      read<string[]>(ENDGAME_CHECKLIST_KEY, []),
      read<number | null>(ENDGAME_STAGE_KEY, null),
      read<MapSession | null>(MAP_SESSION_KEY, null),
    ]).then(([m, checklist, stageNo, savedSession]) => {
      if (!live) return;
      const forced = previewModeParam();
      setModeState(forced ?? resolveBandMode(m));
      setEndgameDone(checklist);
      setSelectedStage(stageNo);
      if (savedSession && typeof savedSession.startedAt === 'number') setSession(savedSession);
    }).catch(() => {});

    const subs = [
      subscribe('changed', () => {void loadStatus(); void loadSaved();}),
      subscribe('character-level-changed', loadLevel),
      subscribe('character-stats-changed', loadSaved),
      subscribe('band-mode-changed', loadEndgame),
      subscribe('endgame-state-changed', loadEndgame),
    ];
    void Promise.all(subs).then(() => Promise.all([loadStatus(), loadLevel(), loadSaved(), loadEndgame()]));
    return () => {live = false; subs.forEach(s => void s.then(stop => stop()));};
  }, []);

  // Browser preview only: ?zone= stands in for Client.txt.
  const previewZone = isTauri() ? null : new URLSearchParams(location.search).get('zone');
  const effectiveZone = previewZone ?? snap?.zone ?? '';

  // Record zone transitions for endgame map session tracker (QOL-1).
  useEffect(() => {
    if (mode !== 'endgame' || !effectiveZone) return;
    setSession(prev => {
      const next = recordMapZone(prev, effectiveZone, Date.now());
      if (next !== prev) {
        void write(MAP_SESSION_KEY, next).then(() => broadcast('endgame-state-changed')).catch(() => {});
      }
      return next;
    });
  }, [mode, effectiveZone]);

  async function setMode(next: BandMode) {
    setModeState(next);
    await write(MODE_KEY, next);
    await broadcast('band-mode-changed');
  }

  async function toggleEndgameChecklist(id: string) {
    const next = endgameDone.includes(id) ? endgameDone.filter(item => item !== id) : [...endgameDone, id];
    setEndgameDone(next);
    await write(ENDGAME_CHECKLIST_KEY, next);
    await broadcast('endgame-state-changed');
  }

  async function chooseStage(stageNo: number | null) {
    setSelectedStage(stageNo);
    await write(ENDGAME_STAGE_KEY, stageNo);
    await broadcast('endgame-state-changed');
  }

  async function resetSession() {
    const fresh = createMapSession(Date.now());
    const seeded = effectiveZone ? recordMapZone(fresh, effectiveZone, Date.now()) : fresh;
    setSession(seeded);
    await write(MAP_SESSION_KEY, seeded);
    await broadcast('endgame-state-changed');
  }

  const steps = snap?.run.steps.length ? snap.run.steps : route;
  return {
    snap, zone: effectiveZone, level, areaLevel, who, stats, setStats, steps,
    vendorDone, setVendorDone, bonuses, setBonuses,
    mode, setMode, endgameDone, toggleEndgameChecklist, selectedStage, chooseStage,
    session, resetSession,
  };
}

function Metric({label, value, target, suffix = '', icon}: {label: string; value?: number; target: number; suffix?: string; icon?: string}) {
  const state: Verdict = verdict(value, target);
  return <div className={'hb-metric hb-' + state} title={`Цель на этом этапе: ${target}${suffix}`}>
    <span className="hb-label">{icon && <i aria-hidden>{icon}</i>}{label}</span>
    <span className="hb-value">{value ?? '—'}{value !== undefined && suffix}<small>/ {target}{suffix}</small></span>
    <span className="hb-meter" aria-hidden><span style={{width: value === undefined ? 0 : `${Math.max(4, Math.min(100, target > 0 ? value / target * 100 : value >= 0 ? 100 : 30))}%`}}/></span>
  </div>;
}

const FIELDS: {key: 'fire' | 'cold' | 'lightning' | 'chaos' | 'life' | 'es' | 'armour' | 'evasion'; label: string}[] = [
  {key: 'fire', label: 'Огонь %'}, {key: 'cold', label: 'Холод %'}, {key: 'lightning', label: 'Молния %'}, {key: 'chaos', label: 'Хаос %'},
  {key: 'life', label: 'Life'}, {key: 'es', label: 'ES'}, {key: 'armour', label: 'Armour'}, {key: 'evasion', label: 'Evasion'},
];

function StatsEditor({stats, level, onDone}: {stats: CharacterStats; level: number | null; onDone: (next?: CharacterStats) => void}) {
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(FIELDS.map(f => [f.key, stats[f.key] === undefined ? '' : String(stats[f.key])])));
  function save(e: React.FormEvent) {
    e.preventDefault();
    const next: CharacterStats = {level: level ?? undefined, source: 'manual', at: Date.now()};
    for (const f of FIELDS) {
      const raw = draft[f.key].trim();
      if (raw !== '' && Number.isFinite(Number(raw))) next[f.key] = Math.round(Number(raw));
    }
    onDone(next);
  }
  return <form className="hb-editor" onSubmit={save} onKeyDown={e => {if (e.key === 'Escape') onDone();}}>
    <span className="hb-editor-hint">Цифры из окна персонажа <kbd>C</kbd> → Defences</span>
    {FIELDS.map((f, i) => <label key={f.key}>{f.label}
      <input autoFocus={i === 0} inputMode="numeric" value={draft[f.key]} onChange={e => setDraft({...draft, [f.key]: e.target.value.replace(/[^\d-]/g, '')})}/>
    </label>)}
    <button className="hb-primary">Сохранить</button>
    <button type="button" onClick={() => onDone()}>Отмена</button>
  </form>;
}

function CharacterRow({data}: {data: ReturnType<typeof useBandData>}) {
  // Resist/defence metrics were removed: they needed manual entry from the C window (Dec 2026).
  const {zone, level, areaLevel, who, steps, mode, setMode} = data;
  const act = actOfZone(zone);
  const starter = routeStarter(steps);
  const area = areaLevel ?? (zone ? Object.entries(levels).find(([name]) => zoneMatches(name, zone))?.[1] : undefined);
  const xp = mode === 'campaign' && level && area ? experience(level, area) : null;

  return <div className="hb-char-block">
    <div className="hb-row">
      <div className="hb-who">
        <b>{level ? `Ур. ${level}` : 'Ур. —'}</b>
        <span>{who ? `${who.name}${who.class ? ` · ${who.class}` : ''}` : starter?.title ?? 'Персонаж'}</span>
        <small>{zone ? displayZone(zone) : 'Зона из Client.txt'}{area ? ` · зона ${area}` : ''}</small>
        {xp && <small className={xp.percent < 100 ? 'hb-warn' : ''}>Опыт {xp.percent}%{xp.percent < 100 ? (xp.delta > 0 ? ' · ты перекачан, иди дальше' : ' · отстаёшь, добери на паках') : ''}</small>}
      </div>
      <div className="hb-side">
        <span className="hb-buttons">
          <span className="hb-mode-switch" role="group" aria-label="Режим полосы">
            <button type="button" className={mode === 'campaign' ? 'hb-primary' : ''} aria-pressed={mode === 'campaign'}
              onClick={() => void setMode('campaign')}>Кампания</button>
            <button type="button" className={mode === 'endgame' ? 'hb-primary' : ''} aria-pressed={mode === 'endgame'}
              onClick={() => void setMode('endgame')}>Эндгейм</button>
          </span>
        </span>
        <small>{mode === 'endgame' ? 'Эндгейм' : ACT_META[act].shortLabel}</small>
      </div>
    </div>
  </div>;
}

function Card({kicker, tone, headerAction, children}: {
  kicker: string; tone?: 'now'; headerAction?: React.ReactNode; children: React.ReactNode;
}) {
  return <section className={'hb-card' + (tone ? ' hb-card-' + tone : '')}>
    <header className="hb-card-head"><span>{kicker}</span>{headerAction}</header>
    {children}
  </section>;
}

function LevelingRow({data}: {data: ReturnType<typeof useBandData>}) {
  const {zone, level, steps, vendorDone, bonuses} = data;
  const act = actOfZone(zone);
  const lvl = level ?? 1;
  const starter = routeStarter(steps);
  const checks = vendorChecks(starter?.id);
  const {now, next} = vendorStatus(checks, lvl, act, vendorDone);
  const stages = starter ? STAGES[starter.id] : undefined;
  const stage = stages && ([...stages].reverse().find(s => ACT_NO[s.act as ActId] <= ACT_NO[act]) ?? stages[0]);
  const actBonuses = PERMANENT_BONUSES.filter(b => BONUS_ACT[act].test(b.act) && b.category !== 'rune_well');
  const missing = actBonuses.filter(b => !bonuses.includes(b.id));
  const here = zone ? rewardsAt(zone).filter(r => r.pick === 'core') : [];
  async function tickVendor(id: string) {
    const list = [...vendorDone, id];
    data.setVendorDone(list);
    await write(VENDOR_KEY, list);
    await broadcast('character-stats-changed');
  }
  async function tickBonus(id: string) {
    const list = bonuses.includes(id) ? bonuses.filter(b => b !== id) : [...bonuses, id];
    data.setBonuses(list);
    await write(BONUS_KEY, list);
    await broadcast('character-stats-changed');
  }
  return <div className="hb-cards">
    <Card kicker={now ? 'Вендор · сейчас' : 'Вендор'} tone={now ? 'now' : undefined}>
      {now ? <>
        <h3>{now.title}</h3><p>{now.detail}</p>
        <button onClick={() => void tickVendor(now.id)}>✓ Проверил</button>
      </> : next ? <><h3>С ур. {next.level}: {next.title}</h3><p>{next.detail}</p></> : <p>Все проверки для этого этапа пройдены.</p>}
    </Card>
    <Card kicker={stage ? `Билд · ${stage.title}` : 'Билд'}>
      {stage ? <><h3>{starter?.title}</h3><p>{stage.summary}</p></> : <p>Примени стартер на вкладке «Кампания» — здесь появится план по акту.</p>}
    </Card>
    <Card kicker={`Награды · ${ACT_META[act].shortLabel}${actBonuses.length ? ` · собрано ${actBonuses.length - missing.length}/${actBonuses.length}` : ''}`}>
      {missing.length ? <ul>{missing.slice(0, 3).map(b => <li key={b.id}>
        <button onClick={() => void tickBonus(b.id)} title="Отметить как полученную">
          <span>{b.reward}</span><small>{b.bossOrNpc} · {b.zone}</small>
        </button></li>)}</ul>
        : <p className={actBonuses.length ? 'hb-good-text' : ''}>{actBonuses.length ? 'Все постоянные награды акта собраны.' : 'В этой части нет постоянных наград.'}</p>}
      {missing.length > 3 && <small>ещё {missing.length - 3} — в «Справочниках»</small>}
    </Card>
    <Card kicker={zone ? `Здесь · ${displayZone(zone)}` : 'Здесь'}>
      {here.length ? <ul className="hb-plain">{here.slice(0, 3).map((r, i) => <li key={i}><b>{r.reward}</b> — {r.task}</li>)}</ul>
        : <p>{zone ? 'В этой зоне нет обязательных наград — проходи дальше.' : 'Жду вход в зону из Client.txt.'}</p>}
    </Card>
  </div>;
}

function EndgameRow({data}: {data: ReturnType<typeof useBandData>}) {
  const {zone, endgameDone, toggleEndgameChecklist, selectedStage, chooseStage, session, resetSession} = data;
  const [strategies, setStrategies] = useState<FarmStrategySummary[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [marketBar, setMarketBar] = useState<MarketBarState>({
    league: '',
    source: 'офлайн-сводка',
    received: 0,
    stale: true,
    items: OFFLINE_MARKET_ITEMS,
  });

  useEffect(() => {
    let live = true;
    void import('./farmStrategies.json').then(mod => {
      if (live) setStrategies(mod.default as FarmStrategySummary[]);
    }).catch(() => {});
    return () => {live = false;};
  }, []);

  // C2: 1-line endgame market ticker — refreshes every 5 minutes, paused when hidden.
  useEffect(() => {
    let live = true;
    let timer: number | undefined;
    const loadMarketBar = async () => {
      try {
        const conn = await read<{host: string; token: string}>('connection', {host: 'http://127.0.0.1:4178', token: ''});
        const leagueState = await resolveInitialLeague(conn.host, conn.token);
        const res = await fetch(
          conn.host + '/v1/market/bar?' + new URLSearchParams({league: leagueState.active}),
          {
            headers: conn.token ? {Authorization: 'Bearer ' + conn.token} : {},
            signal: AbortSignal.timeout(4500),
          },
        );
        if (!res.ok) throw Error('HTTP ' + res.status);
        const body = await res.json() as MarketBarState;
        if (live && Array.isArray(body.items) && body.items.length) {
          setMarketBar(body);
          return;
        }
        if (live) {
          setMarketBar(prev => ({...prev, league: leagueState.active}));
        }
      } catch {
        const savedLeague = await read<string>('league', 'Runes of Aldur').catch(() => 'Runes of Aldur');
        if (live) {
          setMarketBar(prev => ({
            ...prev,
            league: savedLeague || 'Runes of Aldur',
            source: prev.received > 0 ? prev.source : 'офлайн-сводка',
            stale: true,
          }));
        }
      }
    };
    const sync = () => {
      if (timer !== undefined) window.clearInterval(timer);
      if (document.visibilityState === 'visible') {
        void loadMarketBar();
        timer = window.setInterval(() => void loadMarketBar(), 300_000);
      }
    };
    const sub = subscribe('league-changed', () => void loadMarketBar());
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      live = false;
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
      void sub.then(stop => stop());
    };
  }, []);

  // Refresh map timer every 5s only while band window is visible (F2 perf budget).
  useEffect(() => {
    let timer: number | undefined;
    const sync = () => {
      if (timer !== undefined) window.clearInterval(timer);
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
        timer = window.setInterval(() => setNowMs(Date.now()), 5000);
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  const stage = activeEndgameStage(endgameDone, selectedStage);
  const progress = stageProgress(stage, endgameDone);
  const recommended = stage.recommendedStrategies
    .map(name => strategies.find(item => item.name === name) ?? {name})
    .slice(0, 3);
  const stats = computeMapSessionStats(session, nowMs);
  const inHideout = zone ? isHideoutZone(zone) : false;
  const inEndgameMap = zone ? isEndgameZone(zone) : false;
  const ageMin = marketBar.received > 0 ? Math.max(0, Math.round((nowMs - marketBar.received) / 60000)) : null;

  return <div className="hb-endgame-wrap">
    <div className="hb-market-strip" role="region" aria-label="Рыночная полоса">
      <span className="hb-market-tag">Рынок · {marketBar.league || '0.5.5'}</span>
      <ul className="hb-market-items">
        {marketBar.items.slice(0, 5).map(item => (
          <li key={item.id}>
            <span>{item.label}</span>
            <strong>{item.priceEx >= 100 ? Math.round(item.priceEx) : item.priceEx} ex</strong>
          </li>
        ))}
      </ul>
      <small className="hb-market-meta">
        {marketBar.source}{ageMin !== null ? ` · ${ageMin}м назад` : ''}
      </small>
    </div>
    <div className="hb-cards hb-cards-endgame" aria-label="Эндгейм-полоса">
    <Card
      kicker={`Этап ${stage.stage} · ${stage.tierRange}`}
      tone="now"
      headerAction={<span className="hb-stage-tabs" role="group" aria-label="Этап Атласа">
        {ENDGAME_STAGES.map(item => (
          <button key={item.id} type="button" className={item.stage === stage.stage ? 'hb-primary' : ''}
            aria-pressed={item.stage === stage.stage} title={`${item.tierRange}: ${item.titleRu}`}
            onClick={() => void chooseStage(item.stage === selectedStage ? null : item.stage)}>
            {item.stage}
          </button>
        ))}
      </span>}
    >
      <h3>{stage.titleRu}</h3>
      <ul className="hb-plain hb-actions-list">
        {stage.actionsRu.slice(0, 3).map((line, i) => <li key={i}>• {line}</li>)}
      </ul>
    </Card>

    <Card kicker={`Чек-лист Атласа · ${progress.done}/${progress.total}`}>
      <ul>
        {stage.checklist.map(item => {
          const done = endgameDone.includes(item.id);
          return <li key={item.id}>
            <button type="button" className={done ? 'hb-done' : ''} aria-pressed={done} title={`${item.labelRu} (${item.enTerm})`}
              onClick={() => void toggleEndgameChecklist(item.id)}>
              <span>{item.labelRu}</span>
              <small>{item.enTerm}</small>
            </button>
          </li>;
        })}
      </ul>
    </Card>

    <Card kicker={`Фарм сейчас · ${stage.tierRange}`}>
      <ul className="hb-farm-list">
        {recommended.map(item => <li key={item.name} className="hb-farm-item">
          <div className="hb-farm-name">
            <b>{item.name}</b>
            {item.investment && <small>{item.investment}</small>}
          </div>
          <span className="hb-farm-links">
            {item.atlas && <a href={item.atlas} target="_blank" rel="noreferrer">Atlas ↗</a>}
            {item.video && <a href={item.video} target="_blank" rel="noreferrer">Видео ↗</a>}
          </span>
        </li>)}
      </ul>
      <small className="hb-atlas-focus">Фокус: {stage.atlasFocus.join(' · ')}</small>
    </Card>

    <Card
      kicker="Сессия карт"
      headerAction={<button type="button" className="hb-mini-btn" onClick={() => void resetSession()}>Сброс</button>}
    >
      <div className="hb-session-grid">
        <div><small>Карт</small><strong>{stats.mapsCompleted}</strong></div>
        <div><small>Карт/час</small><strong>{stats.mapsPerHour || '—'}</strong></div>
        <div><small>Ср. карта</small><strong>{formatShortDuration(stats.avgMapMs)}</strong></div>
        <div><small>Hideout</small><strong>{stats.totalElapsedMs > 0 ? `${stats.hideoutSharePct}%` : '—'}</strong></div>
      </div>
      <small className="hb-session-zone">
        {zone
          ? inHideout
            ? `Hideout: ${displayZone(zone)}`
            : inEndgameMap
              ? `Карта: ${displayZone(zone)}${stats.currentMapMs > 0 ? ` · ${formatShortDuration(stats.currentMapMs)}` : ''}`
              : `Зона: ${displayZone(zone)} (вне Атласа)`
          : 'Жду переход карты из Client.txt'}
      </small>
    </Card>
  </div>
  </div>;
}

/** Settings: helper bars on/off and hiding in-game panels together with the game. */
export function BandSettings() {
  const [state, setState] = useState<BandState>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!isTauri()) return;
    let live = true;
    const load = () => call<BandState>('band_state').then(s => {if (live) setState(s);}).catch(e => setError(String(e)));
    const sub = subscribe('bands-changed', load);
    void sub.then(load);
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  if (!isTauri()) return null;
  const guard = (f: () => Promise<unknown>) => {setError(''); void f().catch(e => setError(String(e)));};
  return <fieldset className="band-settings">
    <legend>Поверх игры</legend>
    <label><input type="checkbox" checked={state?.follow ?? true}
      onChange={e => {const follow = e.target.checked; guard(() => call('set_panels_follow_game', {enabled: follow}));}}/>
      Скрывать HUD, мини-гид и полосы, когда игра свёрнута или не в фокусе (Alt+Tab)</label>
    <label><input type="checkbox" checked={state?.enabled ?? false}
      onChange={e => {const enabled = e.target.checked; guard(() => call('set_help_bars', {enabled}));}}/>
      Инфо-полосы в свободном месте широкого режима. Включаются отдельно: <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F7</kbd> (F2 их больше не открывает)</label>
    {error && <small role="alert">{error}</small>}
  </fieldset>;
}

/** One helper bar. Rust places it in the free strip above or below the narrow game window. */
export function HelperBand({position}: {position: 'top' | 'bottom'}) {
  const data = useBandData();
  const preview = new URLSearchParams(location.search).get('role') as Role | null;
  const [role, setRole] = useState<Role | null>(preview ?? (isTauri() ? null : position === 'top' ? 'character' : 'leveling'));
  useEffect(() => {
    if (!isTauri() || preview) return;
    let live = true;
    const load = () => call<BandState>('band_state').then(s => {if (live) setRole(s.role);}).catch(() => {});
    const sub = subscribe('bands-changed', load);
    void sub.then(load);
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  if (!role) return null;
  return <div role="complementary" className={`helper-band hb-${position} hb-role-${role}`} aria-label="Инфо-полоса Exile Desk">
    <div className="hb-inner">
      {role !== 'leveling' && <CharacterRow data={data}/>}
      {role !== 'character' && (data.mode === 'endgame' ? <EndgameRow data={data}/> : <LevelingRow data={data}/>)}
    </div>
  </div>;
}
