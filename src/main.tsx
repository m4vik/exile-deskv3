import {CampaignLevel} from './campaignLevel';
import {CampaignRewardHint} from './campaignRewardHint';
import {stepLocations} from '../shared/campaignGuide';
import React, {Suspense, lazy, useEffect, useRef, useState} from 'react';
import {ACT_META, classifyStepKind, detectStepAct} from '../shared/campaignTracker';
import {displayZone} from './actOneRoute';
import {CampaignTracker, FULL_CAMPAIGN_STEPS} from './campaignTracker';
import {CurrencyIcon} from './currencyArt';
import {StepKindIcon} from './gameIcons';
import {HotkeySettings, shortcutLabel, type Bindings} from './hotkeys';
import {FloatingHudPreview} from './hudOverlay';
import {HudPresets} from './hudPresets';
import {HudStepHint, SkillPlan} from './hudStepHint';
import {resolveInitialLeague, setManualLeague} from './leagueState';
import {
  call,
  clock,
  isTauri,
  read,
  broadcast,
  startWindowDrag,
  subscribe,
  write,
  type Run,
  type Snapshot,
  type Step,
  useOverlayFit,
} from './native';
import {QuickWheel} from './quickWheel';
import {RegexMenu, RegexSettings, useRegexLibrary} from './regexLibrary';
import {regexCategoryCommands} from '../shared/regexLibrary';
import {sameRoute} from './reference';
import {UiIcon} from './ui/icons';
import {Card} from './ui/components';
import './style.css';
import './overlay.css';

// Lazy-loaded heavy tabs & optional windows so HUD, overlay, and helper bands stay lightweight (F2).
const MiniGuide = lazy(() => import('./miniGuide').then(m => ({default: m.MiniGuide})));
const FarmStrategies = lazy(() => import('./farmStrategies').then(m => ({default: m.FarmStrategies})));
const BandSettings = lazy(() => import('./helperBands').then(m => ({default: m.BandSettings})));
const Instilling = lazy(() => import('./instilling').then(m => ({default: m.Instilling})));
const MarketPage = lazy(() => import('./market').then(m => ({default: m.MarketPage})));
const QuickPrice = lazy(() => import('./quickPrice').then(m => ({default: m.QuickPrice})));
const ReferencesPage = lazy(() => import('./references').then(m => ({default: m.ReferencesPage})));
const Ritual = lazy(() => import('./ritual').then(m => ({default: m.Ritual})));
const StashConveyor = lazy(() => import('./stashConveyor').then(m => ({default: m.StashConveyor})));
const Library = lazy(() => import('./tools').then(m => ({default: m.Library})));
const Notes = lazy(() => import('./tools').then(m => ({default: m.Notes})));
const BuildsPage = lazy(() => import('./buildsPage').then(m => ({default: m.BuildsPage})));
const InfoBarsPage = lazy(() => import('./featureTabs').then(m => ({default: m.InfoBarsPage})));
const RewardPricesPage = lazy(() => import('./featureTabs').then(m => ({default: m.RewardPricesPage})));
const VaalStreetPage = lazy(() => import('./vaalStreet').then(m => ({default: m.VaalStreetPage})));
import {TradeWhisperTray, useTradeWhispers} from './tradeWhispers';
const LoadingFallback = <p className="muted" style={{padding: 16}}>Loading section…</p>;

const guideMode = new URLSearchParams(location.search).has('guide');
const skillsMode = new URLSearchParams(location.search).has('skills');
const hudMode = guideMode || skillsMode || new URLSearchParams(location.search).has('hud');
const overlayWindow = new URLSearchParams(location.search).has('overlay');
if (hudMode || overlayWindow) document.documentElement.dataset.window = 'overlay';
if (hudMode) document.documentElement.dataset.hud = '1';

