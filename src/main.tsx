import {CampaignLevel} from './campaignLevel';
import {CampaignRewardHint} from './campaignRewardHint';
import {stepLocations} from '../shared/campaignGuide';
import React, {Suspense, lazy, useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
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
import './style.css';
import './overlay.css';

// Lazy-loaded heavy tabs & optional windows so HUD, overlay, and helper bands stay lightweight (F2).
const MiniGuide = lazy(() => import('./miniGuide').then(m => ({default: m.MiniGuide})));
const FarmStrategies = lazy(() => import('./farmStrategies').then(m => ({default: m.FarmStrategies})));
const BandSettings = lazy(() => import('./helperBands').then(m => ({default: m.BandSettings})));
const HelperBand = lazy(() => import('./helperBands').then(m => ({default: m.HelperBand})));
const Instilling = lazy(() => import('./instilling').then(m => ({default: m.Instilling})));
const MarketPage = lazy(() => import('./market').then(m => ({default: m.MarketPage})));
const QuickPrice = lazy(() => import('./quickPrice').then(m => ({default: m.QuickPrice})));
const ReferencesPage = lazy(() => import('./references').then(m => ({default: m.ReferencesPage})));
const Ritual = lazy(() => import('./ritual').then(m => ({default: m.Ritual})));
const StashConveyor = lazy(() => import('./stashConveyor').then(m => ({default: m.StashConveyor})));
const Library = lazy(() => import('./tools').then(m => ({default: m.Library})));
const Notes = lazy(() => import('./tools').then(m => ({default: m.Notes})));
import {TradeWhisperTray, useTradeWhispers} from './tradeWhispers';
const LoadingFallback = <p className="muted" style={{padding: 16}}>Загрузка раздела…</p>;

const guideMode = new URLSearchParams(location.search).has('guide');
const skillsMode = new URLSearchParams(location.search).has('skills');
const hudMode = guideMode || skillsMode || new URLSearchParams(location.search).has('hud');
const overlayWindow = new URLSearchParams(location.search).has('overlay');
if (hudMode || overlayWindow) document.documentElement.dataset.window = 'overlay';
if (hudMode) document.documentElement.dataset.hud = '1';

const TABS = [
  {id: 'Кампания', icon: 'waystone', desc: 'Маршрут по актам, отслеживание зон и HUD'},
  {id: 'Рынок', icon: 'divine', desc: 'История обменов, расчёт перепродажи и поиск на Trade'},
  {id: 'Конвейер', icon: 'chaos', desc: 'Пакетная оценка тайника и помощник роллинга Tablets/Waystones'},
  {id: 'Крафт', icon: 'regal', desc: 'Рецепты, тренировка, список покупок и сравнение предметов'},
  {id: 'Библиотека', icon: 'chaos', desc: 'Regex для поиска в игре: собрать, сохранить и вставить по клавише'},
  {id: 'Ритуал', icon: 'whittling', desc: 'Визуальный подбор наград за Tribute'},
  {id: 'Зачарование', icon: 'Solar Amulet', desc: 'Подбор пассивки на амулет и список Liquid Emotions'},
  {id: 'Справочники', icon: 'exalted', desc: 'Классы, бонусы, руны и убежища'},
  {id: 'Фарм', icon:'waystone', desc:'Механики, атлас и порядок фарма'},
  {id: 'Заметки', icon: 'vaal', desc: 'Заметки и чек-листы'},
] as const;

const NAV_GROUPS: {label: string; ids: readonly string[]}[] = [
  {label: 'В игре', ids: ['Кампания', 'Библиотека']},
  {label: 'Торговля и крафт', ids: ['Рынок', 'Конвейер', 'Крафт', 'Ритуал', 'Зачарование','Фарм']},
  {label: 'Справка', ids: ['Справочники', 'Заметки']},
];

const WHEEL_TOOLS = [{id:'Regex',icon:'alchemy'}, {id:'Проверка',icon:'divine'}, ...TABS.slice(0, 8)];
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

const DEFAULT_CAMPAIGN_BUILD = 'Кампания до Атласа · 0.5.5';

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
    <h2 id="desktop-close-title">Закрыть Exile Desk?</h2>
    <p>Оверлей и хоткеи выключатся. Сервер рынка можно оставить в фоне.</p>
    {error && <p role="alert">{error}</p>}
    <div className="actions">
      <button type="button" className="primary" disabled={pending} onClick={() => void close(true)}>Закрыть вместе с сервером</button>
      <button type="button" disabled={pending} onClick={() => void close(false)}>Оставить сервер в фоне</button>
      <button type="button" autoFocus disabled={pending} onClick={() => dialog.current?.close()}>Отмена</button>
    </div>
  </dialog>;
}

