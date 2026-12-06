import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {buildPriceCheckPayload, buildPriceCheckTradeUrl} from '../shared/priceCheck';
import {
  addConveyorItem,
  applyConveyorPrice,
  buildSellStashRegex,
  CONVEYOR_DEMO_BATCH,
  createConveyorState,
  effectiveItemEx,
  removeConveyorItem,
  rescoreConveyor,
  summarizeConveyor,
  type ConveyorItem,
  type ConveyorState,
} from '../shared/stashConveyor';
import {buildRollerRegex, getRollProfile, ROLL_PROFILES, scoreRolledItem, type RollVerdict} from '../shared/tabletRoller';
import {type TradeSummary} from '../shared/tradeRateLimit';
import {CurrencyIcon} from './currencyArt';
import {call, isTauri, read, subscribe, write} from './native';

const STORAGE_KEY = 'stash-conveyor-v1';
const DEFAULT_DIV_EX = 119;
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
  if (c.includes('chaos')) return Math.round(amount * 0.5 * 10) / 10;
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

  // Restore persisted conveyor state on mount
  useEffect(() => {
    let active = true;
    void read<ConveyorState | null>(STORAGE_KEY, null).then(saved => {
      if (!active || !saved || !Array.isArray(saved.items)) return;
      setState(saved);
      if (saved.items[0]) setSelectedId(saved.items[0].id);
    });
    return () => {
      active = false;
    };
  }, []);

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
        : 'Все 6 тестовых предметов уже в сетке.',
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

      {statusMsg && (
        <p className="conveyor-status" role="status">
          {statusMsg}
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
                <button type="button" onClick={loadDemoBatch}>
                  Демо (6 шт.)
                </button>
                <button
                  type="button"
                  disabled={state.items.length === 0}
                  onClick={() => {
                    cancelQueueRef.current = true;
                    setState(prev => createConveyorState(prev.tabName, prev.gridSize, prev.profileId));
                    setSelectedId('');
                    setProgress(null);
                    setStatusMsg('Партия очищена.');
                  }}
                >
                  Очистить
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
                      onChange={e => setState(prev => rescoreConveyor(prev, e.target.value))}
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
                        title={`${item.name} · ${item.roll.verdictLabel} · ${formatExOrDiv(ex)}`}
                      >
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

                  <ul className="conveyor-ins-mods">
                    {selectedItem.analysis.mods.map(mod => (
                      <li
                        key={mod.index}
                        className={
                          mod.highlight === 'danger'
                            ? 'mod-danger'
                            : mod.highlight === 'valuable'
                              ? 'mod-valuable'
                              : ''
                        }
                      >
                        <span>{mod.raw}</span>
                        {mod.highlight === 'danger' && <em>Опасно</em>}
                        {mod.highlight === 'valuable' && <em>Ценно</em>}
                      </li>
                    ))}
                  </ul>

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
                      onClick={() => {
                        setState(prev => removeConveyorItem(prev, selectedItem.id));
                        setSelectedId('');
                      }}
                    >
                      Удалить
                    </button>
                  </div>
                </>
              ) : (
                <div className="conveyor-empty-inspector">
                  <strong>Сетка пуста</strong>
                  <p className="muted">
                    Нажми «Слушать Ctrl+C из PoE 2» и пройдись по табличкам/вейстоунам в тайнике (или просто нажми Ctrl+V здесь / «Демо (6 шт.)»).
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