const TABS = [
  {id: 'Campaign', icon: 'waystone', desc: 'Act route, zone tracking and HUD'},
  {id: 'Builds', icon: 'regal', desc: 'Active build for the info bars and guide import'},
  {id: 'Info bars', icon: 'exalted', desc: 'Strip HUD in the free space of F2 / Ctrl+F2: hints, tooltips, hotkeys'},
  {id: 'Reward prices', icon: 'divine', desc: 'Price tags on Expedition, vendor and Ritual rewards'},
  {id: 'Market', icon: 'divine', desc: 'Exchange history, flip math and Trade search'},
  {id: 'Vaal Street', icon: 'vaal', desc: 'Panel over the in-game Currency Exchange, trade log, rates and calculator'},
  {id: 'Conveyor', icon: 'chaos', desc: 'Batch stash pricing and a Tablet/Waystone rolling helper'},
  {id: 'Craft', icon: 'regal', desc: 'Recipes, practice, shopping list and item comparison'},
  {id: 'Library', icon: 'chaos', desc: 'In-game search regex: build, save and paste with a hotkey'},
  {id: 'Ritual', icon: 'whittling', desc: 'Visual Tribute reward picker'},
  {id: 'Instilling', icon: 'Solar Amulet', desc: 'Amulet passive picker and Liquid Emotions list'},
  {id: 'References', icon: 'exalted', desc: 'Classes, bonuses, runes and hideouts'},
  {id: 'Farming', icon:'waystone', desc:'Mechanics, atlas and farming order'},
  {id: 'Notes', icon: 'vaal', desc: 'Notes and checklists'},
] as const;

const NAV_GROUPS: {label: string; ids: readonly string[]}[] = [
  {label: 'In game', ids: ['Campaign', 'Builds', 'Info bars', 'Reward prices', 'Library']},
  {label: 'Trade & craft', ids: ['Market', 'Vaal Street', 'Conveyor', 'Craft', 'Ritual', 'Instilling','Farming']},
  {label: 'Reference', ids: ['References', 'Notes']},
];

/** Old Russian page ids saved in localStorage → current English ids. */
const LEGACY_PAGES: Record<string, string> = {
  'Кампания': 'Campaign', 'Рынок': 'Market', 'Конвейер': 'Conveyor', 'Крафт': 'Craft', 'Предметы': 'Craft',
  'Библиотека': 'Library', 'Ритуал': 'Ritual', 'Зачарование': 'Instilling', 'Справочники': 'References',
  'Фарм': 'Farming', 'Заметки': 'Notes', 'Инструменты': 'Tools',
};

// The in-game wheel keeps the tools you use mid-map; the settings-only tabs (bars, reward prices) stay off it.
const WHEEL_TOOLS = [{id:'Regex',icon:'alchemy'}, {id:'Price check',icon:'divine'}, ...TABS.filter(tab => !['Info bars', 'Reward prices'].includes(tab.id)).slice(0, 8)];
type RegexMenuCommand = 'regex-menu' | typeof regexCategoryCommands[number] | `regex-custom:${string}`;
type OverlayLayout = 'compact' | 'expand' | 'price' | 'hide' | RegexMenuCommand;
const isRegexMenu = (layout: string): layout is RegexMenuCommand =>
  layout === 'regex-menu' || layout.startsWith('regex-custom:') || regexCategoryCommands.some(command => command === layout);

function isChord(event: KeyboardEvent, shortcut: string) {
  const parts = shortcut.toLowerCase().split('+').map(part => part.trim());
  const key = parts.pop();
  return Boolean(key && (event.key.toLowerCase() === key || event.code.toLowerCase() === key) &&
    event.ctrlKey === parts.some(value => value === 'control' || value === 'ctrl') &&
    event.shiftKey === parts.includes('shift') && event.altKey === parts.includes('alt') &&
    event.metaKey === parts.some(value => ['super','win','meta','command'].includes(value)));
}

const DEFAULT_CAMPAIGN_BUILD = 'Campaign to Atlas · 0.5.5';

function DesktopCloseDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const subscription = subscribe('desktop-close-requested', () => {
      if (dialog.current && !dialog.current.open) {
        setError('');
        dialog.current.showModal();
      }
    });
    return () => {void subscription.then(stop => stop());};
  }, []);

  async function close(stopServer: boolean) {
    setPending(true);
    setError('');
    try {
      await call('quit_desktop', {stopServer});
    } catch (issue) {
      setError(String(issue));
      setPending(false);
    }
  }

  return <dialog ref={dialog} className="desktop-close-dialog" aria-labelledby="desktop-close-title"
    onCancel={event => {if (pending) event.preventDefault();}}>
    <h2 id="desktop-close-title">Close Exile Desk?</h2>
    <p>The overlay and hotkeys will stop. The market server can keep running in the background.</p>
    {error && <p role="alert">{error}</p>}
    <div className="actions">
      <button type="button" className="primary" disabled={pending} onClick={() => void close(true)}>Close with server</button>
      <button type="button" disabled={pending} onClick={() => void close(false)}>Keep server running</button>
      <button type="button" autoFocus disabled={pending} onClick={() => dialog.current?.close()}>Cancel</button>
    </div>
  </dialog>;
}

