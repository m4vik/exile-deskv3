import React from 'react';
import {invoke} from '@tauri-apps/api/core';
import {emit as tauriEmit, listen as tauriListen} from '@tauri-apps/api/event';
import {getCurrentWindow} from '@tauri-apps/api/window';
import {parseClientLogLine, resolveZoneAdvance, shouldAutoStart} from '../shared/campaignTracker';
import {createLogLineBuffer} from '../shared/clientLogTail';
import {enterLocation, type LocationTiming} from '../shared/campaignLocationTimes';
import {regexLibraryKey} from '../shared/regexLibrary';

export type Step = {name: string; zone: string; hint: string; mini?: string; pobActions?:import('../shared/gemProgress').GemAction[]};
export type Run = LocationTiming & {build: string; steps: Step[]; times: number[]; elapsed: number; running: boolean; finished: boolean};
export type Snapshot = {run: Run; zone: string; log: string; logError: string | null; edit: boolean; hudVisible?: boolean};

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

const bus = new EventTarget();
const STORAGE_PREFIX = 'exile-desk:';

const DEFAULT_HOTKEYS: Record<string, {key: string; error: string | null}> = {
  dashboard: {key: 'Control+Shift+Space', error: null},
  price: {key: 'Control+D', error: null},
  split: {key: 'Control+Shift+F9', error: null},
  toggle: {key: 'Control+Shift+F10', error: null},
  edit: {key: 'Control+Shift+F8', error: null},
  'help-bars': {key: 'Control+Shift+F7', error: null},
  rewards: {key: 'Control+Shift+E', error: null},
  'map-mods': {key: 'Control+Shift+M', error: null},

  'regex-menu': {key: 'Control+Shift+R', error: null},
  'regex-quick': {key: 'Control+Shift+Y', error: null},
  'regex-category-1': {key: '', error: null},
  'regex-category-2': {key: '', error: null},
  'regex-category-3': {key: '', error: null},
};

type WebEngine = {
  run: Run;
  since: number | null;
  zone: string;
  log: string;
  logError: string | null;
  edit: boolean;
  hudVisible: boolean;
};

function emptyRun(): Run {
  return {build: '', steps: [], times: [], elapsed: 0, running: false, finished: false};
}

function loadRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(STORAGE_PREFIX + key);
  } catch {
    return null;
  }
}

function saveRaw(key: string, value: string): void {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, value);
  } catch {
    // ignore storage quota failures in private mode
  }
}

const webEngine: WebEngine = (() => {
  const savedRunRaw = typeof window !== 'undefined' ? loadRaw('run') : null;
  let run = emptyRun();
  if (savedRunRaw) {
    try {
      const parsed = JSON.parse(savedRunRaw) as Run;
      run = {...emptyRun(), ...parsed, running: false};
    } catch {
      run = emptyRun();
    }
  }
  const log = typeof window !== 'undefined' ? loadRaw('log') ?? '' : '';
  return {run, since: null, zone: '', log, logError: null, edit: false, hudVisible: false};
})();

function webElapsed(): number {
  return webEngine.run.elapsed + (webEngine.since !== null ? Math.max(0, performance.now() - webEngine.since) : 0);
}

function webSnapshotRun(): Run {
  return {...webEngine.run, elapsed: Math.round(webElapsed())};
}

function saveWebRun(): void {
  saveRaw('run', JSON.stringify(webSnapshotRun()));
}

function getWebHistory(): Run[] {
  const raw = loadRaw('__history__');
  if (!raw) return [];
  try {
    return JSON.parse(raw) as Run[];
  } catch {
    return [];
  }
}

function pushWebHistory(run: Run): void {
  const next = [run, ...getWebHistory()].slice(0, 50);
  saveRaw('__history__', JSON.stringify(next));
}

function emitLocal(event: string): void {
  bus.dispatchEvent(new CustomEvent(event));
}

function webSplitTo(targetIdx: number): void {
  if (!webEngine.run.running) return;
  if (targetIdx < webEngine.run.times.length || targetIdx >= webEngine.run.steps.length) return;
  const next = webSnapshotRun();
  const times = [...next.times];
  while (times.length <= targetIdx) {
    times.push(next.elapsed);
  }
  next.times = times;
  if (next.times.length >= next.steps.length) {
    enterLocation(next, '', next.elapsed);
    next.finished = true;
    next.running = false;
    pushWebHistory(next);
  }
  webEngine.run = next;
  webEngine.since = next.running ? performance.now() : null;
  saveWebRun();
}

function webSplit(): void {
  webSplitTo(webEngine.run.times.length);
}

