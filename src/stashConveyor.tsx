import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {buildPriceCheckPayload, buildPriceCheckTradeUrl} from '../shared/priceCheck';
import {
  addConveyorItem,
  applyConveyorPrice,
  buildSellStashRegex,
  CONVEYOR_DEMO_BATCH,
  createConveyorState,
  effectiveItemEx,
  removeConveyorItems,
  rescoreConveyor,
  restoreConveyorItems,
  setConveyorModOverride,
  summarizeConveyor,
  type ConveyorItem,
  type ConveyorState,
} from '../shared/stashConveyor';
import {buildRollerRegex, getRollProfile, ROLL_PROFILES, scoreRolledItem, type RolledMod, type RollVerdict} from '../shared/tabletRoller';
import {
  DEFAULT_WAYSTONE_SETTINGS,
  normalizeWaystoneSettings,
  setActiveWaystoneSettings,
  TIER_LABEL,
  WAYSTONE_RULES,
  type ModOverride,
  type ModValueTier,
  type WaystoneRuleSettings,
} from '../shared/waystoneMods';
import './conveyor.css';
import {type TradeSummary} from '../shared/tradeRateLimit';
import {CurrencyIcon} from './currencyArt';
import {call, isTauri, read, subscribe, write} from './native';

const STORAGE_KEY = 'stash-conveyor-v1';
const RULES_STORAGE_KEY = 'conveyor-mod-rules-v1';
const DEFAULT_DIV_EX = 119;
/** Fallback Exalted per Chaos (Chaos trades well above Exalted in 0.5); used only to convert trade listings. */
const DEFAULT_CHAOS_EX = 4.3;
/** Same text again this fast is a held/double key press, not a second item. */
const REPEAT_GUARD_MS = 700;

// ---- Live Ctrl+C capture -------------------------------------------------------------------
// Lives at module level (not in the component) so it keeps collecting while the player is in
// the game, the Exile Desk window is minimized, or another tab is open. The native watcher in
// item_clipboard.rs emits `item-copied` for every copy made while PoE 2 is in front; items that
// arrive while the Conveyor tab is closed wait in `pendingCopies` and are added on return.
type CopiedItem = {text: string; seq: number};
const capture = {
  on: false,
  added: 0,
  lastSeq: -1,
  lastText: '',
  lastAt: 0,
  pending: [] as string[],
  sink: null as ((raw: string) => void) | null,
  started: false,
};

function acceptCopy(text: string, seq: number | null): void {
  if (!capture.on) return;
  const trimmed = text.trim();
  if (!trimmed) return;
  if (seq !== null) {
    if (seq === capture.lastSeq) return; // native event and fallback poll saw the same copy
    capture.lastSeq = seq;
  }
  const now = Date.now();
  if (trimmed === capture.lastText && now - capture.lastAt < REPEAT_GUARD_MS) return;
  capture.lastText = trimmed;
  capture.lastAt = now;
  if (capture.sink) capture.sink(trimmed);
  else capture.pending.push(trimmed);
}

function ensureNativeCapture(): void {
  if (capture.started || !isTauri()) return;
  capture.started = true;
  void subscribe<CopiedItem>('item-copied', payload => acceptCopy(payload.text, payload.seq));
}

interface ServerPriceCheckResponse {
  total?: number;
  searchId?: string;
  tradeUrl?: string;
  summary?: TradeSummary | null;
  listings?: unknown[];
  cached?: boolean;
  error?: string;
}

function safeTradeHref(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'www.pathofexile.com') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function toExalted(amount: number, currency: string, divRate = DEFAULT_DIV_EX): number {
  const c = currency.toLowerCase();
  if (c.includes('divine')) return Math.round(amount * divRate * 10) / 10;
  if (c.includes('chaos')) return Math.round(amount * DEFAULT_CHAOS_EX * 10) / 10;
  return Math.round(amount * 10) / 10;
}

function formatExOrDiv(ex: number, divRate = DEFAULT_DIV_EX): string {
  if (ex >= divRate) return `${(ex / divRate).toFixed(1)} div`;
  return `${Math.round(ex)} ex`;
}

const VERDICT_TEXT: Record<RollVerdict, string> = {sell: 'to sell', run: 'to run', reroll: 'to reroll', danger: 'dangerous'};

const STATUS_TEXT: Record<ConveyorItem['status'], string> = {
  queued: 'Waiting', pricing: 'Pricing…', priced: 'Trade price', estimated: 'Estimate', error: 'Failed',
};

/** Price with the currency icon instead of the word: Divine from one Divine up, Exalted below. */
function PriceTag({ex, size = 16}: {ex: number; size?: number}) {
  if (!Number.isFinite(ex) || ex <= 0) return <span className="cv-price muted">—</span>;
  const divine = ex >= DEFAULT_DIV_EX;
  const value = divine ? (ex / DEFAULT_DIV_EX).toFixed(1) : String(Math.round(ex));
  return <span className="cv-price" title={divine ? `${value} Divine · ${Math.round(ex)} Exalted` : `${value} Exalted`}>
    {value}<CurrencyIcon id={divine ? 'divine' : 'exalted'} size={size}/>
  </span>;
}

/** Where the price came from, as a word and a colour (never colour alone). */
function StatusChip({item}: {item: ConveyorItem}) {
  return <span className={`cv-status cv-status-${item.status}`} title={item.error ? `${STATUS_TEXT[item.status]}: ${item.error}` : item.priceSource}>
    {STATUS_TEXT[item.status]}
  </span>;
}

function verdictClass(verdict: RollVerdict): string {
  if (verdict === 'sell') return 'conv-v-sell';
  if (verdict === 'run') return 'conv-v-run';
  if (verdict === 'danger') return 'conv-v-danger';
  return 'conv-v-reroll';
}

/** Label of the strongest top-tier valuable mod, for the ★ on the grid cell. */
function topModLabel(item: ConveyorItem): string {
  const top = item.roll.mods?.find(mod => mod.kind === 'valuable' && mod.tier === 'top');
  return top ? top.label ?? top.raw : '';
}

function itemIconId(item: ConveyorItem): string {
  if (item.analysis.isTablet) return 'Precursor Tablet';
  if (item.analysis.isWaystone) return 'waystone';
  if (item.rarity === 'Уникальный') return 'divine';
  return 'chaos';
}

