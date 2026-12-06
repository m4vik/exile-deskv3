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
    setStatusMsg(`${label} · Ctrl+Z — вернуть`);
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
        ? `Возвращено: ${restored}`
        : `Возвращено ${restored} из ${undo.items.length} (остальные ячейки уже заняты).`,
    );
  }, [undo]);

  const clearAll = useCallback(() => {
    cancelQueueRef.current = true;
    setProgress(null);
    const ids = stateRef.current.items.map(item => item.id);
    removeItems(ids, `Партия очищена (${ids.length})`);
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
        removeItems([current.id], `Удалён «${current.name}»`);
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
      if (!fromCapture) setStatusMsg('В буфере не карточка предмета PoE 2 (скопируй предмет в игре через Ctrl+C).');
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
      setStatusMsg(`Добавлен «${item.name}» (${item.col + 1}:${item.row + 1}) · ${item.roll.verdictLabel}`);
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

  // Fallback poll while the window is visible: covers builds where the native watcher isn't
  // running, and web mode. De-duplicated with the native event by clipboard sequence number.
  useEffect(() => {
    if (!capturing) return;
    let active = true;
    let lastSeq = -1;
    if (isTauri()) {
      void call<number>('clipboard_sequence', {}).then(seq => {
        lastSeq = seq;
        if (capture.lastSeq < seq) capture.lastSeq = seq;
      }).catch(() => {});
    }

    const pollClipboard = async () => {
      if (!active || document.visibilityState === 'hidden') return;
      try {
        if (isTauri()) {
          const seq = await call<number>('clipboard_sequence', {});
          if (!active || seq === lastSeq || lastSeq === -1) {
            lastSeq = seq;
            return;
          }
          lastSeq = seq;
          if (seq === capture.lastSeq) return;
          const text = await call<string>('read_item_clipboard', {});
          if (text.includes('Item Class:') || text.includes('Класс предмета:')) acceptCopy(text, seq);
        } else {
          const text = await navigator.clipboard.readText().catch(() => '');
          const trimmed = text.trim();
          if (!trimmed || trimmed === capture.lastText) return;
          acceptCopy(trimmed, null);
        }
      } catch {
        // Clipboard temporarily busy; the next tick retries.
      }
    };

    const timer = window.setInterval(() => void pollClipboard(), 400);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [capturing]);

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
                priceSource: data.cached ? 'trade2 (кеш)' : 'trade2',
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
                priceSource: 'нет точных лотов · ориентир ролла',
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
              priceSource: 'ориентир ролла (офлайн)',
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
            ? `Оценено ${done}/${queue.length} (живых ответов trade2: ${liveHits}).`
            : `Оценено ${done}/${queue.length} по профилю ролла (локальный сервер рынка недоступен).`,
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
      setStatusMsg(`Скопировано: ${label}`);
    } catch {
      setStatusMsg(`Готово (${label}) — выдели и скопируй вручную.`);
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
        ? `Загружено ${addedCount} примеров Waystones & Tablets в «${next.tabName}»${autoPrice ? ' — оцениваю в фоне…' : ''}`
        : `Все ${CONVEYOR_DEMO_BATCH.length} тестовых предметов уже в сетке.`,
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
      <div className="market-views" role="tablist" aria-label="Инструменты пакетной оценки и роллинга">
        <button
          type="button"
          role="tab"
          aria-selected={subtab === 'conveyor'}
          aria-pressed={subtab === 'conveyor'}
          onClick={() => setSubtab('conveyor')}
        >
          <CurrencyIcon id="divine" size={20} /> Конвейер тайника ({state.items.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subtab === 'roller'}
          aria-pressed={subtab === 'roller'}
          onClick={() => setSubtab('roller')}
        >
          <CurrencyIcon id="chaos" size={20} /> Помощник роллинга
        </button>
        {onSimulateWhisper && (
          <button
            type="button"
            className="conveyor-whisper-test"
            onClick={onSimulateWhisper}
            title="Показать пример карточки входящего торгового шёпота (@From)"
          >
            Тест шёпота @From
          </button>
        )}
      </div>

      {(statusMsg || undo) && (
        <p className="conveyor-status" role="status">
          {statusMsg}
          {undo && (
            <button type="button" className="conv-undo" onClick={undoRemoval} title="Ctrl+Z">
              Вернуть ({undo.items.length})
            </button>
          )}
        </p>
      )}

      {subtab === 'conveyor' ? (
        <>
          <section className="conveyor-controls">
            <div className="sectionhead">
              <div>
                <h2>Конвейер · {state.tabName}</h2>
                <small className="muted">
                  Включи захват и просто жми <strong>Ctrl+C</strong> по предметам в тайнике PoE 2 (или <strong>Ctrl+V</strong> здесь) — предметы сами добавятся и оценятся в фоне.
                </small>
              </div>
              <div className="actions">
                <button
                  type="button"
                  className={capturing ? 'primary conv-capture on' : 'conv-capture'}
                  aria-pressed={capturing}
                  title="Пока включено, каждый Ctrl+C по предмету в PoE 2 сразу добавляет его сюда, даже если окно Exile Desk свёрнуто"
                  onClick={() => {
                    const next = !capturing;
                    setCapturing(next);
                    setStatusMsg(
                      next
                        ? 'Слушаю Ctrl+C — переключись в PoE 2, наведи на предмет и жми Ctrl+C. Каждое нажатие = новый предмет.'
                        : `Захват остановлен · добавлено ${capture.added}.`,
                    );
                  }}
                >
                  {capturing ? `● Слушаю Ctrl+C · добавлено ${capturedCount}` : 'Слушать Ctrl+C из PoE 2'}
                </button>
                <button
                  type="button"
                  aria-pressed={autoPrice}
                  onClick={() => setAutoPrice(prev => !prev)}
                  title="Автоматически отправлять новые предметы в фоновую очередь Trade 2"
                >
                  Авто-оценка: {autoPrice ? 'Вкл' : 'Выкл'}
                </button>
                {pricingBusy ? (
                  <button
                    type="button"
                    onClick={() => {
                      cancelQueueRef.current = true;
                    }}
                  >
                    Стоп ({progress ? `${progress.done}/${progress.total}` : '…'})
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={state.items.length === 0}
                    onClick={() => void priceItems()}
                  >
                    Переоценить всё
                  </button>
                )}
                <button
                  type="button"
                  className={showSettings ? 'primary' : ''}
                  aria-expanded={showSettings}
                  onClick={() => setShowSettings(prev => !prev)}
                >
                  Настройки / Вставка
                </button>
                <button
                  type="button"
                  className={showRules ? 'primary' : ''}
                  aria-expanded={showRules}
                  onClick={() => setShowRules(prev => !prev)}
                  title="Какие моды подсвечиваются как ценные или опасные и сколько они весят"
                >
                  Ценные моды
                </button>
                <button type="button" onClick={loadDemoBatch}>
                  Демо ({CONVEYOR_DEMO_BATCH.length} шт.)
                </button>
                <button
                  type="button"
                  disabled={state.items.length === 0}
                  onClick={clearAll}
                  title="Очистить всю партию (Shift+Delete). Вернуть — Ctrl+Z"
                >
                  Очистить · Shift+Del
                </button>
              </div>
            </div>

            {showSettings && (
              <div className="conveyor-settings-drawer">
                <div className="conveyor-config-row">
                  <label>
                    Вкладка тайника
                    <input
                      value={state.tabName}
                      maxLength={40}
                      onChange={e => setState(prev => ({...prev, tabName: e.target.value}))}
                    />
                  </label>
                  <label>
                    Сетка
                    <select
                      value={state.gridSize}
                      onChange={e =>
                        setState(prev => ({...prev, gridSize: Number(e.target.value) === 24 ? 24 : 12}))
                      }
                    >
                      <option value={12}>Обычная (12×12)</option>
                      <option value={24}>Quad (24×24)</option>
                    </select>
                  </label>
                  <label>
                    Профиль ролла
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
                    placeholder="Ручная вставка текста предмета (или просто нажми Ctrl+V в любом месте этой вкладки)…"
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
                      Добавить в сетку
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

            <div className="conveyor-kpi-grid">
              <div className="conveyor-kpi">
                <small>Предметов в партии</small>
                <strong>{summary.totalItems}</strong>
                <span>Оценено: {summary.pricedCount}</span>
              </div>
              <div className="conveyor-kpi">
                <small>Оценка партии</small>
                <strong>{summary.totalEx} ex</strong>
                <span>≈ {summary.totalDiv} div</span>
              </div>
              <div className="conveyor-kpi conv-kpi-sell">
                <small>На продажу / Топ-ролл</small>
                <strong>{summary.sellCount}</strong>
                <span>Рабочих: {summary.runCount}</span>
              </div>
              <div className="conveyor-kpi conv-kpi-danger">
                <small>Опасные / Реролл</small>
                <strong>{summary.dangerCount} / {summary.rerollCount}</strong>
                <span>Проверь перед запуском</span>
              </div>
            </div>
          </section>

          <section className="conveyor-workspace">
            <div className="conveyor-left">
              <div className="conveyor-filter-row">
                <div className="farm-chip-row" role="group" aria-label="Фильтр вердиктов">
                  {(
                    [
                      ['all', `Все (${summary.totalItems})`],
                      ['sell', `Продавать (${summary.sellCount})`],
                      ['run', `Бежать (${summary.runCount})`],
                      ['reroll', `Реролл (${summary.rerollCount})`],
                      ['danger', `Опасно (${summary.dangerCount})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={filterVerdict === key ? 'primary' : ''}
                      aria-pressed={filterVerdict === key}
                      onClick={() => setFilterVerdict(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="conveyor-sell-bar">
                  <label className="conveyor-inline-label">
                    Порог
                    <select
                      value={sellThreshold}
                      onChange={e => setSellThreshold(Number(e.target.value))}
                    >
                      <option value={10}>от 10 ex</option>
                      <option value={15}>от 15 ex</option>
                      <option value={25}>от 25 ex</option>
                      <option value={50}>от 50 ex</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    className={sellRegex ? 'primary' : ''}
                    disabled={!sellRegex}
                    onClick={() => void copyText(sellRegex, 'regex «На продажу»')}
                  >
                    Копировать regex «На продажу»
                  </button>
                </div>
              </div>

              <div
                className="conveyor-stash-grid"
                style={{gridTemplateColumns: `repeat(${visibleCols}, minmax(0, 1fr))`}}
                role="grid"
                aria-label={`Сетка вкладки ${state.tabName}`}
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
                          title={`Свободная ячейка ${col + 1}:${row + 1}`}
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
                          removeItems([item.id], `Удалён «${item.name}»`);
                        }}
                        title={`${item.name} · ${item.roll.verdictLabel} · ${formatExOrDiv(ex)}${
                          topModLabel(item) ? ` · ★ ${topModLabel(item)}` : ''
                        }
ПКМ — удалить`}
                      >
                        {topModLabel(item) && <span className="conv-cell-star" aria-label="Топ-мод">★</span>}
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
            </div>

            <aside className="conveyor-inspector" aria-label="Инспектор выбранного предмета">
              {selectedItem ? (
                <>
                  <div className="conveyor-ins-head">
                    <CurrencyIcon id={itemIconId(selectedItem)} fallbackId="waystone" size={32} />
                    <div className="conveyor-ins-title">
                      <strong>{selectedItem.name}</strong>
                      <small>
                        {selectedItem.base} · ячейка {selectedItem.col + 1}:{selectedItem.row + 1}
                        {selectedItem.tier ? ` · T${selectedItem.tier}` : ''}
                      </small>
                    </div>
                    <span className={`conveyor-verdict-pill ${verdictClass(selectedItem.roll.verdict)}`}>
                      {selectedItem.roll.verdictLabel}
                    </span>
                  </div>

                  <div className="conveyor-ins-metrics">
                    <div>
                      <small>Цена ({selectedItem.priceSource})</small>
                      <strong>
                        {formatExOrDiv(effectiveItemEx(selectedItem))}
                        {selectedItem.listingsCount > 0 ? ` (${selectedItem.listingsCount} лотов)` : ''}
                      </strong>
                    </div>
                    <div>
                      <small>Скор ролла</small>
                      <strong>{selectedItem.roll.score} / 100</strong>
                    </div>
                  </div>

                  {selectedItem.priceFixerWarning && (
                    <p className="qp-fixer-warn">
                      Внимание: нижний лот сильно ниже медианы — возможен прайс-фиксер.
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
                          title={`${mod.reason ?? 'Не подсвечивается'}
ЛКМ — ценный / снять, ПКМ — опасный / снять`}
                        >
                          <span>{mod.raw}</span>
                          {mod.kind === 'danger' && <em>{mod.manual ? 'Опасно · вручную' : 'Опасно'}</em>}
                          {mod.kind === 'valuable' && (
                            <em>
                              {mod.manual ? 'Ценно · вручную' : `${TIER_LABEL[mod.tier ?? 'high']} +${mod.weight}`}
                            </em>
                          )}
                          {mod.kind === 'neutral' && mod.manual && <em className="conv-mod-off">снято</em>}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <small className="muted conv-mods-hint">
                    Подсветка неверная? ЛКМ по моду — ценный/снять, ПКМ — опасный/снять. Общие правила — «Ценные моды».
                  </small>

                  <div className="actions">
                    {selectedTradeHref && (
                      <a
                        className="btn-link"
                        href={selectedTradeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Открыть Trade ↗
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={pricingBusy}
                      onClick={() => void priceItems([selectedItem.id])}
                    >
                      Обновить цену
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRollerInput(selectedItem.rawText);
                        setSubtab('roller');
                      }}
                    >
                      В роллер
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItems([selectedItem.id], `Удалён «${selectedItem.name}»`)}
                      title="Delete или ПКМ по ячейке"
                    >
                      Удалить · Del
                    </button>
                  </div>
                </>
              ) : (
                <div className="conveyor-empty-inspector">
                  <strong>Сетка пуста</strong>
                  <p className="muted">
                    Нажми «Слушать Ctrl+C из PoE 2» и пройдись по табличкам/вейстоунам в тайнике (или просто нажми Ctrl+V здесь / «Демо»).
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
              <h2>Помощник роллинга Tablets & Waystones</h2>
              <small className="muted">
                Патч {activeProfile.patch} · проверено {activeProfile.verifiedAt} · готовый regex для тайника и скоринг ролла
              </small>
            </div>
          </div>

          <div className="roller-profiles" role="group" aria-label="Профили роллинга">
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
                <span>Исключать опасные моды (!reflect / !no regen)</span>
              </label>
              <label className="conveyor-inline-label">
                Мин. Rarity %
                <select value={minRarity} onChange={e => setMinRarity(Number(e.target.value))}>
                  <option value={0}>Не ограничивать</option>
                  <option value={50}>от 50%</option>
                  <option value={60}>от 60%</option>
                  <option value={80}>от 80%</option>
                </select>
              </label>
              <small className="muted mono">{rollerRegex.length} / 250 симв.</small>
            </div>

            <div className="roller-regex-box">
              <code className="mono">{rollerRegex}</code>
              <button
                type="button"
                className="primary"
                onClick={() => void copyText(rollerRegex, 'regex для роллинга')}
              >
                Копировать regex
              </button>
            </div>
          </div>

          <div className="roller-eval-grid">
            <div className="roller-eval-input">
              <div className="sectionhead">
                <h3>Проверка ролла</h3>
                <div className="actions">
                  <button type="button" onClick={() => setRollerInput(CONVEYOR_DEMO_BATCH[0])}>
                    Пример: Топ Waystone
                  </button>
                  <button type="button" onClick={() => setRollerInput(CONVEYOR_DEMO_BATCH[1])}>
                    Пример: Abyss Tablet
                  </button>
                  <button type="button" onClick={() => setRollerInput(CONVEYOR_DEMO_BATCH[2])}>
                    Пример: Опасный Reflect
                  </button>
                </div>
              </div>
              <textarea
                rows={7}
                value={rollerInput}
                placeholder="Вставь скопированный предмет (Ctrl+C) для оценки ролла…"
                onChange={e => setRollerInput(e.target.value)}
              />
            </div>

            <div className="roller-eval-result">
              {rollerEval ? (
                <>
                  <div className="roller-score-head">
                    <div>
                      <small className="muted">Оценка ролла</small>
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
                      Добавить в Конвейер →
                    </button>
                  </div>
                </>
              ) : (
                <p className="muted">Вставь текст предмета слева или выбери один из примеров.</p>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

const TIER_OPTIONS: {value: ModValueTier | 'off'; label: string}[] = [
  {value: 'top', label: 'Топ'},
  {value: 'high', label: 'Ценно'},
  {value: 'medium', label: 'Плюс'},
  {value: 'off', label: 'Выкл'},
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
    {title: 'Ценные моды (по убыванию ценности)', kind: 'valuable'},
    {title: 'Опасные моды', kind: 'danger'},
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
    <div className="conv-rules" aria-label="Правила подсветки модов">
      <div className="conv-rules-head">
        <div>
          <strong>Ценные моды</strong>
          <small className="muted">
            Топ = карта на продажу сама по себе. Правила общие для конвейера и прайс-чека. Изменения сразу пересчитывают партию.
          </small>
        </div>
        <button type="button" disabled={!changed} onClick={() => onChange({tierOverrides: {}, custom: []})}>
          Сбросить
        </button>
      </div>

      <div className="conv-rules-custom">
        <input
          value={draft.text}
          maxLength={200}
          placeholder="Свой мод: часть текста (# = число) или /regex/"
          onChange={e => onDraft({...draft, text: e.target.value})}
          onKeyDown={e => {
            if (e.key === 'Enter') addCustom();
          }}
        />
        <select value={draft.kind} onChange={e => onDraft({...draft, kind: e.target.value === 'danger' ? 'danger' : 'valuable'})}>
          <option value="valuable">Ценный</option>
          <option value="danger">Опасный</option>
        </select>
        <select
          value={draft.tier}
          disabled={draft.kind === 'danger'}
          onChange={e => onDraft({...draft, tier: e.target.value as ModValueTier})}
        >
          <option value="top">Топ</option>
          <option value="high">Ценно</option>
          <option value="medium">Плюс</option>
        </select>
        <button type="button" className="primary" disabled={!draft.text.trim()} onClick={addCustom}>
          Добавить
        </button>
      </div>

      {settings.custom.length > 0 && (
        <ul className="conv-rules-list">
          {settings.custom.map(rule => (
            <li key={rule.id} className={rule.kind === 'danger' ? 'is-danger' : 'is-valuable'}>
              <span className="conv-rule-name">{rule.text}</span>
              <small className="muted">{rule.kind === 'danger' ? 'Опасный' : TIER_LABEL[rule.tier]} · своё</small>
              <button
                type="button"
                onClick={() => onChange({...settings, custom: settings.custom.filter(item => item.id !== rule.id)})}
              >
                Удалить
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
                      <span>Вкл</span>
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