function webHandleZoneEvent(zone: string): void {
  const clean = zone.trim();
  if (!clean) return;
  webEngine.zone = clean;

  if (webEngine.run.running) {
    enterLocation(webEngine.run, clean, Math.round(webElapsed()));
    const target = resolveZoneAdvance(webEngine.run.steps, webEngine.run.times.length, clean);
    if (target !== null) {
      webSplitTo(target);
    }
    else saveWebRun();
  } else if (webEngine.run.steps.length === 0 || webEngine.run.finished) {
    // Exile UI-style auto-start when entering the opening zone of the saved campaign route
    const savedRaw = loadRaw('route');
    if (savedRaw) {
      try {
        const saved = JSON.parse(savedRaw) as {build?: string; steps?: Step[]};
        if (saved.steps?.length && shouldAutoStart(saved.steps, clean)) {
          webEngine.run = {
            build: saved.build || 'PoE 2 Campaign',
            steps: saved.steps,
            times: [],
            elapsed: 0,
            running: true,
            finished: false,
          };
          webEngine.since = performance.now();
          enterLocation(webEngine.run, clean, 0);
          const target = resolveZoneAdvance(saved.steps, 0, clean);
          if (target !== null) webSplitTo(target);
          saveWebRun();
        }
      } catch {
        // ignore invalid route payload
      }
    }
  }

  emitLocal('changed');
}

// Optional live browser Client.txt watcher via File System Access API
let browserLogTimer: number | null = null;
let browserLogOffset = 0;

export function stopBrowserClientLogWatcher(): void {
  if (browserLogTimer !== null) {
    window.clearInterval(browserLogTimer);
    browserLogTimer = null;
  }
}

export async function attachBrowserClientLogFile(): Promise<string> {
  const picker = (window as unknown as {
    showOpenFilePicker?: (opts: unknown) => Promise<Array<{name: string; getFile: () => Promise<File>}>>;
  }).showOpenFilePicker;
  if (!picker) {
    throw Error('Your browser cannot read Client.txt directly. The Exile Desk Windows app finds the file automatically.');
  }
  const [handle] = await picker({
    multiple: false,
    types: [{description: 'Path of Exile 2 Client.txt', accept: {'text/plain': ['.txt']}}],
  });
  if (!handle.name.toLowerCase().endsWith('client.txt')) {
    throw Error('Pick the Client.txt file from the game logs folder.');
  }
  stopBrowserClientLogWatcher();
  const initialFile = await handle.getFile();
  browserLogOffset = initialFile.size;
  const tailSlice = initialFile.slice(Math.max(0, initialFile.size - 65536));
  const tailText = await tailSlice.text();
  const lines = tailText.split(/\r?\n/).reverse();
  const lastZone = lines.map(parseClientLogLine).find((z): z is string => !!z);
  webEngine.log = handle.name + ' (live monitoring)';
  webEngine.logError = null;
  if (lastZone) {
    webEngine.zone = lastZone;
    if (webEngine.run.running) {
      enterLocation(webEngine.run, lastZone, Math.round(webElapsed()));
      saveWebRun();
    }
  }
  saveRaw('log', webEngine.log);
  emitLocal('changed');

  // Lines and UTF-8 characters split across reads are carried over; ticks never overlap.
  const lineBuffer = createLogLineBuffer();
  let busy = false;
  browserLogTimer = window.setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const file = await handle.getFile();
      if (file.size < browserLogOffset) {
        browserLogOffset = 0;
        lineBuffer.reset();
      }
      if (file.size === browserLogOffset) return;
      const end = Math.min(file.size, browserLogOffset + 262144);
      const bytes = new Uint8Array(await file.slice(browserLogOffset, end).arrayBuffer());
      browserLogOffset = end;
      for (const line of lineBuffer.push(bytes)) {
        const z = parseClientLogLine(line);
        if (z) webHandleZoneEvent(z);
      }
      if (webEngine.logError) {
        webEngine.logError = null;
        emitLocal('changed');
      }
    } catch (e) {
      webEngine.logError = e instanceof Error ? e.message : String(e);
      emitLocal('changed');
    } finally {
      busy = false;
    }
  }, 750);

  return webEngine.log;
}