function initialSavedPage(): string {
  try {
    const raw = window.localStorage.getItem('exile-desk:last-page');
    const saved = raw ? LEGACY_PAGES[raw] ?? raw : raw;
    if (saved && (saved === 'Tools' || TABS.some(tab => tab.id === saved))) return saved;
  } catch {
    // ignore storage errors
  }
  return 'Campaign';
}

function App() {
  const [page, setPage] = useState(initialSavedPage);
  const tradeWhispers = useTradeWhispers();
  useEffect(() => {
    try {
      window.localStorage.setItem('exile-desk:last-page', page);
    } catch {
      // ignore storage errors
    }
  }, [page]);
  const [snap, setSnap] = useState<Snapshot>();
  const hudRoot = useRef<HTMLDivElement>(null);
  useOverlayFit(hudRoot, 'hud');
  const [anchor, setAnchor] = useState(0);
  const [tick, setTick] = useState(0);
  const [reference, setReference] = useState<Run | null>(null);
  const [history, setHistory] = useState<Run[]>([]);
  const [error, setError] = useState('');
  const [league, setLeague] = useState("");
  const [leagueOptions, setLeagueOptions] = useState<string[]>([]);
  const [config, setConfig] = useState(false);
  const [steps, setSteps] = useState<Step[]>(FULL_CAMPAIGN_STEPS);
  const [build, setBuild] = useState(DEFAULT_CAMPAIGN_BUILD);
  const [log, setLog] = useState('');
  const [ready, setReady] = useState(false);
  const [host, setHost] = useState('http://127.0.0.1:4178');
  const [token, setToken] = useState('');
  useEffect(() => {
    if (hudMode) return;
    let live = true;
    const syncLeague = async () => {
      try {
        const conn = await read<{host: string; token: string}>("connection", {host: "http://127.0.0.1:4178", token: ""});
        const resolved = await resolveInitialLeague(conn.host, conn.token);
        if (!live) return;
        setLeague(resolved.active);
        setLeagueOptions(resolved.leagues);
      } catch (e) {
        if (live) setError(String(e));
      }
    };
    const listener = subscribe("league-changed", () => void syncLeague());
    void listener.then(() => void syncLeague());
    return () => {live = false; void listener.then(stop => stop());};
  }, [host, token, config]);
  const [bindings, setBindings] = useState<Bindings>({});
  const [wheelOpen, setWheelOpen] = useState(overlayWindow);
  const [priceRequest, setPriceRequest] = useState(0);
  const [itemPreview, setItemPreview] = useState<{raw: string}>();
  const regex = useRegexLibrary();
  const [regexMenu,setRegexMenu] = useState<{command:RegexMenuCommand; revision:number}>();
  function showRegexMenu(mode: 'toggle' | OverlayLayout) {
    setRegexMenu(current => isRegexMenu(mode) ? {command:mode,revision:(current?.revision ?? 0) + 1} : undefined);
  }

  function overlayLayout(mode: 'toggle' | OverlayLayout, nextPage?: string) {
    if (nextPage) {
      setPage(nextPage);
      setConfig(false);
    }
    if (isTauri()) {
      guard(() => call('open_overlay', {mode}));
    } else {
      setPriceRequest(mode === 'price' ? request => request + 1 : 0);
      setWheelOpen(current => (mode === 'toggle' ? !current : mode === 'compact'));
      showRegexMenu(mode);
    }
  }

  function openWheelTool(nextPage: string) {
    if (nextPage === 'Price check') overlayLayout('price');
    else if (nextPage === 'Regex') overlayLayout('regex-menu');
    else overlayLayout('expand', nextPage);
  }

  const guard = (f: () => Promise<unknown>) => {
    setError('');
    void f().catch(e => setError(String(e)));
  };

  useEffect(() => {
    let live = true;
    let seq = 0;
    const reload = async () => {
      const id = ++seq;
      const [state, h, ref] = await Promise.all([
        call<Snapshot>('status'),
        call<Run[]>('history'),
        read<Run | null>('reference', null),
      ]);
      if (live && id === seq) {
        setSnap(state);
        setAnchor(performance.now());
        setTick(performance.now());
        setHistory(h);
        setReference(ref);
      }
    };
    const sub = subscribe('changed', () => guard(reload));
    guard(async () => {
      await sub;
      await reload();
      const [savedRouteRaw, connection, s, keys] = await Promise.all([
        call<string | null>('data_get', {key: 'route'}),
        read('connection', {host, token: ''}),
        call<Snapshot>('status'),
        call<Bindings>('hotkey_settings'),
      ]);
      const draft = savedRouteRaw
        ? (JSON.parse(savedRouteRaw) as {build: string; steps: Step[]})
        : {build: DEFAULT_CAMPAIGN_BUILD, steps: FULL_CAMPAIGN_STEPS};
      if (!savedRouteRaw) {
        await write('route', draft);
      }
      if (live) {
        setSteps(draft.steps);
        setBuild(draft.build);
        setHost(connection.host);
        setToken(connection.token);
        setLog(s.log);
        setReady(true);
        setBindings(keys);
      }
    });
    return () => {
      live = false;
      void sub.then(fn => fn()).catch(() => {});
    };
  }, []);

  const run = snap?.run;
  const active = !!run?.steps.length && !run.finished;

  const pastingRef = useRef(false);
  const [regexToast, setRegexToast] = useState('');

  useEffect(() => {
    if (!run?.running) return;
    let id: number | undefined;
    const sync = () => {
      if (id !== undefined) window.clearInterval(id);
      if (document.visibilityState === 'visible') {
        setTick(performance.now());
        // The clock shows whole seconds: 4 Hz keeps it accurate without re-rendering the HUD 10x a second over the game.
        id = window.setInterval(() => setTick(performance.now()), 250);
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      if (id !== undefined) window.clearInterval(id);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [run?.running]);

  const elapsed = (run?.elapsed ?? 0) + (run?.running ? Math.max(0, tick - anchor) : 0);

  useEffect(() => {
    if (!overlayWindow) return;
    const sub = subscribe<OverlayLayout>('overlay-layout', layout => {
      setWheelOpen(layout === 'compact');
      setPriceRequest(layout === 'price' ? request => request + 1 : 0);
      showRegexMenu(layout);
    });
    return () => {
      void sub.then(f => f());
    };
  }, []);

  // In game, clicking anywhere outside a popup returns to the game and hides it,
  // unless a regex paste is currently handing focus back to PoE 2 (A4).
  useEffect(() => {
    // The price check closes the same way (like Awakened PoE Trade), so the next Ctrl+D copies a fresh item.
    if (!overlayWindow || !isTauri() || !(wheelOpen || regexMenu || priceRequest > 0)) return;
    const onBlur = () => {
      if (!pastingRef.current) overlayLayout('hide');
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [wheelOpen, regexMenu, priceRequest > 0]);

  useEffect(() => {
    if (!isTauri()) return;
    let clearTimer: number | undefined;
    const sub = subscribe<string>('regex-hotkey-error', message => {
      setError(message);
      setRegexToast(message);
      if (clearTimer !== undefined) window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => setRegexToast(''), 5000);
    });
    return () => {
      if (clearTimer !== undefined) window.clearTimeout(clearTimer);
      void sub.then(stop => stop());
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (overlayWindow || wheelOpen || priceRequest || regexMenu) && !e.defaultPrevented) {
        overlayLayout('hide');
        return;
      }
      if (isTauri() || hudMode || e.repeat) return;
      if (!(e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable="true"]'))) {
        const category = Object.entries(regex.library.categoryKeys ?? {}).find(([,key]) => isChord(e,key))?.[0];
        const favorite = Object.entries(regex.library.favoriteKeys ?? {}).find(([,key]) => isChord(e,key))?.[0];
        const quickId = isChord(e,regex.library.quickKey ?? '') ? regex.library.quickId : favorite;
        const entry = quickId && regex.library.entries.find(item => item.id === quickId);
        if (category || entry) {
          e.preventDefault();
          if (category) overlayLayout(`regex-custom:${category}`);
          else if (entry) guard(() => navigator.clipboard.writeText(entry.query));
          return;
        }
      }
      for (const command of ['regex-menu', ...regexCategoryCommands, 'regex-quick'] as const) {
        const key = bindings[command]?.key;
        if (!key || !isChord(e,key)) continue;
        e.preventDefault();
        if (command === 'regex-quick') {
          const entry = regex.library.entries.find(item => item.id === regex.library.quickId);
          if (entry) guard(() => navigator.clipboard.writeText(entry.query));
        } else overlayLayout(command);
        return;
      }
      if (
        e.shiftKey &&
        !e.altKey &&
        !e.metaKey &&
        e.code === 'Space' &&
        !(e.target as HTMLElement).closest('input,textarea,select,[contenteditable="true"]')
      ) {
        e.preventDefault();
        overlayLayout('toggle');
        return;
      }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyD') {
        e.preventDefault();
        overlayLayout('price');
        return;
      }
      if (!e.ctrlKey || !e.shiftKey) return;
      if (e.code === 'F9') {
        e.preventDefault();
        void call('action', {kind: 'split'});
      } else if (e.code === 'F10') {
        e.preventDefault();
        void call('hud', {mode: snap?.hudVisible ? 'hide' : 'view'});
      } else if (e.code === 'F8') {
        e.preventDefault();
        void call('hud', {mode: snap?.edit ? 'view' : 'edit'});
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snap?.hudVisible, snap?.edit, wheelOpen, priceRequest, regexMenu, regex.library, bindings]);

  const current = run?.steps[run.times.length];
  const nextStep = run?.steps[run.times.length + 1];
  const matchingReference =
    reference &&
    reference.build === (run?.build || build) &&
    sameRoute(reference.steps, run?.steps.length ? run.steps : steps)
      ? reference
      : null;
  const best =
    matchingReference ??
    history
      .filter(h => h.build === (run?.build || build) && sameRoute(h.steps, run?.steps.length ? run.steps : steps))
      .sort((a, b) => a.elapsed - b.elapsed)[0];
  const last = (run?.times.length ?? 0) - 1;
  const delta = best && last >= 0 ? run!.times[last] - best.times[last] : null;
  const deltaText = delta === null ? '' : (delta < 0 ? '−' : '+') + clock(Math.abs(delta));

  const act = (kind: string) =>
    guard(async () => {
      if (kind === 'start') await write('route', {steps, build});
      await call('action', {kind, steps: kind === 'start' ? steps : null, build: kind === 'start' ? build : null});
      // Only after the engine accepted the start or reset, so a refused start keeps the ticks.
      if (kind === 'start' || kind === 'reset') await import('./helperBands').then(m => m.resetBandChecks());
      // Every open window (mini guide included) drops its saved position with the run.
      if (kind === 'reset') await broadcast('campaign-run-reset');
    });

  const showHud = (mode: string) => guard(() => call('hud', {mode}));

  async function applyRouteHints(nextSteps: Step[]) {
    await write('route', {build, steps: nextSteps});
    setSteps(nextSteps);
  }

  function panel(label:'guide'|'skills'|'hud'){
    if(isTauri())guard(()=>call('toggle_panel',{label}));
    else if(label==='hud')showHud(snap?.hudVisible?'hide':'view');
    else window.open('?hud&'+label,'exile-'+label,'popup,width='+(label==='guide'?306:1160)+',height='+(label==='guide'?220:660));
  }
  if(guideMode)return <div className="hud mini-guide" ref={hudRoot} onMouseDown={e=>{
    if(snap?.edit && e.button===0 && !(e.target as HTMLElement).closest('button'))startWindowDrag();
  }}><Suspense fallback={null}><MiniGuide steps={run?.steps.length&&!run.finished?run.steps:steps} defaults={FULL_CAMPAIGN_STEPS} index={run?.times.length??0} observed={snap?.zone??''} finished={!!run?.finished} logStatus={!snap?'Connecting…':snap.logError?'Could not read Client.txt · check the path':!snap.log?'Connect Client.txt in Settings':!snap.zone?'Waiting for a zone entry in Client.txt':undefined} onSplit={run?.running?()=>act('split'):undefined}/></Suspense>{(regexToast || error)&&<small role="alert" className="ov-toast">{regexToast || error}</small>}</div>;
  if (skillsMode) return <div ref={hudRoot} className="hud skills-window" style={{width:Math.min(1160,window.screen.availWidth)}} onMouseDown={e=>snap?.edit && !(e.target as HTMLElement).closest("button,select,summary,option,label") && startWindowDrag()}><SkillPlan run={run} zone={snap?.zone}/></div>;
  if (hudMode) {
    const totalSteps = run?.steps.length ?? 0;
    const doneSteps = run?.times.length ?? 0;
    const pct = totalSteps ? Math.min(100, Math.round((doneSteps / totalSteps) * 100)) : 0;
    const actLabel = current ? ACT_META[detectStepAct(current)].shortLabel : 'HUD';
    const kind = current ? classifyStepKind(current) : 'zone';

    return (
      <div
        ref={hudRoot}
        className="hud"
        onMouseDown={e => {
          if (snap?.edit && e.button === 0 && !(e.target as HTMLElement).closest('button,select,input,label,.hud-presets')) {
            startWindowDrag();
          }
        }}
      >
        <div className="hud-progress-rail">
          <div className="hud-progress-fill" style={{width: `${pct}%`}} />
        </div>
        <div className="hudtop">
          <b>{actLabel} · EXILE DESK</b>
          <span>{snap?.edit ? 'Moving' : displayZone(snap?.zone ?? '') || (totalSteps ? `${doneSteps}/${totalSteps}` : 'Practice')}</span>
        </div>
        <div className="hudtime">
          <span>{clock(elapsed)}</span>
          {deltaText && <small className={delta !== null && delta <= 0 ? 'delta-pos' : 'delta-neg'}>{deltaText}</small>}
        </div>
        <div className="hud-current-row">
          <StepKindIcon kind={kind} size={17} />
          <strong>{current?.name || (run?.finished ? 'Finish' : 'Waiting for zone entry')}</strong>
        </div>
        <CampaignLevel zone={snap?.zone} edit={!!snap?.edit}/><CampaignRewardHint zone={snap?.zone || (run ? stepLocations(run.steps)[run.times.length] : undefined)} />
        <HudStepHint run={run} hint={current?.hint} zone={snap?.zone} />
        {nextStep && !run?.finished && (
          <div className="hud-next-line">
            <span>Next →</span>
            <span>{nextStep.name}</span>
          </div>
        )}
        <div className="hud-panel-tools"><button onClick={()=>panel('guide')}>Mini guide</button><button onClick={()=>panel('skills')}>Links</button><button title="Info bars on/off (Ctrl+Shift+F7). F2 only narrows the game window" onClick={()=>guard(()=>call('set_help_bars',{}))}>Info bars</button></div>
        <HudPresets editing={!!snap?.edit} zone={snap?.zone} onLock={() => showHud('view')} />
        {(regexToast || error) && <small role="alert" className="ov-toast">{regexToast || error}</small>}
      </div>
    );
  }

  const price = priceRequest > 0 && (
    <Suspense fallback={null}>
      <QuickPrice
        key={priceRequest}
        host={host}
        token={token}
        shortcut={shortcutLabel(bindings.price?.key ?? 'Control+D')}
        onClose={() => overlayLayout('hide')}
        onItems={raw => {
          setItemPreview({raw});
          overlayLayout('expand', 'Craft');
        }}
      />
    </Suspense>
  );
  const regexPopup = regexMenu && <RegexMenu key={regexMenu.revision} library={regex.library} update={regex.update} command={regexMenu.command}
    onPasteStart={() => {pastingRef.current = true;}}
    onPasteEnd={() => {window.setTimeout(() => {pastingRef.current = false;}, 350);}}
    onClose={() => overlayLayout('hide')} onEdit={() => overlayLayout('expand','Library')}/>;

  return (
    <>
      {isTauri() && !overlayWindow && <DesktopCloseDialog />}
      {overlayWindow && wheelOpen && (
        <QuickWheel tools={WHEEL_TOOLS} open={openWheelTool} onClose={() => overlayLayout('hide')} />
      )}
      {overlayWindow && price}
      {overlayWindow && regexPopup}
      {!overlayWindow && (
        <TradeWhisperTray whispers={tradeWhispers.whispers} onDismiss={tradeWhispers.dismiss} />
      )}
      <div className={overlayWindow ? 'app app-overlay' : 'app'} hidden={overlayWindow && (wheelOpen || priceRequest > 0 || !!regexMenu)}>
        <aside>
          <button
            className="brand"
            onClick={() => {
              setPage('Tools');
              setConfig(false);
            }}
          >
            <CurrencyIcon id="waystone" size={28} />
            <span>Exile Desk<small>Path of Exile 2</small></span>
          </button>
          <nav aria-label="App sections">
            {NAV_GROUPS.map(group => (
              <div className="nav-group" key={group.label}>
                <small className="nav-label">{group.label}</small>
                {TABS.filter(tab => group.ids.includes(tab.id)).map(tab => (
                  <button
                    key={tab.id}
                    className={page === tab.id && !config ? 'nav on' : 'nav'}
                    aria-current={page === tab.id && !config ? 'page' : undefined}
                    onClick={() => {
                      setPage(tab.id);
                      setConfig(false);
                    }}
                  >
                    <CurrencyIcon id={tab.icon} size={18} />
                    <span>{tab.id}</span>
                  </button>
                ))}
              </div>
            ))}
          </nav>
          <button className={config ? 'settings on' : 'settings'} onClick={() => setConfig(!config)}>
            <UiIcon name="settings" size={18}/>
            <span>Settings</span>
          </button>
        </aside>

        <main key={config ? "config" : page === "Market" ? "market" : league}>
          <header>
            <div>
              <h1>{config ? 'Settings' : page === 'Tools' ? 'All sections' : page}</h1>
              <small className="header-meta">
                {config
                  ? 'Connections, hotkeys and info bars'
                  : active
                    ? `Run: ${run?.build} · ${clock(elapsed)}`
                    : TABS.find(tab => tab.id === page)?.desc}
              </small>
            </div>
            <div className="toolbar">
              {league && (
                <label className="header-league" title="One league for the market, price check, crafting and overlay">
                  <span>League</span>
                  <select
                    aria-label="Active league"
                    value={league}
                    onChange={e => {
                      const next = e.target.value;
                      setLeague(next);
                      guard(() => setManualLeague(next));
                    }}
                  >
                    {[...new Set([league, ...leagueOptions])].filter(Boolean).map(name => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                </label>
              )}
              <div className="header-windows" role="group" aria-label="In-game windows">
                {overlayWindow ? (
                  <>
                    <button onClick={() => overlayLayout('compact')} title="Back to the quick pick"><UiIcon name="overlay"/><span>Quick pick</span></button>
                    <button className="ui-icon-btn" onClick={() => overlayLayout('hide')} aria-label="Close game overlay" title="Close (Esc)"><UiIcon name="close"/></button>
                  </>
                ) : (
                  <button onClick={() => overlayLayout('toggle')} title="Open the in-game overlay"><UiIcon name="overlay"/><span>Overlay</span></button>
                )}
                <button onClick={()=>panel('guide')} title="Mini guide over the game"><UiIcon name="guide"/><span>Guide</span></button>
                <button onClick={()=>panel('hud')} title="Run timer over the game"><UiIcon name="timer"/><span>Timer</span></button>
                <button onClick={()=>panel('skills')} title="Gem links over the game"><UiIcon name="links"/><span>Links</span></button>
                <button title="Info bars on/off (Ctrl+Shift+F7). F2 only narrows the game window" onClick={()=>isTauri()?guard(()=>call('set_help_bars',{})):window.open('?band=bottom&role=all','exile-band','popup,width=1500,height=280')}><UiIcon name="bars"/><span>Bars</span></button>
              </div>
            </div>
          </header>

          {error && <p role="alert">{error}</p>}

          {config ? (
            <div className="settings-page">
              <Card title="Game log" sub={snap?.log ? <span className="ui-badge ui-badge-positive">Connected</span> : 'Needed for zone tracking and auto-splits'}
                help={<><p>Exile Desk reads the game's Client.txt to know your zone, level and trade whispers. It never reads game memory.</p><p>Use the full path only if the game is installed in a non-standard folder.</p></>}>
                <div className="ui-row">
                  <button type="button" className="primary" onClick={() => guard(async () => setLog(await call<string>('detect_client_log')))}>
                    {isTauri() ? 'Find automatically' : 'Choose Client.txt'}
                  </button>
                </div>
                <label>
                  Path to Client.txt
                  <div className="settings-inline">
                    <input value={log} onChange={e => setLog(e.target.value)}
                      placeholder="C:\Program Files (x86)\Grinding Gear Games\Path of Exile 2\logs\Client.txt"/>
                    <button onClick={() => guard(() => call('set_log', {path: log.trim()}))}>Connect</button>
                  </div>
                </label>
                {snap?.log && <small className="settings-path">{snap.log}</small>}
              </Card>

              <Card title="Market server" sub="Prices, history and item cards"
                help={<p>The bundled server runs on this PC (127.0.0.1:4178). Point to another address only if you host your own; remote addresses must use HTTPS.</p>}>
                <div className="settings-grid">
                  <label>Address<input value={host} onChange={e => setHost(e.target.value)}/></label>
                  <label>Access key<input type="password" value={token} onChange={e => setToken(e.target.value)} placeholder="Not needed locally"/></label>
                </div>
                <button onClick={() => guard(async () => {
                  const u = new URL(host);
                  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) {
                    throw Error('Remote connections require HTTPS');
                  }
                  await write('connection', {host: u.origin, token});
                  setHost(u.origin);
                  setConfig(false);
                })}>Save connection</button>
              </Card>

              <Card title="League" sub="Used by the market, price check, crafting and overlay">
                <label>App league<select value={league} onChange={e => {const next = e.target.value; setLeague(next); guard(() => setManualLeague(next));}}>
                  {[...new Set([league, ...leagueOptions])].filter(Boolean).map(name => <option key={name}>{name}</option>)}
                </select></label>
              </Card>

              <Card title="Character"><CampaignLevel edit/></Card>
              <Card title="Info bars"><Suspense fallback={null}><BandSettings/></Suspense></Card>
              <Card title="Hotkeys"><HotkeySettings bindings={bindings} onChange={setBindings}/></Card>
              <Card title="Regex hotkeys">
                <RegexSettings compact library={regex.library} update={regex.update} bindings={bindings} onBindings={setBindings}/>
              </Card>
            </div>
          ) : page === 'Builds' ? <Suspense fallback={LoadingFallback}><BuildsPage/></Suspense> : page === 'Info bars' ? <Suspense fallback={LoadingFallback}><InfoBarsPage bindings={bindings} onBindings={setBindings}/></Suspense> : page === 'Reward prices' ? <Suspense fallback={LoadingFallback}><RewardPricesPage bindings={bindings} onBindings={setBindings}/></Suspense> : page === 'Farming' ? <Suspense fallback={LoadingFallback}><FarmStrategies/></Suspense> : page === 'Tools' ? (
            <div className="sections-home">
              {bindings.dashboard && !bindings.dashboard.error && (
                <p className="sections-hint">In game: tap <kbd className="ui-kbd">{shortcutLabel(bindings.dashboard.key)}</kbd> for the quick pick, or hold it and release over a section.</p>
              )}
              {NAV_GROUPS.map(group => (
                <section className="ui-card" key={group.label}>
                  <span className="ui-label">{group.label}</span>
                  <div className="tiles">
                    {TABS.filter(tab => group.ids.includes(tab.id)).map(tab => (
                      <button key={tab.id} onClick={() => setPage(tab.id)}>
                        <CurrencyIcon id={tab.icon} size={36} />
                        <span><strong>{tab.id}</strong><small>{tab.desc}</small></span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : page === 'Vaal Street' ? <Suspense fallback={LoadingFallback}><VaalStreetPage bindings={bindings} onBindings={setBindings}/></Suspense>
          : page === 'Market' ? (
            <Suspense fallback={LoadingFallback}><MarketPage host={host} token={token} /></Suspense>
          ) : page === 'Instilling' ? (
            <Suspense fallback={LoadingFallback}><Instilling host={host} token={token} /></Suspense>
          ) : page === 'Ritual' ? (
            <Suspense fallback={LoadingFallback}><Ritual host={host} token={token} /></Suspense>
          ) : page === 'Conveyor' ? (
            <Suspense fallback={LoadingFallback}>
              <StashConveyor
                host={host}
                token={token}
                league={league || 'Runes of Aldur'}
                onSimulateWhisper={tradeWhispers.simulateDemo}
              />
            </Suspense>
          ) : page === 'References' ? (
            <Suspense fallback={LoadingFallback}><ReferencesPage /></Suspense>
          ) : page === 'Notes' ? (
            <Suspense fallback={LoadingFallback}><Notes /></Suspense>
          ) : page === 'Library' || page === 'Craft' ? (
            <Suspense fallback={LoadingFallback}><Library bindings={bindings} onBindings={setBindings} host={host} token={token} key={page} craft={page === 'Craft'} regex={regex} preview={page === 'Craft' ? itemPreview : undefined}/></Suspense>
          ) : (
            <CampaignTracker
              snap={snap}
              run={run}
              active={active}
              elapsed={elapsed}
              best={best}
              matchingReference={matchingReference}
              delta={delta}
              deltaText={deltaText}
              ready={ready}
              build={build}
              steps={steps}
              history={history}
              reference={reference}
              onSetBuild={setBuild}
              onSetSteps={setSteps}
              onApplyHints={applyRouteHints}
              onAction={act}
              onGuard={guard}
              onOpenHud={() => showHud(snap?.hudVisible && !isTauri() ? 'hide' : 'view')}
            />
          )}
        </main>

        {!isTauri() && snap?.hudVisible && (
          <FloatingHudPreview
            elapsed={elapsed}
            deltaText={deltaText}
            current={current}
            nextStep={nextStep}
            run={run}
            zone={snap.zone}
            edit={snap.edit}
            onSplit={() => act('split')}
            onToggleEdit={() => showHud(snap.edit ? 'view' : 'edit')}
            onClose={() => showHud('hide')}
            onSimulateZone={z => guard(() => call('simulate_zone', {zone: z}))}
          />
        )}
        {!isTauri() && wheelOpen && (
          <div className="wheel-preview">
            <QuickWheel tools={WHEEL_TOOLS} open={openWheelTool} onClose={() => overlayLayout('hide')} />
          </div>
        )}
        {!isTauri() && price && <div className="wheel-preview">{price}</div>}
        {!isTauri() && regexPopup && <div className="wheel-preview">{regexPopup}</div>}
      </div>
    </>
  );
}

export default App;