function initialSavedPage(): string {
  try {
    const saved = window.localStorage.getItem('exile-desk:last-page');
    if (saved === 'Предметы') return 'Крафт';
    if (saved && (saved === 'Инструменты' || TABS.some(tab => tab.id === saved))) return saved;
  } catch {
    // ignore storage errors
  }
  return 'Кампания';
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
    if (nextPage === 'Проверка') overlayLayout('price');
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
        id = window.setInterval(() => setTick(performance.now()), 100);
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
    if (!overlayWindow || !isTauri() || !(wheelOpen || regexMenu)) return;
    const onBlur = () => {
      if (!pastingRef.current) overlayLayout('hide');
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [wheelOpen, regexMenu]);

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
      if (!e.ctrlKey || !e.shiftKey) return;
      if (e.code === 'KeyE') {
        e.preventDefault();
        overlayLayout('price');
      } else if (e.code === 'F9') {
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
  }}><Suspense fallback={null}><MiniGuide steps={run?.steps.length&&!run.finished?run.steps:steps} defaults={FULL_CAMPAIGN_STEPS} index={run?.times.length??0} observed={snap?.zone??''} finished={!!run?.finished} logStatus={!snap?'Подключение…':snap.logError?'Не удалось прочитать Client.txt · проверь путь':!snap.log?'Подключи Client.txt в настройках':!snap.zone?'Жду вход в зону из Client.txt':undefined} onSplit={run?.running?()=>act('split'):undefined}/></Suspense>{(regexToast || error)&&<small role="alert" className="ov-toast">{regexToast || error}</small>}</div>;
  if (skillsMode) return <div ref={hudRoot} className="hud skills-window" style={{width:Math.min(1160,window.screen.availWidth)}} onMouseDown={e=>snap?.edit && !(e.target as HTMLElement).closest("button,select,summary,option,label") && startWindowDrag()}><SkillPlan run={run}/></div>;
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
          <span>{snap?.edit ? 'Перемещение' : displayZone(snap?.zone ?? '') || (totalSteps ? `${doneSteps}/${totalSteps}` : 'Практика')}</span>
        </div>
        <div className="hudtime">
          <span>{clock(elapsed)}</span>
          {deltaText && <small className={delta !== null && delta <= 0 ? 'delta-pos' : 'delta-neg'}>{deltaText}</small>}
        </div>
        <div className="hud-current-row">
          <StepKindIcon kind={kind} size={17} />
          <strong>{current?.name || (run?.finished ? 'Финиш' : 'Ожидание входа в зону')}</strong>
        </div>
        <CampaignLevel zone={snap?.zone} edit={!!snap?.edit}/><CampaignRewardHint zone={snap?.zone || (run ? stepLocations(run.steps)[run.times.length] : undefined)} />
        <HudStepHint run={run} hint={current?.hint} />
        {nextStep && !run?.finished && (
          <div className="hud-next-line">
            <span>Далее →</span>
            <span>{nextStep.name}</span>
          </div>
        )}
        <div className="hud-panel-tools"><button onClick={()=>panel('guide')}>Мини-гид</button><button onClick={()=>panel('skills')}>Связки</button><button title="Инфо-полосы вкл/выкл (Ctrl+Shift+F7). F2 только сужает окно игры" onClick={()=>guard(()=>call('set_help_bars',{}))}>Инфо-полосы</button></div>
        <HudPresets editing={!!snap?.edit} onLock={() => showHud('view')} />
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
        shortcut={shortcutLabel(bindings.price?.key ?? 'Control+Shift+E')}
        onClose={() => overlayLayout('hide')}
        onItems={raw => {
          setItemPreview({raw});
          overlayLayout('expand', 'Крафт');
        }}
      />
    </Suspense>
  );
  const regexPopup = regexMenu && <RegexMenu key={regexMenu.revision} library={regex.library} update={regex.update} command={regexMenu.command}
    onPasteStart={() => {pastingRef.current = true;}}
    onPasteEnd={() => {window.setTimeout(() => {pastingRef.current = false;}, 350);}}
    onClose={() => overlayLayout('hide')} onEdit={() => overlayLayout('expand','Библиотека')}/>;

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
              setPage('Инструменты');
              setConfig(false);
            }}
          >
            <CurrencyIcon id="waystone" size={28} />
            <span>Exile Desk<small>Path of Exile 2</small></span>
          </button>
          <nav aria-label="Разделы приложения">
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
            <span aria-hidden="true">⚙</span>
            <span>Настройки</span>
          </button>
        </aside>

        <main key={config ? "config" : page === "Рынок" ? "market" : league}>
          <header>
            <div>
              <h1>{config ? 'Настройки' : page}</h1>
              <small className="header-meta">
                {config
                  ? 'Подключения, горячие клавиши и инфо-полосы'
                  : active
                    ? `Забег: ${run?.build} · ${clock(elapsed)}`
                    : TABS.find(tab => tab.id === page)?.desc}
              </small>
            </div>
            <div className="toolbar">
              {league && (
                <label className="header-league" title="Единая лига для рынка, прайс-чека, крафта и оверлея">
                  <span>Лига</span>
                  <select
                    aria-label="Активная лига"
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
              {overlayWindow ? (
                <>
                  <button onClick={() => overlayLayout('compact')}>Быстрый выбор</button>
                  <button onClick={() => overlayLayout('hide')} aria-label="Закрыть игровой оверлей">
                    ×
                  </button>
                </>
              ) : (
                <button onClick={() => overlayLayout('toggle')}>Игровой оверлей</button>
              )}
              <button onClick={()=>panel('guide')}>Мини-гид</button>
              <button onClick={()=>panel('hud')}>HUD таймера</button>
              <button onClick={()=>panel('skills')}>Связки</button>
              <button title="Инфо-полосы вкл/выкл (Ctrl+Shift+F7). F2 только сужает окно игры" onClick={()=>isTauri()?guard(()=>call('set_help_bars',{})):window.open('?band=bottom&role=all','exile-band','popup,width=1500,height=280')}>Инфо-полосы</button>
            </div>
          </header>

          {error && <p role="alert">{error}</p>}

          {config ? (
            <section>
              <h2>Подключения</h2>
              <div className="actions">
                <button
                  type="button"
                  className="primary"
                  onClick={() =>
                    guard(async () => {
                      const detected = await call<string>('detect_client_log');
                      setLog(detected);
                    })
                  }
                >
                  {isTauri() ? 'Найти Client.txt автоматически' : 'Выбрать файл Client.txt'}
                </button>
              </div>
              <label>
                Журнал игры · полный путь к Client.txt (если установлен в нестандартную папку)
                <input
                  value={log}
                  onChange={e => setLog(e.target.value)}
                  placeholder="C:\Program Files (x86)\Grinding Gear Games\Path of Exile 2\logs\Client.txt"
                />
              </label>
              <button onClick={() => guard(() => call('set_log', {path: log.trim()}))}>Подключить указанный путь</button>
              {snap?.log && <p>Подключён: {snap.log}</p>}

              <label>
                Адрес рыночного сервера
                <input value={host} onChange={e => setHost(e.target.value)} />
              </label>
              <label>
                Ключ доступа
                <input type="password" value={token} onChange={e => setToken(e.target.value)} />
              </label>
              <button
                onClick={() =>
                  guard(async () => {
                    const u = new URL(host);
                    if (
                      u.protocol !== 'https:' &&
                      !(u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))
                    ) {
                      throw Error('Для удалённого подключения нужен HTTPS');
                    }
                    await write('connection', {host: u.origin, token});
                    setHost(u.origin);
                    setConfig(false);
                  })
                }
              >
                Сохранить подключение
              </button>
              <CampaignLevel edit/><Suspense fallback={null}><BandSettings/></Suspense><label>Лига приложения<select value={league} onChange={e => {const next = e.target.value; setLeague(next); guard(() => setManualLeague(next));}}>
                {[...new Set([league, ...leagueOptions])].filter(Boolean).map(name => <option key={name}>{name}</option>)}
              </select></label>
              <HotkeySettings bindings={bindings} onChange={setBindings} />
              <RegexSettings compact library={regex.library} update={regex.update} bindings={bindings} onBindings={setBindings}/>
            </section>
          ) : page === 'Фарм' ? <Suspense fallback={LoadingFallback}><FarmStrategies/></Suspense> : page === 'Инструменты' ? (
            <section>
              <div className="sectionhead">
                <h2>Быстрый выбор раздела</h2>
                {bindings.dashboard && !bindings.dashboard.error && (
                  <small>Игровой оверлей · {shortcutLabel(bindings.dashboard.key)}</small>
                )}
              </div>
              <div className="tiles">
                {TABS.map(tab => (
                  <button key={tab.id} onClick={() => setPage(tab.id)}>
                    <CurrencyIcon id={tab.icon} size={42} />
                    <strong>{tab.id}</strong>
                    <small>{tab.desc}</small>
                  </button>
                ))}
              </div>
            </section>
          ) : page === 'Рынок' ? (
            <Suspense fallback={LoadingFallback}><MarketPage host={host} token={token} /></Suspense>
          ) : page === 'Зачарование' ? (
            <Suspense fallback={LoadingFallback}><Instilling host={host} token={token} /></Suspense>
          ) : page === 'Ритуал' ? (
            <Suspense fallback={LoadingFallback}><Ritual host={host} token={token} /></Suspense>
          ) : page === 'Конвейер' ? (
            <Suspense fallback={LoadingFallback}>
              <StashConveyor
                host={host}
                token={token}
                league={league || 'Runes of Aldur'}
                onSimulateWhisper={tradeWhispers.simulateDemo}
              />
            </Suspense>
          ) : page === 'Справочники' ? (
            <Suspense fallback={LoadingFallback}><ReferencesPage /></Suspense>
          ) : page === 'Заметки' ? (
            <Suspense fallback={LoadingFallback}><Notes /></Suspense>
          ) : page === 'Библиотека' || page === 'Крафт' ? (
            <Suspense fallback={LoadingFallback}><Library bindings={bindings} onBindings={setBindings} host={host} token={token} key={page} craft={page === 'Крафт'} regex={regex} preview={page === 'Крафт' ? itemPreview : undefined}/></Suspense>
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

const bandPosition = new URLSearchParams(location.search).get('band');
createRoot(document.getElementById('root')!).render(
  bandPosition
    ? <Suspense fallback={null}><HelperBand position={bandPosition === 'top' ? 'top' : 'bottom'}/></Suspense>
    : <App />,
);