async function webInvoke<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  switch (cmd) {
    case 'data_get':
      return loadRaw(String(args.key)) as T;
    case 'data_set':
      saveRaw(String(args.key), String(args.value));
      return undefined as T;
    case 'compare_set_craft_library':
    case 'compare_set_regex_library': {
      const key = cmd === 'compare_set_regex_library' ? regexLibraryKey : 'craft-project-library-v1';
      const save = () => {
        if (loadRaw(key) !== args.expected) return false;
        saveRaw(key, String(args.value));
        return true;
      };
      return (navigator.locks ? await navigator.locks.request(key, save) : save()) as T;
    }
    case 'status':
      return {
        run: webSnapshotRun(),
        zone: webEngine.zone,
        log: webEngine.log,
        logError: webEngine.logError,
        edit: webEngine.edit,
        hudVisible: webEngine.hudVisible,
      } as T;
    case 'history':
      return getWebHistory() as T;
    case 'action': {
      const kind = String(args.kind ?? '');
      if (kind === 'start') {
        if (!webEngine.run.finished && webEngine.run.steps.length > 0) {
          throw Error('Finish or reset the current run first');
        }
        const steps = (args.steps as Step[] | null) ?? [];
        if (!steps.length || steps.some(s => !s.name.trim())) {
          throw Error('Add route steps');
        }
        webEngine.run = {
          build: String(args.build ?? ''),
          steps,
          times: [],
          elapsed: 0,
          running: true,
          finished: false,
        };
        webEngine.since = performance.now();
        enterLocation(webEngine.run, webEngine.zone, 0);
      } else if (kind === 'split') {
        webSplit();
      } else if (kind === 'pause' && webEngine.run.running) {
        webEngine.run.elapsed = Math.round(webElapsed());
        enterLocation(webEngine.run, '', webEngine.run.elapsed);
        webEngine.run.running = false;
        webEngine.since = null;
      } else if (kind === 'resume' && !webEngine.run.running && !webEngine.run.finished && webEngine.run.steps.length > 0) {
        enterLocation(webEngine.run, '', webEngine.run.elapsed);
        enterLocation(webEngine.run, webEngine.zone, webEngine.run.elapsed);
        webEngine.run.running = true;
        webEngine.since = performance.now();
      } else if (kind === 'undo' && !webEngine.run.finished) {
        webEngine.run.times = webEngine.run.times.slice(0, -1);
      } else if (kind === 'reset') {
        webEngine.run = emptyRun();
        webEngine.since = null;
      }
      saveWebRun();
      emitLocal('changed');
      return undefined as T;
    }
    case 'simulate_zone': {
      webHandleZoneEvent(String(args.zone ?? ''));
      return undefined as T;
    }
    case 'detect_client_log': {
      return (await attachBrowserClientLogFile()) as T;
    }
    case 'set_log': {
      const path = String(args.path ?? '').trim();
      if (!path.toLowerCase().endsWith('client.txt')) {
        throw Error('Pick the Client.txt file');
      }
      webEngine.log = path;
      webEngine.logError = null;
      saveRaw('log', path);
      emitLocal('changed');
      return undefined as T;
    }
    case 'hud': {
      const mode = String(args.mode ?? 'view');
      if (mode === 'hide') {
        webEngine.hudVisible = false;
        webEngine.edit = false;
      } else {
        webEngine.hudVisible = true;
        webEngine.edit = mode === 'edit';
      }
      emitLocal('changed');
      return undefined as T;
    }
    case 'hotkey_settings': {
      const raw = loadRaw('__hotkeys__');
      const saved = raw ? (JSON.parse(raw) as Record<string, {key: string; error: string | null}>) : {};
      return {...DEFAULT_HOTKEYS, ...saved} as T;
    }
    case 'set_hotkey': {
      const command = String(args.command ?? '');
      const key = String(args.key ?? '').trim();
      const current = await webInvoke<Record<string, {key: string; error: string | null}>>('hotkey_settings');
      if (!(command in DEFAULT_HOTKEYS)) throw Error('Unknown command');
      const nextKey = key || DEFAULT_HOTKEYS[command].key;
      const conflict = nextKey && Object.entries(current).find(([id, b]) => id !== command && b.key.toLowerCase() === nextKey.toLowerCase());
      if (conflict) throw Error('This shortcut is already used by another command.');
      const next = {...current, [command]: {key: nextKey, error: null}};
      saveRaw('__hotkeys__', JSON.stringify(next));
      return undefined as T;
    }
    case 'open_craft_video': {
      const videoId = String(args.videoId ?? '');
      const seconds = Number(args.seconds ?? 0);
      if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) throw Error('Invalid video address');
      const url = `https://www.youtube.com/watch?v=${videoId}&t=${Math.max(0, Math.floor(seconds))}s`;
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      return undefined as T;
    }
    case 'open_link': {
      const parsed = new URL(String(args.url ?? ''));
      if (parsed.protocol !== 'https:') throw Error("This link can't be opened from Exile Desk.");
      window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
      return undefined as T;
    }
    case 'trade_link': {
      const rawUrl = String(args.url ?? '').trim();
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        throw Error('Check the Trade address.');
      }
      const segments = parsed.pathname.split('/').filter(Boolean);
      const openFlag = Boolean(args.open);
      const official =
        parsed.protocol === 'https:' &&
        parsed.hostname === 'www.pathofexile.com' &&
        !parsed.username &&
        !parsed.password &&
        !parsed.port;
      const validPath =
        (segments.length === 4 && segments[0] === 'trade2' && segments[1] === 'search' && segments[2] === 'poe2' && !!segments[3] && (openFlag || !!parsed.search)) ||
        (segments.length === 5 && segments[0] === 'trade2' && segments[1] === 'search' && segments[2] === 'poe2' && !!segments[3] && !!segments[4]);
      if (!official || !validPath) {
        throw Error('Expected a PoE 2 search link from www.pathofexile.com.');
      }
      const canonical = parsed.toString();
      if (openFlag) {
        const a = document.createElement('a');
        a.href = canonical;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.click();
      }
      return canonical as T;
    }
    default:
      throw Error('Command not available in browser mode: ' + cmd);
  }
}

