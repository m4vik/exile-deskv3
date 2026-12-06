import {CurrencyIcon} from './currencyArt';
import {useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {
  analyzeItemForPriceCheck,
  buildPriceCheckPayload,
  buildPriceCheckTradeUrl,
  defaultModMin,
  type AnalyzedPriceItem,
  type PriceCheckOptions,
  type PriceTolerancePct,
} from '../shared/priceCheck';
import {type TradeListing, type TradeSummary} from '../shared/tradeRateLimit';
import {Appraisal} from './appraisal';
import {resolveInitialLeague} from './leagueState';
import {call, isTauri, subscribe, useOverlayFit} from './native';
import './priceCheck.css';

type LivePriceResult = {
  total: number;
  searchId: string;
  tradeUrl: string;
  summary: TradeSummary | null;
  listings: TradeListing[];
  received: number;
  cached?: boolean;
};

type Toggle = {on: boolean; value: string};
type Corrupted = 'any' | 'yes' | 'no';
type Status = 'securable' | 'online';

const STATUS_KEY = 'exile-desk:price-status';

const SAMPLE_ITEMS: {label: string; raw: string}[] = [
  {
    label: 'Редкая броня',
    raw: [
      'Item Class: Body Armours',
      'Rarity: Rare',
      'Doom Shell',
      'Vile Robe',
      '--------',
      'Quality: +20% (augmented)',
      'Energy Shield: 312 (augmented)',
      '--------',
      'Requirements:',
      'Level: 65',
      'Int: 121',
      '--------',
      'Sockets: S S',
      '--------',
      'Item Level: 81',
      '--------',
      '+86 to maximum Life',
      '+42% to Fire Resistance',
      '+38% to Lightning Resistance',
      '+31% to Cold Resistance',
    ].join('\n'),
  },
  {
    label: 'Waystone T15',
    raw: [
      'Item Class: Waystones',
      'Rarity: Rare',
      'Blighted Route',
      'Waystone (Tier 15)',
      '--------',
      'Waystone Tier: 15',
      '--------',
      'Item Level: 80',
      '--------',
      'Monsters reflect 18% of Elemental Damage',
      '92% increased Rarity of Items found in your Maps',
      '26% increased Pack Size',
      '45% increased number of Rare Monsters',
      '--------',
      'Corrupted',
    ].join('\n'),
  },
  {
    label: 'Редкое кольцо',
    raw: [
      'Item Class: Rings',
      'Rarity: Rare',
      'Storm Coil',
      'Gold Ring',
      '--------',
      'Item Level: 82',
      '--------',
      '+86 to maximum Life',
      '+42% to Fire Resistance',
      '+38% to Lightning Resistance',
      '22% increased Rarity of Items found',
    ].join('\n'),
  },
];

const RARITY_CLASS: Record<string, string> = {
  'Обычный': 'normal', 'Магический': 'magic', 'Редкий': 'rare', 'Уникальный': 'unique', 'Валюта': 'currency', 'Камень': 'gem',
};

const CURRENCY_LABEL: Record<string, string> = {
  exalted: 'ex', divine: 'div', chaos: 'c', alch: 'alch', aug: 'aug', transmute: 'trans', regal: 'regal', vaal: 'vaal', annul: 'annul',
};

function safeTradeHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'www.pathofexile.com' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function formatAge(iso?: string): string {
  if (!iso) return '';
  const diffMin = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (!Number.isFinite(diffMin)) return '';
  if (diffMin < 1) return 'только что';
  if (diffMin < 60) return `${diffMin} мин`;
  const hours = Math.floor(diffMin / 60);
  return hours < 24 ? `${hours} ч` : `${Math.floor(hours / 24)} д`;
}

function formatAmount(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(value < 10 ? 2 : 1).replace(/\.?0+$/, '');
}

/** Numbers inside a mod line are what the player compares, so they get their own colour. */
function ModText({text}: {text: string}) {
  const parts = text.split(/([+-]?\d+(?:\.\d+)?%?)/);
  return <>{parts.map((part, i) => i % 2 ? <b key={i} className="pc-num">{part}</b> : part)}</>;
}

function Price({amount, currency, size = 16}: {amount: number; currency: string; size?: number}) {
  const key = currency.toLowerCase();
  return <span className="pc-price">
    <strong>{formatAmount(amount)}</strong>
    <CurrencyIcon id={key} size={size} />
    <small>{CURRENCY_LABEL[key] ?? key}</small>
  </span>;
}

function numberOrUndefined(value: string): number | undefined {
  const parsed = Number(value.replace(',', '.'));
  return value.trim() && Number.isFinite(parsed) ? parsed : undefined;
}

function initialStatus(): Status {
  try {
    return window.localStorage.getItem(STATUS_KEY) === 'online' ? 'online' : 'securable';
  } catch {
    return 'securable';
  }
}

function FilterChip({label, toggle, onChange, title}: {label: string; toggle: Toggle; onChange: (next: Toggle) => void; title?: string}) {
  return <label className={'pc-chip' + (toggle.on ? ' on' : '')} title={title}>
    <input type="checkbox" checked={toggle.on} onChange={event => onChange({...toggle, on: event.target.checked})} />
    <span>{label} ≥</span>
    <input className="pc-chip-num" inputMode="numeric" value={toggle.value} aria-label={`${label}, минимум`}
      onChange={event => onChange({on: true, value: event.target.value.replace(/[^\d]/g, '')})} />
  </label>;
}

export function QuickPrice({host, token, shortcut, onClose, onItems}: {
  host: string; token: string; shortcut?: string; onClose: () => void; onItems: (raw: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useOverlayFit(root);
  const [raw, setRaw] = useState('');
  const [pending, setPending] = useState(isTauri);
  const [fromClipboard, setFromClipboard] = useState(false);
  const [autoSearch, setAutoSearch] = useState(false);
  const [league, setLeague] = useState('');
  const [tolerance, setTolerance] = useState<PriceTolerancePct>(10);
  const [selectedMods, setSelectedMods] = useState<number[]>([]);
  const [mins, setMins] = useState<Record<number, string>>({});
  const [status, setStatus] = useState<Status>(initialStatus);
  const [itemLevel, setItemLevel] = useState<Toggle>({on: false, value: ''});
  const [quality, setQuality] = useState<Toggle>({on: false, value: ''});
  const [sockets, setSockets] = useState<Toggle>({on: false, value: ''});
  const [corrupted, setCorrupted] = useState<Corrupted>('any');
  const [checking, setChecking] = useState(false);
  const [liveResult, setLiveResult] = useState<LivePriceResult | null>(null);
  const [resultKey, setResultKey] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState('');

  const analyzed = useMemo(() => analyzeItemForPriceCheck(raw), [raw]);

  const options: PriceCheckOptions = useMemo(() => {
    const parsedMins: Record<number, number | null> = {};
    for (const [index, value] of Object.entries(mins)) parsedMins[Number(index)] = numberOrUndefined(value) ?? null;
    return {
      mins: parsedMins,
      status,
      itemLevelMin: itemLevel.on ? numberOrUndefined(itemLevel.value) : undefined,
      qualityMin: quality.on ? numberOrUndefined(quality.value) : undefined,
      socketsMin: sockets.on ? numberOrUndefined(sockets.value) : undefined,
      corrupted,
    };
  }, [mins, status, itemLevel, quality, sockets, corrupted]);

  // Identifies the exact search the results belong to, so stale results are marked instead of trusted.
  const searchKey = useMemo(
    () => analyzed ? JSON.stringify(buildPriceCheckPayload(analyzed, selectedMods, tolerance, options).query) : '',
    [analyzed, selectedMods, tolerance, options],
  );
  const stale = Boolean(liveResult) && resultKey !== searchKey;

  useEffect(() => {
    let live = true;
    const syncLeague = () => {
      void resolveInitialLeague(host, token).then(state => {
        if (live) setLeague(state.active);
      }).catch(() => {});
    };
    const sub = subscribe('league-changed', syncLeague);
    void sub.then(syncLeague);
    return () => { live = false; void sub.then(stop => stop()); };
  }, [host, token]);

  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    void call<string>('read_item_clipboard').then(
      text => { if (active && analyzeItemForPriceCheck(text)) { setRaw(text); setFromClipboard(true); } },
      error => { if (active) setMessage(String(error)); },
    ).finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, []);

  // New item: pre-fill selections, minimums and quick filters from what was actually rolled.
  useEffect(() => {
    setLiveResult(null);
    setResultKey('');
    setMessage('');
    if (!analyzed) {
      setSelectedMods([]);
      setMins({});
      return;
    }
    setSelectedMods(analyzed.mods.filter(m => m.selected && m.statId).map(m => m.index));
    setMins(minsFor(analyzed, tolerance));
    setItemLevel({on: false, value: analyzed.itemLevel ? String(analyzed.itemLevel) : ''});
    setQuality({on: false, value: analyzed.quality ? String(analyzed.quality) : ''});
    setSockets({on: false, value: analyzed.sockets ? String(analyzed.sockets) : ''});
    setCorrupted(analyzed.corrupted ? 'yes' : 'any');
    if (fromClipboard) {
      setFromClipboard(false);
      setAutoSearch(true);
    }
  }, [analyzed?.raw]);

  // Like Awakened/Exiled Exchange: an item copied in game is searched right away (one request per hotkey
  // press). Runs one render after the pre-fill above, so the search uses the pre-filled mods and filters.
  useEffect(() => {
    if (!autoSearch) return;
    setAutoSearch(false);
    void runLiveTradeCheck();
  }, [autoSearch]);

  useEffect(() => {
    try { window.localStorage.setItem(STATUS_KEY, status); } catch { /* storage unavailable */ }
  }, [status]);

  function minsFor(item: AnalyzedPriceItem, pct: PriceTolerancePct): Record<number, string> {
    const next: Record<number, string> = {};
    for (const mod of item.mods) {
      const min = defaultModMin(mod, pct);
      next[mod.index] = min === null ? '' : String(min);
    }
    return next;
  }

  function applyPreset(pct: PriceTolerancePct) {
    setTolerance(pct);
    if (analyzed) setMins(minsFor(analyzed, pct));
  }

  function toggleMod(index: number) {
    setSelectedMods(prev => prev.includes(index) ? prev.filter(i => i !== index) : [...prev, index]);
  }

  async function activeLeague() {
    return league || (await resolveInitialLeague(host, token)).active;
  }

  async function runLiveTradeCheck() {
    if (!analyzed) return;
    setChecking(true);
    setMessage('');
    const key = searchKey;
    try {
      const payload = buildPriceCheckPayload(analyzed, selectedMods, tolerance, options);
      if (!payload.query.type && !payload.query.name) throw Error('у предмета нет базы для поиска');
      const res = await fetch(host + '/v1/price-check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? {Authorization: 'Bearer ' + token} : {}),
        },
        body: JSON.stringify({league: await activeLeague(), query: payload.query}),
        signal: AbortSignal.timeout(20_000),
      });
      const body = await res.json().catch(() => ({})) as LivePriceResult & {error?: string};
      if (!res.ok) throw Error(body.error || `HTTP ${res.status}`);
      setLiveResult(body);
      setResultKey(key);
    } catch (error) {
      const text = error instanceof TypeError
        ? 'сервер рынка не отвечает (выключен или ещё запускается)'
        : error instanceof Error ? error.message : String(error);
      setMessage(`Поиск не удался: ${text}. Кнопка «Открыть в Trade» всё равно откроет этот фильтр в браузере.`);
    } finally {
      setChecking(false);
    }
  }

  /** The search-id link is short and exact, but only valid for the filters it was made with. */
  async function tradeUrl(): Promise<string> {
    if (!analyzed) throw Error('Нет предмета');
    const fromSearch = liveResult && !stale && liveResult.searchId ? safeTradeHref(liveResult.tradeUrl) : null;
    return fromSearch ?? await buildPriceCheckTradeUrl(await activeLeague(), analyzed, selectedMods, tolerance, options);
  }

  async function openTradeLink() {
    setMessage('');
    try {
      // Always through the native command: a plain <a target=_blank> does nothing inside the Tauri window.
      await call('trade_link', {url: await tradeUrl(), open: true});
    } catch (error) {
      setMessage(`Не удалось открыть Trade: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      window.setTimeout(() => setCopied(current => current === label ? '' : current), 1800);
    } catch (error) {
      setMessage(`Буфер обмена недоступен: ${String(error)}`);
    }
  }

  const rarityClass = analyzed ? RARITY_CLASS[analyzed.rarity] ?? 'normal' : 'normal';
  const searchable = analyzed?.mods.filter(m => m.statId).length ?? 0;
  const chips: ReactNode[] = analyzed ? [
    analyzed.itemClass && <span key="class">{analyzed.itemClass}</span>,
    analyzed.waystoneTier && <span key="tier">Тир {analyzed.waystoneTier}</span>,
    analyzed.itemLevel && <span key="ilvl">iLvl {analyzed.itemLevel}</span>,
    analyzed.quality && <span key="q">Кач. {analyzed.quality}%</span>,
    analyzed.sockets && <span key="s">Гнёзд {analyzed.sockets}</span>,
    analyzed.corrupted && <span key="c" className="pc-corrupt">Corrupted</span>,
    analyzed.unidentified && <span key="u" className="pc-corrupt">Не опознан</span>,
  ].filter(Boolean) : [];

  return <div ref={root} className="pc" role="region" aria-label="Прайс-чек предмета"
    onKeyDown={event => {
      if (event.key === 'Enter' && analyzed && !checking && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        void runLiveTradeCheck();
      }
    }}>
    <header className="pc-bar">
      <strong>Прайс-чек</strong>
      {league && <span className="pc-league" title="Лига поиска (меняется в шапке приложения)">{league}</span>}
      <button type="button" className="pc-close" onClick={onClose} aria-label="Закрыть прайс-чек">×</button>
    </header>

    {pending ? <p className="pc-pad" role="status">Читаю скопированный предмет…</p> : analyzed ? <>
      <div className={`pc-item pc-r-${rarityClass}`}>
        <CurrencyIcon id={analyzed.name} fallbackId={analyzed.base} size={36} />
        <div className="pc-item-text">
          <h2>{analyzed.name}</h2>
          {analyzed.base && analyzed.base !== analyzed.name && <p>{analyzed.base}</p>}
          {chips.length > 0 && <div className="pc-tags">{chips}</div>}
        </div>
      </div>

      <div className="pc-scroll">
        {(analyzed.isWaystone || analyzed.isTablet) && (analyzed.dangerCount > 0 || analyzed.valuableCount > 0) && (
          <div className="qp-mod-summary" role="status">
            {analyzed.dangerCount > 0 && <span className="qp-badge-danger">⚠ Опасных модов: {analyzed.dangerCount}</span>}
            {analyzed.valuableCount > 0 && <span className="qp-badge-valuable">★ Ценных модов: {analyzed.valuableCount}</span>}
          </div>
        )}

        {analyzed.mods.length > 0 && (
          <section className="pc-section" aria-label="Свойства для поиска">
            <div className="pc-section-head">
              <span>Свойства · в поиске {selectedMods.length}</span>
              <span className="pc-seg" role="group" aria-label="Минимумы от выпавших значений">
                {([0, 10, 20] as const).map(pct => (
                  <button key={pct} type="button" className={tolerance === pct ? 'on' : ''} aria-pressed={tolerance === pct}
                    title="Пересчитать минимумы от выпавших значений" onClick={() => applyPreset(pct)}>
                    {pct === 0 ? 'Точно' : `−${pct}%`}
                  </button>
                ))}
              </span>
            </div>
            <ul className="pc-mods">
              {analyzed.mods.map(mod => {
                const checked = selectedMods.includes(mod.index);
                return (
                  <li key={mod.index} className={`pc-mod pc-hl-${mod.highlight}${checked ? ' on' : ''}${mod.statId ? '' : ' off'}`}
                    title={mod.statId ? mod.highlightReason : 'Этого свойства нет в базе статов Trade — в поиск не попадёт'}>
                    <label>
                      <input type="checkbox" checked={checked} disabled={!mod.statId} onChange={() => toggleMod(mod.index)} />
                      <span className="pc-mod-text"><ModText text={mod.raw} /></span>
                    </label>
                    {mod.highlight === 'danger' && <em className="qp-tag-danger">Опасно</em>}
                    {mod.highlight === 'valuable' && <em className="qp-tag-valuable">Ценно</em>}
                    {mod.statId && mod.value !== null && (
                      <input className="pc-min" inputMode="decimal" aria-label={`Минимум: ${mod.raw}`} placeholder="мин"
                        value={mins[mod.index] ?? ''} disabled={!checked}
                        onChange={event => setMins(current => ({...current, [mod.index]: event.target.value.replace(/[^\d.,-]/g, '')}))} />
                    )}
                  </li>
                );
              })}
            </ul>
            {searchable === 0 && <p className="pc-note">Ни одно свойство не нашлось в базе статов Trade — поиск пойдёт только по базе предмета.</p>}
          </section>
        )}

        <section className="pc-filters" aria-label="Фильтры поиска">
          <span className="pc-seg" role="group" aria-label="Тип объявлений">
            <button type="button" className={status === 'securable' ? 'on' : ''} aria-pressed={status === 'securable'}
              title="Только объявления с мгновенной покупкой" onClick={() => setStatus('securable')}>Мгновенно</button>
            <button type="button" className={status === 'online' ? 'on' : ''} aria-pressed={status === 'online'}
              title="Продавец в сети, покупка через whisper" onClick={() => setStatus('online')}>Онлайн</button>
          </span>
          {analyzed.itemLevel && <FilterChip label="iLvl" toggle={itemLevel} onChange={setItemLevel} />}
          {analyzed.quality && <FilterChip label="Кач." toggle={quality} onChange={setQuality} />}
          {analyzed.sockets && <FilterChip label="Гнёзд" toggle={sockets} onChange={setSockets} />}
          <label className={'pc-chip' + (corrupted !== 'any' ? ' on' : '')}>
            <span>Порча</span>
            <select value={corrupted} onChange={event => setCorrupted(event.target.value as Corrupted)} aria-label="Порча">
              <option value="any">любая</option>
              <option value="yes">да</option>
              <option value="no">нет</option>
            </select>
          </label>
        </section>

        {(liveResult || checking) && (
          <section className={'pc-results' + (stale ? ' stale' : '')} aria-label="Цены на Trade 2" aria-busy={checking}>
            {checking && !liveResult ? <p className="pc-note" role="status">Ищу на Trade 2…</p> : liveResult && (liveResult.summary ? <>
              <div className="pc-kpi">
                <div><small>Минимум</small><Price amount={liveResult.summary.min} currency={liveResult.summary.currency} size={18} /></div>
                <div><small>Медиана</small><Price amount={liveResult.summary.median} currency={liveResult.summary.currency} size={18} /></div>
                <div><small>Найдено</small><strong className="pc-count">{liveResult.total}</strong></div>
              </div>
              {stale && <p className="pc-note">Фильтры изменились — нажми «Найти», чтобы обновить цены.</p>}
              {liveResult.summary.priceFixerWarning && (
                <p className="qp-fixer-warn" role="alert">
                  ⚠ Самые дешёвые лоты на {Math.round((1 - liveResult.summary.outlierRatio) * 100)}% ниже медианы — возможна приманка (price fixing).
                </p>
              )}
              <ul className="pc-list">
                {liveResult.listings.map(row => (
                  <li key={row.id}>
                    <Price amount={row.priceAmount} currency={row.priceCurrency} />
                    <span className="pc-seller">{row.account ?? 'продавец скрыт'}</span>
                    <span className="pc-age">{formatAge(row.indexed)}</span>
                    {row.whisper && status === 'online'
                      ? <button type="button" className="pc-mini" onClick={() => void copyText(row.whisper!, row.id)}
                          title="Скопировать сообщение продавцу">{copied === row.id ? '✓' : 'Whisper'}</button>
                      : <span />}
                  </li>
                ))}
              </ul>
              {liveResult.cached && <p className="pc-note">Из кеша (до 3 мин) — так мы не упираемся в лимиты Trade.</p>}
            </> : (
              <p className="pc-note" role="status">
                Ничего не нашлось{liveResult.total ? ` (лотов без цены: ${liveResult.total})` : ''}. Снизь минимумы (−10% / −20%) или сними 1–2 галочки.
              </p>
            ))}
          </section>
        )}

        {analyzed.mode === 'fast-cache' && analyzed.rarity === 'Уникальный' && (
          <Appraisal key={analyzed.raw} raw={analyzed.raw} host={host} token={token} compact />
        )}

        <details className="pc-raw">
          <summary>Исходный текст предмета</summary>
          <pre>{analyzed.raw}</pre>
        </details>
      </div>

      <footer className="pc-actions">
        <button type="button" className="primary" disabled={checking} onClick={() => void runLiveTradeCheck()}>
          {checking ? 'Ищу…' : liveResult && !stale ? 'Обновить' : 'Найти'}
        </button>
        <button type="button" onClick={() => void openTradeLink()} title="Открыть этот поиск на pathofexile.com в браузере">Открыть в Trade ↗</button>
        <button type="button" className="pc-ghost" onClick={() => void tradeUrl().then(url => copyText(url, 'link'), error => setMessage(String(error)))}
          title="Скопировать ссылку на поиск">{copied === 'link' ? '✓' : '🔗'}</button>
        <span className="pc-spacer" />
        <button type="button" className="pc-ghost" onClick={() => onItems(analyzed.raw)}>Детали</button>
        <button type="button" className="pc-ghost" onClick={() => setRaw('')}>Другой</button>
      </footer>
    </> : <div className="pc-pad">
      <p>В PoE 2 наведи на предмет, нажми <kbd>Ctrl</kbd>+<kbd>C</kbd>, затем {shortcut ? <kbd>{shortcut}</kbd> : 'клавишу прайс-чека'}. Или вставь текст предмета сюда:</p>
      <div className="qp-samples" role="group" aria-label="Примеры предметов">
        {SAMPLE_ITEMS.map(sample => (
          <button key={sample.label} type="button" onClick={() => setRaw(sample.raw)}>{sample.label}</button>
        ))}
      </div>
      <label>Текст предмета<textarea rows={5} value={raw} maxLength={32768} onChange={event => setRaw(event.target.value)} /></label>
      {raw.trim() && <p className="pc-note" role="status">Нужен текст предмета из игры — со строкой «Rarity:» или «Редкость:».</p>}
    </div>}
    {message && <p className="pc-msg" role="status">{message}</p>}
  </div>;
}