export function StashConveyor({
  host,
  token,
  league,
  onSimulateWhisper,
}: {
  host: string;
  token: string;
  league: string;
  onSimulateWhisper?: () => void;
}) {
  const [subtab, setSubtab] = useState<'conveyor' | 'roller'>('conveyor');
  const [state, setState] = useState<ConveyorState>(() => createConveyorState());
  const [selectedId, setSelectedId] = useState<string>('');
  const [view, setView] = useState<'list' | 'grid'>('list');
  const [sortBy, setSortBy] = useState<'value' | 'score' | 'added'>('value');
  const [filterVerdict, setFilterVerdict] = useState<'all' | RollVerdict>('all');
  const [sellThreshold, setSellThreshold] = useState<number>(15);
  const [capturing, setCapturingState] = useState(capture.on);
  const [capturedCount, setCapturedCount] = useState(capture.added);
  const [autoPrice, setAutoPrice] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [pricingBusy, setPricingBusy] = useState(false);
  const [progress, setProgress] = useState<{done: number; total: number} | null>(null);
  const [pasteDraft, setPasteDraft] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [ruleSettings, setRuleSettings] = useState<WaystoneRuleSettings>(DEFAULT_WAYSTONE_SETTINGS);
  const [showRules, setShowRules] = useState(false);
  const [customDraft, setCustomDraft] = useState<{text: string; kind: 'valuable' | 'danger'; tier: ModValueTier}>({
    text: '',
    kind: 'valuable',
    tier: 'high',
  });
  /** Last deletion, for the "Вернуть" button and Ctrl+Z. */
  const [undo, setUndo] = useState<{items: ConveyorItem[]; label: string} | null>(null);
  const rulesLoadedRef = useRef(false);

  // E2 Roller state
  const [rollerProfileId, setRollerProfileId] = useState<string>(ROLL_PROFILES[0].id);
  const [excludeDanger, setExcludeDanger] = useState(true);
  const [minRarity, setMinRarity] = useState<number>(60);
  const [rollerInput, setRollerInput] = useState<string>(CONVEYOR_DEMO_BATCH[0]);

  const lastActivityRef = useRef<number>(Date.now());
  const pricingLockRef = useRef<boolean>(false);
  const cancelQueueRef = useRef<boolean>(false);
  const stateRef = useRef<ConveyorState>(state);
  stateRef.current = state;
  /** Item shown in the inspector (the explicit selection or the first visible one). */
  const selectedIdRef = useRef<string>('');

  // Restore persisted mod rules and conveyor state on mount. Saved items are rescored so they
  // pick up the current rules (older saves have no per-mod highlight yet).
  useEffect(() => {
    let active = true;
    void Promise.all([
      read<WaystoneRuleSettings | null>(RULES_STORAGE_KEY, null),
      read<ConveyorState | null>(STORAGE_KEY, null),
    ]).then(([savedRules, saved]) => {
      if (!active) return;
      const rules = normalizeWaystoneSettings(savedRules);
      setActiveWaystoneSettings(rules);
      setRuleSettings(rules);
      rulesLoadedRef.current = true;
      if (!saved || !Array.isArray(saved.items)) return;
      const rescored = rescoreConveyor(saved, saved.profileId, rules);
      setState(rescored);
      if (rescored.items[0]) setSelectedId(rescored.items[0].id);
    });
    return () => {
      active = false;
    };
  }, []);

  function updateRules(next: WaystoneRuleSettings) {
    const rules = normalizeWaystoneSettings(next);
    setActiveWaystoneSettings(rules);
    setRuleSettings(rules);
    setState(prev => rescoreConveyor(prev, prev.profileId, rules));
    void write(RULES_STORAGE_KEY, rules).catch(() => {});
  }

  const removeItems = useCallback((ids: readonly string[], label: string) => {
    if (!ids.length) return;
    const res = removeConveyorItems(stateRef.current, ids);
    if (!res.removed.length) return;
    stateRef.current = res.state;
    setState(res.state);
    setSelectedId(prev => (ids.includes(prev) ? '' : prev));
    setUndo({items: res.removed, label});
    setStatusMsg(`${label} · Ctrl+Z to undo`);
  }, []);

  const undoRemoval = useCallback(() => {
    if (!undo) return;
    const next = restoreConveyorItems(stateRef.current, undo.items);
    const restored = next.items.length - stateRef.current.items.length;
    stateRef.current = next;
    setState(next);
    setUndo(null);
    setStatusMsg(
      restored === undo.items.length
        ? `Restored: ${restored}`
        : `Restored ${restored} of ${undo.items.length} (the other cells are already taken).`,
    );
  }, [undo]);

  const clearAll = useCallback(() => {
    cancelQueueRef.current = true;
    setProgress(null);
    const ids = stateRef.current.items.map(item => item.id);
    removeItems(ids, `Batch cleared (${ids.length})`);
  }, [removeItems]);

  // Keyboard on the Conveyor tab: Delete — remove the selected item, Shift+Delete — clear the
  // whole batch, Ctrl+Z — undo the last removal. Ignored while typing in a field.
  useEffect(() => {
    if (subtab !== 'conveyor') return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
      if (event.key === 'Delete' && event.shiftKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        clearAll();
      } else if (event.key === 'Delete' && !event.shiftKey && !event.ctrlKey && !event.altKey) {
        const current = stateRef.current.items.find(item => item.id === selectedIdRef.current);
        if (!current) return;
        event.preventDefault();
        removeItems([current.id], `Removed "${current.name}"`);
      } else if ((event.key === 'z' || event.key === 'Z' || event.code === 'KeyZ') && event.ctrlKey && !event.shiftKey && !event.altKey) {
        if (!undo) return;
        event.preventDefault();
        undoRemoval();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [subtab, clearAll, removeItems, undoRemoval, undo]);

  function toggleModOverride(item: ConveyorItem, mod: RolledMod, target: 'valuable' | 'danger') {
    // Left click: valuable ⇄ not; right click: danger ⇄ not. Choosing the automatic kind clears the fix.
    const next: ModOverride = mod.kind === target ? 'neutral' : target;
    setState(prev => setConveyorModOverride(prev, item.id, mod.index, next, ruleSettings));
  }

  // Persist conveyor state when items or settings change
  useEffect(() => {
    void write(STORAGE_KEY, state).catch(() => {});
  }, [state]);

  // `fromCapture`: a live Ctrl+C in the game. Each press is a separate item, so identical copies
  // (two unidentified tablets of the same base) are both added.
  const ingestRawItem = useCallback((raw: string, fromCapture = false) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (!trimmed.includes('Item Class:') && !trimmed.includes('Класс предмета:')) {
      if (!fromCapture) setStatusMsg('The clipboard does not hold a PoE 2 item (copy an item in game with Ctrl+C).');
      return;
    }
    // Computed synchronously against the ref so several copies arriving before a re-render
    // all land in free slots and the result is known right here.
    const res = addConveyorItem(stateRef.current, trimmed, {allowDuplicate: fromCapture});
    if (res.added) {
      const item = res.added;
      stateRef.current = res.state;
      setState(res.state);
      lastActivityRef.current = Date.now();
      setSelectedId(item.id);
      setPasteDraft('');
      if (fromCapture) {
        capture.added += 1;
        setCapturedCount(capture.added);
      }
      setStatusMsg(`Added "${item.name}" (${item.col + 1}:${item.row + 1}) · ${item.roll.verdictLabel}`);
    } else if (res.reason) {
      setStatusMsg(res.reason);
    }
  }, []);

  // Global Ctrl+V anywhere on the Conveyor tab so pasting an item takes 1 keypress with no textarea hunting.
  useEffect(() => {
    if (subtab !== 'conveyor') return;
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const text = event.clipboardData?.getData('text/plain') || '';
      if (!text.includes('Item Class:') && !text.includes('Класс предмета:')) return;
      event.preventDefault();
      ingestRawItem(text);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [subtab, ingestRawItem]);

  // Live Ctrl+C capture (ADR-002: strictly passive, triggered only by the player's own Ctrl+C in PoE 2).
  // Main path: the native `item-copied` event (works with the window minimized). This component
  // registers as the sink and drains items copied while the tab was closed.
  useEffect(() => {
    ensureNativeCapture();
    capture.sink = raw => ingestRawItem(raw, true);
    const waiting = capture.pending.splice(0);
    waiting.forEach(raw => ingestRawItem(raw, true));
    return () => {
      capture.sink = null;
    };
  }, [ingestRawItem]);

  function setCapturing(next: boolean) {
    capture.on = next;
    if (next) {
      capture.added = 0;
      capture.lastText = '';
      setCapturedCount(0);
    }
    setCapturingState(next);
  }

  const priceItems = useCallback(
    async (targetIds?: readonly string[]) => {
      if (pricingLockRef.current) return;
      const currentItems = stateRef.current.items;
      const targets = targetIds
        ? currentItems.filter(item => targetIds.includes(item.id))
        : currentItems.filter(item => item.status === 'queued' || item.status === 'error');
      const queue = targets.length ? targets : targetIds ? [] : currentItems;
      if (!queue.length) return;

      pricingLockRef.current = true;
      cancelQueueRef.current = false;
      setPricingBusy(true);
      setProgress({done: 0, total: queue.length});

      let done = 0;
      let liveHits = 0;
      const cleanHost = host.replace(/\/$/, '');

      for (const item of queue) {
        if (cancelQueueRef.current) break;
        setState(prev => applyConveyorPrice(prev, item.id, {status: 'pricing'}));

        try {
          const selectedModIndexes = item.analysis.mods.filter(m => m.selected && m.statId).map(m => m.index);
          const payload = buildPriceCheckPayload(item.analysis, selectedModIndexes, 10);
          const headers: Record<string, string> = {'Content-Type': 'application/json'};
          if (token) headers.Authorization = `Bearer ${token}`;

          const resp = await fetch(`${cleanHost}/v1/price-check`, {
            method: 'POST',
            headers,
            body: JSON.stringify({league, query: payload.query}),
            signal: AbortSignal.timeout(15000),
          });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const data = (await resp.json()) as ServerPriceCheckResponse;
          const summary = data.summary;

          if (summary && summary.count > 0) {
            liveHits += 1;
            const minEx = toExalted(summary.min, summary.currency);
            const medianEx = toExalted(summary.median, summary.currency);
            setState(prev =>
              applyConveyorPrice(prev, item.id, {
                status: 'priced',
                minEx,
                medianEx,
                listingsCount: data.total ?? summary.count,
                priceFixerWarning: Boolean(summary.priceFixerWarning),
                priceSource: data.cached ? 'trade2 (cache)' : 'trade2',
              }),
            );
          } else {
            liveHits += 1;
            setState(prev =>
              applyConveyorPrice(prev, item.id, {
                status: 'estimated',
                minEx: item.roll.estimatedEx,
                medianEx: item.roll.estimatedEx,
                listingsCount: 0,
                priceFixerWarning: false,
                priceSource: 'no exact listings · roll estimate',
              }),
            );
          }

          await new Promise(resolve => window.setTimeout(resolve, data.cached ? 120 : 650));
        } catch {
          setState(prev =>
            applyConveyorPrice(prev, item.id, {
              status: 'estimated',
              minEx: item.roll.estimatedEx,
              medianEx: item.roll.estimatedEx,
              listingsCount: 0,
              priceFixerWarning: false,
              priceSource: 'roll estimate (offline)',
            }),
          );
          await new Promise(resolve => window.setTimeout(resolve, 90));
        }

        done += 1;
        setProgress({done, total: queue.length});
      }

      pricingLockRef.current = false;
      setPricingBusy(false);
      if (done > 0) {
        setStatusMsg(
          liveHits > 0
            ? `Priced ${done}/${queue.length} (live trade2 responses: ${liveHits}).`
            : `Priced ${done}/${queue.length} from the roll profile (local market server unavailable).`,
        );
      }
    },
    [host, token, league],
  );

  // Automatic background evaluation when new items enter the queue (1-step workflow).
  const queuedIdsKey = useMemo(
    () => state.items.filter(item => item.status === 'queued').map(item => item.id).join(','),
    [state.items],
  );
  useEffect(() => {
    if (!autoPrice || !queuedIdsKey || pricingLockRef.current) return;
    const ids = queuedIdsKey.split(',').filter(Boolean);
    if (!ids.length) return;
    const timer = window.setTimeout(() => {
      void priceItems(ids);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [autoPrice, queuedIdsKey, priceItems]);

  const summary = useMemo(() => summarizeConveyor(state, DEFAULT_DIV_EX), [state]);
  const visibleItems = useMemo(
    () => (filterVerdict === 'all' ? state.items : state.items.filter(item => item.roll.verdict === filterVerdict)),
    [state.items, filterVerdict],
  );
  const selectedItem: ConveyorItem | null = useMemo(
    () => state.items.find(item => item.id === selectedId) ?? visibleItems[0] ?? null,
    [state.items, visibleItems, selectedId],
  );
  selectedIdRef.current = selectedItem?.id ?? '';
  const sellRegex = useMemo(() => buildSellStashRegex(state.items, sellThreshold), [state.items, sellThreshold]);
  const listItems = useMemo(() => {
    const rows = state.items.filter(item => filterVerdict === 'all' || item.roll.verdict === filterVerdict);
    const order = sortBy === 'value'
      ? (a: ConveyorItem, b: ConveyorItem) => effectiveItemEx(b) - effectiveItemEx(a)
      : sortBy === 'score'
        ? (a: ConveyorItem, b: ConveyorItem) => b.roll.score - a.roll.score
        : (a: ConveyorItem, b: ConveyorItem) => b.addedAt - a.addedAt;
    return [...rows].sort(order);
  }, [state.items, filterVerdict, sortBy]);

  const visibleRows = useMemo(() => {
    const maxRow = state.items.reduce((acc, item) => Math.max(acc, item.row), 0);
    return Math.min(state.gridSize, Math.max(4, maxRow + 2));
  }, [state.items, state.gridSize]);
  const visibleCols = 12;

  const slotMap = useMemo(() => {
    const map = new Map<string, ConveyorItem>();
    for (const item of state.items) {
      map.set(`${item.col}:${item.row}`, item);
    }
    return map;
  }, [state.items]);

  async function copyText(text: string, label: string) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setStatusMsg(`Copied: ${label}`);
    } catch {
      setStatusMsg(`Ready (${label}) — select and copy it manually.`);
    }
  }

  function loadDemoBatch() {
    let next = state;
    let addedCount = 0;
    let lastAddedId = selectedId;
    const baseNow = Date.now();
    CONVEYOR_DEMO_BATCH.forEach((raw, idx) => {
      const res = addConveyorItem(next, raw, {now: baseNow + idx});
      if (res.added) {
        next = res.state;
        addedCount += 1;
        lastAddedId = res.added.id;
      }
    });
    setState(next);
    if (lastAddedId) setSelectedId(lastAddedId);
    setStatusMsg(
      addedCount > 0
        ? `Loaded ${addedCount} sample Waystones & Tablets into "${next.tabName}"${autoPrice ? ' — pricing in the background…' : ''}`
        : `All ${CONVEYOR_DEMO_BATCH.length} sample items are already in the grid.`,
    );
  }

  // E2 computed values
  const activeProfile = useMemo(() => getRollProfile(rollerProfileId), [rollerProfileId]);
  const rollerRegex = useMemo(
    () => buildRollerRegex(rollerProfileId, {excludeDanger, minRarity}),
    [rollerProfileId, excludeDanger, minRarity],
  );
  const rollerEval = useMemo(
    () => (rollerInput.trim() ? scoreRolledItem(rollerInput, rollerProfileId) : null),
    [rollerInput, rollerProfileId],
  );

  const [selectedTradeHref, setSelectedTradeHref] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (!selectedItem) {
      setSelectedTradeHref(null);
      return;
    }
    const selectedIdx = selectedItem.analysis.mods.filter(m => m.selected && m.statId).map(m => m.index);
    void buildPriceCheckTradeUrl(league, selectedItem.analysis, selectedIdx, 10)
      .then(url => {
        if (live) setSelectedTradeHref(safeTradeHref(url));
      })
      .catch(() => {
        if (live) setSelectedTradeHref(null);
      });
    return () => {
      live = false;
    };
  }, [selectedItem, league]);

  return (
    <div className="conveyor-shell">
      <div className="market-views" role="tablist" aria-label="Batch pricing and rolling tools">
        <button
          type="button"
          role="tab"
          aria-selected={subtab === 'conveyor'}
          aria-pressed={subtab === 'conveyor'}
          onClick={() => setSubtab('conveyor')}
        >
          <CurrencyIcon id="divine" size={20} /> Stash conveyor ({state.items.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === 'roller'}
          aria-pressed={subtab === 'roller'}
          onClick={() => setSubtab('roller')}
        >
          <CurrencyIcon id="chaos" size={20} /> Rolling helper
        </button>
        {onSimulateWhisper && (
          <button
            type="button"
            className="conveyor-whisper-test"
            onClick={onSimulateWhisper}
            title="Show a sample incoming trade whisper card (@From)"
          >
            Test @From whisper
          </button>
        )}
      </div>

      {(statusMsg || undo) && (
        <p className="conveyor-status" role="status">
          {statusMsg}
          {undo && (
            <button type="button" className="conv-undo" onClick={undoRemoval} title="Ctrl+Z">
              Undo ({undo.items.length})
            </button>
          )}
        </p>
      )}

      {subtab === 'conveyor' ? (
        <>
          <section className="cv-flow" aria-label="Capture, price and act">
            <div className={'cv-step' + (capturing ? ' cv-step-live' : '')}>
              <span className="cv-step-num">1</span>
              <div className="cv-step-body">
                <b>Capture</b>
                <small>{capturing
                  ? <>Press <kbd>Ctrl</kbd>+<kbd>C</kbd> on items in PoE 2 · added {capturedCount}</>
                  : <>Listen for <kbd>Ctrl</kbd>+<kbd>C</kbd> in PoE 2, or press <kbd>Ctrl</kbd>+<kbd>V</kbd> here</>}</small>
              </div>
              <button
                type="button"
                className={capturing ? 'primary conv-capture on' : 'primary conv-capture'}
                aria-pressed={capturing}
                title="While on, every Ctrl+C on an item in PoE 2 adds it here right away, even if the Exile Desk window is minimized"
                onClick={() => {
                  const next = !capturing;
                  setCapturing(next);
                  setStatusMsg(
                    next
                      ? 'Listening for Ctrl+C — switch to PoE 2, hover an item and press Ctrl+C. Each press adds a new item.'
                      : `Capture stopped · added ${capture.added}.`,
                  );
                }}
              >
                {capturing ? '● Listening · Stop' : 'Start listening'}
              </button>
            </div>

            <div className={'cv-step' + (pricingBusy ? ' cv-step-live' : '')}>
              <span className="cv-step-num">2</span>
              <div className="cv-step-body">
                <b>Price</b>
                <small>{pricingBusy && progress
                  ? `Pricing ${progress.done} of ${progress.total} on Trade 2…`
                  : `${summary.pricedCount} of ${summary.totalItems} priced${summary.queuedCount ? ` · ${summary.queuedCount} waiting` : ''}`}</small>
                {pricingBusy && progress && progress.total > 0 && (
                  <span className="cv-progress" aria-hidden="true">
                    <i style={{width: `${Math.round((progress.done / progress.total) * 100)}%`}}/>
                  </span>
                )}
              </div>
              <div className="cv-step-actions">
                <label className="cv-switch" title="Automatically send new items to the background Trade 2 queue">
                  <input type="checkbox" checked={autoPrice} onChange={() => setAutoPrice(prev => !prev)}/>
                  <span>Auto</span>
                </label>
                {pricingBusy ? (
                  <button type="button" onClick={() => {cancelQueueRef.current = true;}}>
                    Stop
                  </button>
                ) : (
                  <button type="button" disabled={state.items.length === 0} onClick={() => void priceItems()}>
                    Reprice all
                  </button>
                )}
              </div>
            </div>

            <div className="cv-step">
              <span className="cv-step-num">3</span>
              <div className="cv-step-body">
                <b>Sell</b>
                <small>{summary.sellCount ? `${summary.sellCount} worth listing at ${sellThreshold}+ ex` : 'Nothing above the threshold yet'}</small>
              </div>
              <div className="cv-step-actions">
                <select aria-label="Sell threshold" value={sellThreshold} onChange={e => setSellThreshold(Number(e.target.value))}>
                  <option value={10}>10+ ex</option>
                  <option value={15}>15+ ex</option>
                  <option value={25}>25+ ex</option>
                  <option value={50}>50+ ex</option>
                </select>
                <button
                  type="button"
                  disabled={!sellRegex}
                  onClick={() => void copyText(sellRegex, '"To sell" regex')}
                  title="Copy a stash search that highlights every item worth selling"
                >
                  Copy sell regex
                </button>
              </div>
            </div>
          </section>

          <section className="cv-summary" aria-label="Batch totals">
            <div className="cv-total">
              <small>Batch value</small>
              <strong><PriceTag ex={summary.totalEx} size={20}/></strong>
              <span>{summary.totalItems} items · ≈ {summary.totalDiv} div</span>
            </div>
            <button type="button" className={'cv-count conv-v-sell' + (filterVerdict === 'sell' ? ' on' : '')} aria-pressed={filterVerdict === 'sell'}
              onClick={() => setFilterVerdict(filterVerdict === 'sell' ? 'all' : 'sell')}>
              <strong>{summary.sellCount}</strong><span>Sell</span>
            </button>
            <button type="button" className={'cv-count conv-v-run' + (filterVerdict === 'run' ? ' on' : '')} aria-pressed={filterVerdict === 'run'}
              onClick={() => setFilterVerdict(filterVerdict === 'run' ? 'all' : 'run')}>
              <strong>{summary.runCount}</strong><span>Run</span>
            </button>
            <button type="button" className={'cv-count conv-v-reroll' + (filterVerdict === 'reroll' ? ' on' : '')} aria-pressed={filterVerdict === 'reroll'}
              onClick={() => setFilterVerdict(filterVerdict === 'reroll' ? 'all' : 'reroll')}>
              <strong>{summary.rerollCount}</strong><span>Reroll</span>
            </button>
            <button type="button" className={'cv-count conv-v-danger' + (filterVerdict === 'danger' ? ' on' : '')} aria-pressed={filterVerdict === 'danger'}
              onClick={() => setFilterVerdict(filterVerdict === 'danger' ? 'all' : 'danger')}>
              <strong>{summary.dangerCount}</strong><span>Dangerous</span>
            </button>
            <div className="cv-tools">
              <button type="button" className={showSettings ? 'on' : ''} aria-expanded={showSettings} onClick={() => setShowSettings(prev => !prev)}>
                Settings / Paste
              </button>
              <button type="button" className={showRules ? 'on' : ''} aria-expanded={showRules} onClick={() => setShowRules(prev => !prev)}
                title="Which mods are highlighted as valuable or dangerous, and how much they weigh">
                Mod rules
              </button>
              <button type="button" onClick={loadDemoBatch} title={`Load ${CONVEYOR_DEMO_BATCH.length} sample items`}>Demo</button>
              <button type="button" disabled={state.items.length === 0} onClick={clearAll} title="Clear the whole batch (Shift+Delete). Undo with Ctrl+Z">
                Clear
              </button>
            </div>
          </section>

          {showSettings && (
            <div className="conveyor-settings-drawer cv-drawer">
              <div className="conveyor-config-row">
                <label>
                  Stash tab
                  <input
                    value={state.tabName}
                    maxLength={40}
                    onChange={e => setState(prev => ({...prev, tabName: e.target.value}))}
                  />
                </label>
                <label>
                  Grid
                  <select
                    value={state.gridSize}
                    onChange={e =>
                      setState(prev => ({...prev, gridSize: Number(e.target.value) === 24 ? 24 : 12}))
                    }
                  >
                    <option value={12}>Normal (12×12)</option>
                    <option value={24}>Quad (24×24)</option>
                  </select>
                </label>
                <label>
                  Roll profile
                  <select
                    value={state.profileId}
                    onChange={e => setState(prev => rescoreConveyor(prev, e.target.value, ruleSettings))}
                  >
                    {ROLL_PROFILES.map(profile => (
                      <option key={profile.id} value={profile.id}>
                        {profile.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="conveyor-paste-inner">
                <textarea
                  rows={3}
                  placeholder="Paste item text manually (or just press Ctrl+V anywhere on this tab)…"
                  value={pasteDraft}
                  onChange={e => setPasteDraft(e.target.value)}
                />
                <div className="actions">
                  <button
                    type="button"
                    className="primary"
                    disabled={!pasteDraft.trim()}
                    onClick={() => ingestRawItem(pasteDraft)}
                  >
                    Add item
                  </button>
                </div>
              </div>
            </div>
          )}

          {showRules && (
            <ModRulesPanel
              settings={ruleSettings}
              draft={customDraft}
              onDraft={setCustomDraft}
              onChange={updateRules}
            />
          )}

          <section className="conveyor-workspace cv-workspace">
            <div className="conveyor-left cv-left">
              <div className="cv-listhead">
                <span className="cv-view" role="group" aria-label="View">
                  <button type="button" className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}>List</button>
                  <button type="button" className={view === 'grid' ? 'on' : ''} aria-pressed={view === 'grid'} onClick={() => setView('grid')}>Stash grid</button>
                </span>
                {view === 'list' && (
                  <label className="cv-sort">
                    Sort
                    <select value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}>
                      <option value="value">Value</option>
                      <option value="score">Roll score</option>
                      <option value="added">Newest</option>
                    </select>
                  </label>
                )}
                {filterVerdict !== 'all' && (
                  <button type="button" className="cv-clear-filter" onClick={() => setFilterVerdict('all')}>
                    Showing {VERDICT_TEXT[filterVerdict]} · show all
                  </button>
                )}
              </div>

              {state.items.length === 0 ? (
                <div className="cv-empty">
                  <strong>No items yet</strong>
                  <ol>
                    <li>Press <b>Start listening</b>, switch to PoE 2 and press <kbd>Ctrl</kbd>+<kbd>C</kbd> on each waystone, tablet or item in your stash.</li>
                    <li>Each one is priced on Trade 2 in the background.</li>
                    <li>Copy the sell regex and paste it into your stash search to find what to list.</li>
                  </ol>
                  <button type="button" onClick={loadDemoBatch}>Try with {CONVEYOR_DEMO_BATCH.length} sample items</button>
                </div>
              ) : view === 'list' ? (
                <ul className="cv-list" aria-label={`Items in ${state.tabName}`}>
                  {listItems.map(item => {
                    const ex = effectiveItemEx(item);
                    const top = topModLabel(item);
                    const dangerMods = (item.roll.mods ?? []).filter(mod => mod.kind === 'danger').length;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={`cv-row ${verdictClass(item.roll.verdict)}${selectedItem?.id === item.id ? ' selected' : ''}`}
                          aria-pressed={selectedItem?.id === item.id}
                          onClick={() => setSelectedId(item.id)}
                          onContextMenu={event => {
                            event.preventDefault();
                            removeItems([item.id], `Removed "${item.name}"`);
                          }}
                          title={`${item.name}\n${item.base}${item.tier ? ` · Tier ${item.tier}` : ''}\n${item.roll.reason}${item.error ? `\nPrice error: ${item.error}` : ''}\nRight-click to remove`}
                        >
                          <CurrencyIcon id={itemIconId(item)} fallbackId="waystone" size={28} />
                          <span className="cv-row-name">
                            <b>{item.name}</b>
                            <small>
                              {item.tier ? `T${item.tier} · ` : ''}{top ? `★ ${top}` : item.base}
                              {dangerMods > 0 && <em className="cv-row-warn"> · ⚠ {dangerMods} dangerous</em>}
                            </small>
                          </span>
                          <span className="cv-score" title={`Roll score ${item.roll.score} / 100`}>
                            <i style={{width: `${Math.max(4, item.roll.score)}%`}}/>
                            <small>{item.roll.score}</small>
                          </span>
                          <StatusChip item={item}/>
                          <span className="cv-row-price">
                            {item.status === 'pricing' || item.status === 'queued' ? <small className="muted">…</small> : <PriceTag ex={ex}/>}
                          </span>
                          <span className={`conveyor-verdict-pill ${verdictClass(item.roll.verdict)}`}>{item.roll.verdictLabel}</span>
                        </button>
                      </li>
                    );
                  })}
                  {listItems.length === 0 && <li className="cv-none">No items match this filter.</li>}
                </ul>
              ) : (
                <div
                  className="conveyor-stash-grid"
                  style={{gridTemplateColumns: `repeat(${visibleCols}, minmax(0, 1fr))`}}
                  role="grid"
                  aria-label={`Tab grid ${state.tabName}`}
                >
                  {Array.from({length: visibleRows}).map((_, row) =>
                    Array.from({length: visibleCols}).map((__, col) => {
                      const item = slotMap.get(`${col}:${row}`);
                      const hiddenByFilter =
                        item && filterVerdict !== 'all' && item.roll.verdict !== filterVerdict;
                      const active = item && selectedItem?.id === item.id;
                      if (!item) {
                        return (
                          <div
                            key={`${col}:${row}`}
                            className="conveyor-cell empty"
                            title={`Empty cell ${col + 1}:${row + 1}`}
                          />
                        );
                      }
                      const ex = effectiveItemEx(item);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`conveyor-cell filled ${verdictClass(item.roll.verdict)}${
                            active ? ' selected' : ''
                          }${hiddenByFilter ? ' dimmed' : ''}`}
                          onClick={() => setSelectedId(item.id)}
                          onContextMenu={event => {
                            event.preventDefault();
                            removeItems([item.id], `Removed "${item.name}"`);
                          }}
                          title={`${item.name} · ${item.roll.verdictLabel} · ${formatExOrDiv(ex)}${
                            topModLabel(item) ? ` · ★ ${topModLabel(item)}` : ''
                          }
Right-click to remove`}
                        >
                          {topModLabel(item) && <span className="conv-cell-star" aria-label="Top mod">★</span>}
                          <CurrencyIcon id={itemIconId(item)} fallbackId="waystone" size={22} />
                          <span className="conveyor-cell-price">
                            {item.status === 'pricing' ? '…' : formatExOrDiv(ex)}
                          </span>
                          <span className="conveyor-cell-score">{item.roll.score}</span>
                        </button>
                      );
                    }),
                  )}
                </div>
              )}
            </div>

            <aside className="conveyor-inspector cv-inspector" aria-label="Selected item inspector">
              {selectedItem ? (
                <>
                  <div className="conveyor-ins-head">
                    <CurrencyIcon id={itemIconId(selectedItem)} fallbackId="waystone" size={36} />
                    <div className="conveyor-ins-title">
                      <strong>{selectedItem.name}</strong>
                      <small>
                        {selectedItem.base} · cell {selectedItem.col + 1}:{selectedItem.row + 1}
                        {selectedItem.tier ? ` · T${selectedItem.tier}` : ''}
                      </small>
                    </div>
                    <span className={`conveyor-verdict-pill ${verdictClass(selectedItem.roll.verdict)}`}>
                      {selectedItem.roll.verdictLabel}
                    </span>
                  </div>

                  <div className="conveyor-ins-metrics">
                    <div>
                      <small>Price · {selectedItem.priceSource}</small>
                      <strong className="cv-ins-price">
                        <PriceTag ex={effectiveItemEx(selectedItem)} size={20}/>
                      </strong>
                      <small>{selectedItem.listingsCount > 0 ? `${selectedItem.listingsCount} listings` : <StatusChip item={selectedItem}/>}</small>
                    </div>
                    <div>
                      <small>Roll score</small>
                      <strong>{selectedItem.roll.score} / 100</strong>
                      <span className="cv-score cv-score-wide" aria-hidden="true"><i style={{width: `${Math.max(4, selectedItem.roll.score)}%`}}/></span>
                    </div>
                  </div>

                  {selectedItem.status === 'error' && selectedItem.error && (
                    <p className="cv-error" role="alert">Pricing failed: {selectedItem.error}</p>
                  )}
                  {selectedItem.priceFixerWarning && (
                    <p className="qp-fixer-warn">
                      Warning: the cheapest listing is far below the median — possible price fixer.
                    </p>
                  )}

                  <p className="conveyor-ins-reason">{selectedItem.roll.reason}</p>

                  <ul className="conveyor-ins-mods conv-mods-editable">
                    {(selectedItem.roll.mods ?? []).map(mod => (
                      <li
                        key={mod.index}
                        className={`${
                          mod.kind === 'danger' ? 'mod-danger' : mod.kind === 'valuable' ? 'mod-valuable' : ''
                        }${mod.tier === 'top' && mod.kind === 'valuable' ? ' mod-top' : ''}${mod.manual ? ' mod-manual' : ''}`}
                      >
                        <button
                          type="button"
                          className="conv-mod-toggle"
                          aria-pressed={mod.kind === 'valuable'}
                          onClick={() => toggleModOverride(selectedItem, mod, 'valuable')}
                          onContextMenu={event => {
                            event.preventDefault();
                            toggleModOverride(selectedItem, mod, 'danger');
                          }}
                          title={`${mod.reason ?? 'Not highlighted'}
Left-click: valuable / clear, right-click: dangerous / clear`}
                        >
                          <span>{mod.raw}</span>
                          {mod.kind === 'danger' && <em>{mod.manual ? 'Dangerous · manual' : 'Dangerous'}</em>}
                          {mod.kind === 'valuable' && (
                            <em>
                              {mod.manual ? 'Valuable · manual' : `${TIER_LABEL[mod.tier ?? 'high']} +${mod.weight}`}
                            </em>
                          )}
                          {mod.kind === 'neutral' && mod.manual && <em className="conv-mod-off">cleared</em>}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <small className="muted conv-mods-hint">
                    Wrong highlight? Left-click a mod for valuable/clear, right-click for dangerous/clear.
                  </small>

                  <div className="actions cv-ins-actions">
                    {selectedTradeHref && (
                      <a
                        className="btn-link primary"
                        href={selectedTradeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open Trade ↗
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={pricingBusy}
                      onClick={() => void priceItems([selectedItem.id])}
                    >
                      Refresh price
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRollerInput(selectedItem.rawText);
                        setSubtab('roller');
                      }}
                    >
                      To roller
                    </button>
                    <button
                      type="button"
                      className="cv-danger-btn"
                      onClick={() => removeItems([selectedItem.id], `Removed "${selectedItem.name}"`)}
                      title="Delete, or right-click the row"
                    >
                      Remove
                    </button>
                  </div>
                </>
              ) : (
                <div className="conveyor-empty-inspector">
                  <strong>{state.items.length ? 'Pick an item' : 'Details show here'}</strong>
                  <p className="muted">
                    {state.items.length
                      ? 'Click a row to see its price, roll score and mods. Right-click a row to remove it.'
                      : 'Price, roll score and the mods of the selected item.'}
                  </p>
                </div>
              )}
            </aside>
          </section>
        </>
      ) : (
        <section className="roller-panel">
          <div className="sectionhead">
            <div>
              <h2>Tablets & Waystones rolling helper</h2>
              <small className="muted">
                Patch {activeProfile.patch} · verified {activeProfile.verifiedAt} · ready-made stash regex and roll scoring
              </small>
            </div>
          </div>

          <div className="roller-profiles" role="group" aria-label="Rolling profiles">
            {ROLL_PROFILES.map(profile => (
              <button
                key={profile.id}
                type="button"
                className={profile.id === rollerProfileId ? 'primary' : ''}
                aria-pressed={profile.id === rollerProfileId}
                onClick={() => setRollerProfileId(profile.id)}
              >
                <strong>{profile.title}</strong>
                <small>{profile.description}</small>
              </button>
            ))}
          </div>

          <div className="roller-regex-card">
            <div className="roller-regex-opts">
              <label className="roller-check">
                <input
                  type="checkbox"
                  checked={excludeDanger}
                  onChange={e => setExcludeDanger(e.target.checked)}
                />
                <span>Exclude dangerous mods (!reflect / !no regen)</span>
              </label>
              <label className="conveyor-inline-label">
                Min. Rarity %
                <select value={minRarity} onChange={e => setMinRarity(Number(e.target.value))}>
                  <option value={0}>No limit</option>
                  <option value={50}>50%+</option>
                  <option value={60}>60%+</option>
                  <option value={80}>80%+</option>
                </select>
              </label>
              <small className="muted mono">{rollerRegex.length} / 250 chars</small>
            </div>

            <div className="roller-regex-box">
              <code className="mono">{rollerRegex}</code>
              <button
                type="button"
                className="primary"
                onClick={() => void copyText(rollerRegex, 'rolling regex')}
              >
                Copy regex
              </button>
            </div>
          </div>

          <div className="roller-eval-grid">
            <div className="roller-eval-input">
              <div className="sectionhead">
                <h3>Roll check</h3>
                <div className="actions">
                  <button type="button" onClick={() => setRollerInput(CONVEYOR_DEMO_BATCH[0])}>
                    Sample: Top Waystone
                  </button>
                  <button type="button" onClick={() => setRollerInput(CONVEYOR_DEMO_BATCH[1])}>
                    Sample: Abyss Tablet
                  </button>
                  <button type="button" onClick={() => setRollerInput(CONVEYOR_DEMO_BATCH[2])}>
                    Sample: Dangerous Reflect
                  </button>
                </div>
              </div>
              <textarea
                rows={7}
                value={rollerInput}
                placeholder="Paste a copied item (Ctrl+C) to score its roll…"
                onChange={e => setRollerInput(e.target.value)}
              />
            </div>

            <div className="roller-eval-result">
              {rollerEval ? (
                <>
                  <div className="roller-score-head">
                    <div>
                      <small className="muted">Roll score</small>
                      <strong className="roller-score-num">{rollerEval.score} / 100</strong>
                    </div>
                    <span className={`conveyor-verdict-pill ${verdictClass(rollerEval.verdict)}`}>
                      {rollerEval.verdictLabel}
                    </span>
                  </div>
                  <p>{rollerEval.reason}</p>
                  <div className="roller-tags">
                    {rollerEval.matchedTargets.map(tag => (
                      <span key={tag} className="qp-badge-valuable">
                        ★ {tag}
                      </span>
                    ))}
                    {rollerEval.matchedDanger.map(tag => (
                      <span key={tag} className="qp-badge-danger">
                        ⚠ {tag}
                      </span>
                    ))}
                  </div>
                  <div className="actions" style={{marginTop: 12}}>
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        ingestRawItem(rollerInput);
                        setSubtab('conveyor');
                      }}
                    >
                      Add to Conveyor →
                    </button>
                  </div>
                </>
              ) : (
                <p className="muted">Paste item text on the left or pick one of the samples.</p>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

const TIER_OPTIONS: {value: ModValueTier | 'off'; label: string}[] = [
  {value: 'top', label: 'Top'},
  {value: 'high', label: 'Valuable'},
  {value: 'medium', label: 'Bonus'},
  {value: 'off', label: 'Off'},
];

/** Rules panel: retune built-in mod tiers, switch rules off, add own text rules. */
function ModRulesPanel({
  settings,
  draft,
  onDraft,
  onChange,
}: {
  settings: WaystoneRuleSettings;
  draft: {text: string; kind: 'valuable' | 'danger'; tier: ModValueTier};
  onDraft: (next: {text: string; kind: 'valuable' | 'danger'; tier: ModValueTier}) => void;
  onChange: (next: WaystoneRuleSettings) => void;
}) {
  const groups: {title: string; kind: 'valuable' | 'danger'}[] = [
    {title: 'Valuable mods (most valuable first)', kind: 'valuable'},
    {title: 'Dangerous mods', kind: 'danger'},
  ];
  const changed = Object.keys(settings.tierOverrides).length > 0 || settings.custom.length > 0;

  function setTier(id: string, base: ModValueTier, value: ModValueTier | 'off') {
    const tierOverrides = {...settings.tierOverrides};
    if (value === base) delete tierOverrides[id];
    else tierOverrides[id] = value;
    onChange({...settings, tierOverrides});
  }

  function addCustom() {
    const text = draft.text.trim();
    if (!text) return;
    onChange({...settings, custom: [...settings.custom, {id: `custom-${Date.now()}`, text, kind: draft.kind, tier: draft.tier}]});
    onDraft({...draft, text: ''});
  }

  return (
    <div className="conv-rules" aria-label="Mod highlight rules">
      <div className="conv-rules-head">
        <div>
          <strong>Valuable mods</strong>
          <small className="muted">
            Top = the map sells on its own. Rules are shared by the conveyor and price check. Changes rescore the batch right away.
          </small>
        </div>
        <button type="button" disabled={!changed} onClick={() => onChange({tierOverrides: {}, custom: []})}>
          Reset
        </button>
      </div>

      <div className="conv-rules-custom">
        <input
          value={draft.text}
          maxLength={200}
          placeholder="Custom mod: part of the text (# = number) or /regex/"
          onChange={e => onDraft({...draft, text: e.target.value})}
          onKeyDown={e => {
            if (e.key === 'Enter') addCustom();
          }}
        />
        <select value={draft.kind} onChange={e => onDraft({...draft, kind: e.target.value === 'danger' ? 'danger' : 'valuable'})}>
          <option value="valuable">Valuable</option>
          <option value="danger">Dangerous</option>
        </select>
        <select
          value={draft.tier}
          disabled={draft.kind === 'danger'}
          onChange={e => onDraft({...draft, tier: e.target.value as ModValueTier})}
        >
          <option value="top">Top</option>
          <option value="high">Valuable</option>
          <option value="medium">Bonus</option>
        </select>
        <button type="button" className="primary" disabled={!draft.text.trim()} onClick={addCustom}>
          Add
        </button>
      </div>

      {settings.custom.length > 0 && (
        <ul className="conv-rules-list">
          {settings.custom.map(rule => (
            <li key={rule.id} className={rule.kind === 'danger' ? 'is-danger' : 'is-valuable'}>
              <span className="conv-rule-name">{rule.text}</span>
              <small className="muted">{rule.kind === 'danger' ? 'Dangerous' : TIER_LABEL[rule.tier]} · custom</small>
              <button
                type="button"
                onClick={() => onChange({...settings, custom: settings.custom.filter(item => item.id !== rule.id)})}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}

      {groups.map(group => (
        <div key={group.kind}>
          <h4 className="conv-rules-group">{group.title}</h4>
          <ul className="conv-rules-list">
            {WAYSTONE_RULES.filter(rule => rule.kind === group.kind).map(rule => {
              const current = settings.tierOverrides[rule.id] ?? rule.tier;
              return (
                <li
                  key={rule.id}
                  className={`${group.kind === 'danger' ? 'is-danger' : 'is-valuable'}${current === 'off' ? ' is-off' : ''}`}
                >
                  <span className="conv-rule-name" title={rule.reason}>
                    {rule.label}
                    <small className="muted mono">{rule.example}</small>
                  </span>
                  {group.kind === 'valuable' ? (
                    <select value={current} onChange={e => setTier(rule.id, rule.tier, e.target.value as ModValueTier | 'off')}>
                      {TIER_OPTIONS.map(option => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <label className="roller-check">
                      <input
                        type="checkbox"
                        checked={current !== 'off'}
                        onChange={e => setTier(rule.id, rule.tier, e.target.checked ? rule.tier : 'off')}
                      />
                      <span>On</span>
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