export function call<T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (isTauri()) {
    return invoke<T>(cmd, args);
  }
  return webInvoke<T>(cmd, args);
}

export async function subscribe<T = void>(event: string, handler: (payload: T) => void): Promise<() => void> {
  if (isTauri()) {
    return tauriListen<T>(event, message => handler(message.payload));
  }
  const listener = (message: Event) => handler((message as CustomEvent<T>).detail);
  bus.addEventListener(event, listener);
  return () => bus.removeEventListener(event, listener);
}

export async function broadcast(event: string): Promise<void> {
  if (isTauri()) {
    await tauriEmit(event);
    return;
  }
  emitLocal(event);
}

export function startWindowDrag(): void {
  if (isTauri()) {
    void getCurrentWindow().startDragging();
  }
}

export async function read<T>(key: string, fallback: T): Promise<T> {
  const raw = await call<string | null>('data_get', {key});
  return raw === null ? fallback : (JSON.parse(raw) as T);
}

export async function write(key: string, value: unknown): Promise<void> {
  await call('data_set', {key, value: JSON.stringify(value)});
  if (key === 'league' || key === 'character-level') await broadcast(key + '-changed');
}

export function clock(ms: number) {
  const s = Math.floor(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':');
}

export const route: Step[] = [
  {name: 'Riverbank', zone: '', hint: 'Pick up your starting weapon and gem. Split after the boss.'},
  {name: 'Clearfell Encampment', zone: 'Clearfell Encampment', hint: 'Plan your shopping list before talking to the vendor.'},
  {name: 'Leave for Clearfell', zone: 'Clearfell', hint: 'Check your active skill and leave town.'},
  {name: 'Defeat Beira', zone: '', hint: 'Take the reward. Split manually after the fight.'},
];

export const forestDrill: Step[] = [
  {name: 'Town → Clearfell', zone: 'Clearfell', hint: 'Before leaving, check boots for movement speed and your weapon if it is time for a new base. Finish shopping in one visit.'},
  {name: 'Clearfell → The Grelwood', zone: 'The Grelwood', hint: 'Grab the forest waypoint. The target of this drill is the Red Vale.'},
  {name: 'The Grelwood → The Red Vale', zone: 'The Red Vale', hint: 'Find the river and follow it to the Red Vale exit.'},
  {name: 'Activate three altars', zone: '', hint: 'Loop the zone. Check the middle if the edges only had two altars. Split after the third.'},
  {name: 'Return to town', zone: 'Clearfell Encampment', hint: 'Go back to Renly for the quest spikes. Combine the turn-in with checking for the base you need.'},
  {name: 'Return to The Grelwood', zone: 'The Grelwood', hint: 'After turning in, use the waypoint back to the forest.'},
  {name: 'Tree of Souls', zone: '', hint: 'Follow the glowing roots to the tree. Split after using the spikes.'},
  {name: 'Enter The Grim Tangle', zone: 'The Grim Tangle', hint: 'Look for clusters of orange mushrooms on the way to the Grim Tangle.'},
];

/** In the in-game overlay window, resizes the window to the popup so no invisible area blocks the game. */
export function useOverlayFit(ref: React.RefObject<HTMLElement | null>, target: 'overlay' | 'hud' = 'overlay'): void {
  React.useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !isTauri() || !new URLSearchParams(location.search).has(target)) return;
    let frame = 0;
    const report = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = node.getBoundingClientRect();
        void invoke(target === 'hud' ? 'fit_hud' : 'fit_overlay', {width: Math.ceil(box.width), height: Math.ceil(box.height)}).catch(() => {});
      });
    };
    const observer = new ResizeObserver(report);
    observer.observe(node);
    report();
    return () => {observer.disconnect(); cancelAnimationFrame(frame);};
  }, [ref, target]);
}

/** Browser preview only: deliver an event as if the desktop app had sent it. */
export function emitInBrowser<T>(event: string, payload: T): void {
  if (!isTauri()) bus.dispatchEvent(new CustomEvent(event, {detail: payload}));
}
