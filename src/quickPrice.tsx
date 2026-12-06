import {CurrencyIcon} from './currencyArt';
import {useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {
  analyzeItemForPriceCheck,
  buildPriceCheckPayload,
  buildPriceCheckTradeUrl,
  defaultModMax,
  defaultModMin,
  payloadIsSearchable,
  type AnalyzedPriceItem,
  type ParsedPriceMod,
  type PriceCheckOptions,
  type PriceModType,
  type PriceTolerancePct,
  type TradeCurrency,
  type TradeStatus,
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
type SearchBy = 'base' | 'category' | 'name';

const STATUS_KEY = 'exile-desk:price-status';
const CURRENCY_KEY = 'exile-desk:price-currency';
const COLLAPSE_KEY = 'exile-desk:price-collapse';

const STATUS_OPTIONS: {value: TradeStatus; label: string; title: string}[] = [
  {value: 'securable', label: 'Мгновенный выкуп', title: 'Только лоты с мгновенной покупкой (без шёпота)'},
  {value: 'available', label: 'Выкуп или онлайн', title: 'Мгновенный выкуп и продавцы в сети'},
  {value: 'online', label: 'Онлайн', title: 'Продавец в сети, покупка через шёпот'},
  {value: 'any', label: 'Все, и офлайн', title: 'Все лоты, включая продавцов не в сети'},
];

const CURRENCY_OPTIONS: {value: TradeCurrency; label: string; title: string}[] = [
  {value: 'any', label: 'Любая', title: 'Любая валюта (сортировка в пересчёте на Exalted)'},
  {value: 'exalted', label: 'Ex', title: 'Только цены в Exalted Orb'},
  {value: 'chaos', label: 'Chaos', title: 'Только цены в Chaos Orb'},
  {value: 'divine', label: 'Div', title: 'Только цены в Divine Orb'},
];

const TYPE_TAG: Partial<Record<PriceModType, string>> = {
  implicit: 'имплисит', enchant: 'энчант', rune: 'руна', fractured: 'расколот', desecrated: 'осквернён', crafted: 'крафт', pseudo: 'итог',
};

const SAMPLE_ITEMS: {label: string; raw: string}[] = [
  {
    label: 'Редкая броня',
    raw: [
      'Item Class: Body Armours', 'Rarity: Rare', 'Doom Shell', 'Vile Robe', '--------',
      'Quality: +20% (augmented)', 'Energy Shield: 312 (augmented)', '--------',
      'Requirements:', 'Level: 65', 'Int: 121', '--------', 'Sockets: S S', '--------', 'Item Level: 81', '--------',
      '+30% to Cold Resistance (rune)', '--------',
      '+86 to maximum Life', '+42% to Fire Resistance', '+38% to Lightning Resistance', '+31% to Cold Resistance',
      '68% increased Energy Shield', '12% reduced Attribute Requirements',
    ].join('\n'),
  },
  {
    label: 'Waystone T15',
    raw: [
      'Item Class: Waystones', 'Rarity: Rare', 'Blighted Route', 'Waystone (Tier 15)', '--------',
      'Waystone Tier: 15', '--------', 'Item Level: 80', '--------',
      'Monsters reflect 18% of Elemental Damage', 'Map has 2 additional random Modifiers',
      '92% increased Rarity of Items found in Map', '26% increased Pack Size', 'Map has 45% increased number of Rare Monsters',
      '--------', 'Corrupted',
    ].join('\n'),
  },
  {
    label: 'Редкое кольцо',
    raw: [
      'Item Class: Rings', 'Rarity: Rare', 'Storm Coil', 'Gold Ring', '--------', 'Item Level: 82', '--------',
      '22% increased Rarity of Items found (implicit)', '--------',
      '+86 to maximum Life', '+42% to Fire Resistance', '+38% to Lightning Resistance', '+15 to Strength', '+12 to Dexterity',
      'Adds 4 to 9 Physical Damage to Attacks',
    ].join('\n'),
  },
  {
    label: 'Кольцо (RU)',
    raw: [
      'Класс предмета: Кольца', 'Редкость: Редкий', 'Вихрь бури', 'Золотое кольцо', '--------', 'Уровень предмета: 82', '--------',
      '+86 к максимуму здоровья', '+42% к сопротивлению огню', '+38% к сопротивлению молнии',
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
  return value.trim() && value.trim() !== '-' && Number.isFinite(parsed) ? parsed : undefined;
}

function stored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = window.localStorage.getItem(key) as T | null;
    return value && allowed.includes(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function store(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* storage unavailable */ }
}

/** Slider span around the rolled value: 0…2× for positive rolls, 2×…0 for negative ones. */
function sliderRange(value: number): {lo: number; hi: number; step: number} {
  const step = Math.abs(value) < 5 && !Number.isInteger(value) ? 0.1 : 1;
  if (value > 0) return {lo: 0, hi: Math.max(1, Math.ceil(value * 2)), step};
  if (value < 0) return {lo: Math.floor(value * 2), hi: 0, step};
  return {lo: -10, hi: 10, step};
}

function FilterChip({label, toggle, onChange, title}: {label: string; toggle: Toggle; onChange: (next: Toggle) => void; title?: string}) {
  return <label className={'pc-chip' + (toggle.on ? ' on' : '')} title={title}>
    <input type="checkbox" checked={toggle.on} onChange={event => onChange({...toggle, on: event.target.checked})} />
    <span>{label} ≥</span>
    <input className="pc-chip-num" inputMode="numeric" value={toggle.value} aria-label={`${label}, минимум`}
      onChange={event => onChange({on: true, value: event.target.value.replace(/[^\d]/g, '')})} />
  </label>;
}

function Seg<T extends string>({label, value, options, onChange}: {
  label: string; value: T; options: readonly {value: T; label: string; title?: string}[]; onChange: (next: T) => void;
}) {
  return <span className="pc-seg" role="group" aria-label={label}>
    {options.map(option => (
      <button key={option.value} type="button" className={value === option.value ? 'on' : ''} aria-pressed={value === option.value}
        title={option.title} onClick={() => onChange(option.value)}>{option.label}</button>
    ))}
  </span>;
}

type ModRowProps = {
  mod: ParsedPriceMod;
  checked: boolean;
  min: string;
  max: string;
  onToggle: () => void;
  onMin: (value: string) => void;
  onMax: (value: string) => void;
};

/** One searchable property: the whole row toggles it; bounds and the slider appear once it is in the search. */
function ModRow({mod, checked, min, max, onToggle, onMin, onMax}: ModRowProps) {
  const searchable = Boolean(mod.statId);
  const numeric = searchable && mod.value !== null;
  const primaryIsMax = mod.better < 0;
  const range = numeric ? sliderRange(mod.value!) : null;
  const primary = primaryIsMax ? max : min;
  const sliderValue = numberOrUndefined(primary) ?? mod.value ?? 0;
  const tag = TYPE_TAG[mod.modType];
  const clean = (value: string) => value.replace(/[^\d.,-]/g, '');
  return <li className={`pc-mod pc-hl-${mod.highlight}${checked ? ' on' : ''}${searchable ? '' : ' off'}`}>
    <div className="pc-mod-main" role="checkbox" aria-checked={checked} aria-disabled={!searchable} tabIndex={searchable ? 0 : -1}
      title={searchable ? (mod.highlightReason ?? 'Нажми, чтобы добавить или убрать из поиска') : 'Этого свойства нет в базе статов Trade — в поиск не попадёт'}
      onClick={() => { if (searchable) onToggle(); }}
      onKeyDown={event => {
        if (searchable && (event.key === ' ' || event.key === 'Enter')) { event.preventDefault(); event.stopPropagation(); onToggle(); }
      }}>
      <span className={'pc-box' + (checked ? ' on' : '')} aria-hidden="true">{checked ? '✓' : ''}</span>
      {tag && <em className={`pc-type pc-type-${mod.modType}`}>{tag}</em>}
      <span className="pc-mod-text"><ModText text={mod.raw} /></span>
      {mod.highlight === 'danger' && <em className="qp-tag-danger">Опасно</em>}
      {mod.highlight === 'valuable' && <em className="qp-tag-valuable">Ценно</em>}
    </div>
    {checked && numeric && range && (
      <div className="pc-bounds" onClick={event => event.stopPropagation()}>
        <input type="range" className="pc-slider" min={range.lo} max={range.hi} step={range.step}
          value={Math.min(range.hi, Math.max(range.lo, sliderValue))}
          aria-label={`${primaryIsMax ? 'Максимум' : 'Минимум'}: ${mod.raw}`}
          onChange={event => (primaryIsMax ? onMax : onMin)(event.target.value)} />
        <input className="pc-min" inputMode="decimal" placeholder="мин" value={min} aria-label={`Минимум: ${mod.raw}`}
          onChange={event => onMin(clean(event.target.value))} />
        <span className="pc-dash">–</span>
        <input className="pc-min" inputMode="decimal" placeholder="макс" value={max} aria-label={`Максимум: ${mod.raw}`}
          onChange={event => onMax(clean(event.target.value))} />
      </div>
    )}
  </li>;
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
  const [maxs, setMaxs] = useState<Record<number, string>>({});
  const [status, setStatus] = useState<TradeStatus>(() => stored(STATUS_KEY, ['securable', 'available', 'online', 'any'], 'securable'));
  const [currency, setCurrency] = useState<TradeCurrency>(() => stored(CURRENCY_KEY, ['any', 'exalted', 'chaos', 'divine'], 'any'));
  const [collapse, setCollapse] = useState(() => stored(COLLAPSE_KEY, ['on', 'off'], 'on') === 'on');
  const [priceMax, setPriceMax] = useState('');
  const [searchBy, setSearchBy] = useState<SearchBy>('base');
  const [itemLevel, setItemLevel] = useState<Toggle>({on: false, value: ''});
  const [quality, setQuality] = useState<Toggle>({on: false, value: ''});
  const [sockets, setSockets] = useState<Toggle>({on: false, value: ''});
  const [mapTier, setMapTier] = useState<Toggle>({on: false, value: ''});
  const [corrupted, setCorrupted] = useState<Corrupted>('any');
  const [checking, setChecking] = useState(false);
  const [liveResult, setLiveResult] = useState<LivePriceResult | null>(null);
  const [resultKey, setResultKey] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState('');

  const analyzed = useMemo(() => analyzeItemForPriceCheck(raw), [raw]);
  const allMods = useMemo(() => analyzed ? [...analyzed.pseudoMods, ...analyzed.mods] : [], [analyzed]);

  const options: PriceCheckOptions = useMemo(() => {
    const parse = (source: Record<number, string>) => {
      const out: Record<number, number | null> = {};
      for (const [index, value] of Object.entries(source)) out[Number(index)] = numberOrUndefined(value) ?? null;
      return out;
    };
    return {
      mins: parse(mins),
      maxs: parse(maxs),
      status,
      currency,
      priceMax: numberOrUndefined(priceMax),
      collapse,
      searchBy,
      itemLevelMin: itemLevel.on ? numberOrUndefined(itemLevel.value) : undefined,
      qualityMin: quality.on ? numberOrUndefined(quality.value) : undefined,
      socketsMin: sockets.on ? numberOrUndefined(sockets.value) : undefined,
      mapTierMin: mapTier.on ? numberOrUndefined(mapTier.value) ?? null : null,
      corrupted,
    };
  }, [mins, maxs, status, currency, priceMax, collapse, searchBy, itemLevel, quality, sockets, mapTier, corrupted]);

  const payload = useMemo(
    () => analyzed ? buildPriceCheckPayload(analyzed, selectedMods, tolerance, options) : null,
    [analyzed, selectedMods, tolerance, options],
  );
  // Identifies the exact search the results belong to, so stale results are marked instead of trusted.
  const searchKey = payload ? JSON.stringify(payload.query) : '';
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

  // New item: pre-fill selections, bounds and quick filters from what was actually rolled.
  useEffect(() => {
    setLiveResult(null);
    setResultKey('');
    setMessage('');
    setPriceMax('');
    if (!analyzed) {
      setSelectedMods([]);
      setMins({});
      setMaxs({});
      return;
    }
    setSelectedMods([...analyzed.pseudoMods, ...analyzed.mods].filter(m => m.selected && m.statId).map(m => m.index));
    applyBounds(analyzed, tolerance);
    setSearchBy(analyzed.localizedBase && analyzed.tradeCategory ? 'category' : analyzed.rarity === 'Уникальный' ? 'name' : 'base');
    setItemLevel({on: false, value: analyzed.itemLevel ? String(analyzed.itemLevel) : ''});
    setQuality({on: false, value: analyzed.quality ? String(analyzed.quality) : ''});
    setSockets({on: false, value: analyzed.sockets ? String(analyzed.sockets) : ''});
    setMapTier({on: Boolean(analyzed.waystoneTier), value: analyzed.waystoneTier ? String(analyzed.waystoneTier) : ''});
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

  useEffect(() => { store(STATUS_KEY, status); }, [status]);
  useEffect(() => { store(CURRENCY_KEY, currency); }, [currency]);
  useEffect(() => { store(COLLAPSE_KEY, collapse ? 'on' : 'off'); }, [collapse]);

  function applyBounds(item: AnalyzedPriceItem, pct: PriceTolerancePct) {
    const nextMin: Record<number, string> = {};
    const nextMax: Record<number, string> = {};
    for (const mod of [...item.pseudoMods, ...item.mods]) {
      const min = defaultModMin(mod, pct);
      const max = defaultModMax(mod, pct);
      nextMin[mod.index] = min === null ? '' : String(min);
      nextMax[mod.index] = max === null ? '' : String(max);
    }
    setMins(nextMin);
    setMaxs(nextMax);
  }

  function applyPreset(pct: PriceTolerancePct) {
    setTolerance(pct);
    if (analyzed) applyBounds(analyzed, pct);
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
    const current = buildPriceCheckPayload(analyzed, selectedMods, tolerance, options);
    const key = JSON.stringify(current.query);
    try {
      if (!payloadIsSearchable(current)) throw Error('у предмета нет базы для поиска');
      const res = await fetch(host + '/v1/price-check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? {Authorization: 'Bearer ' + token} : {}),
        },
        body: JSON.stringify({league: await activeLeague(), query: current.query}),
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
  const matched = allMods.filter(m => m.statId);
  const unknown = analyzed ? analyzed.mods.filter(m => !m.statId).length : 0;
  const isUnique = analyzed?.rarity === 'Уникальный';
  const searchByOptions: {value: SearchBy; label: string; title: string}[] = analyzed ? [
    ...(isUnique ? [{value: 'name' as const, label: 'Этот уник', title: 'Искать уник по имени'}] : []),
    {value: 'base', label: isUnique ? 'Только база' : 'Эта база', title: `Тип: ${analyzed.base || analyzed.name}`},
    ...(analyzed.tradeCategory ? [{value: 'category' as const, label: 'Любая база', title: `Любой предмет класса «${analyzed.itemClass}»`}] : []),
  ] : [];
  const chips: ReactNode[] = analyzed ? [
    analyzed.itemClass && <span key="class">{analyzed.itemClass}</span>,
    analyzed.waystoneTier && <span key="tier">Тир {analyzed.waystoneTier}</span>,
    analyzed.itemLevel && <span key="ilvl">iLvl {analyzed.itemLevel}</span>,
    analyzed.quality && <span key="q">Кач. {analyzed.quality}%</span>,
    analyzed.sockets && <span key="s">Гнёзд {analyzed.sockets}</span>,
    analyzed.corrupted && <span key="c" className="pc-corrupt">Corrupted</span>,
    analyzed.unidentified && <span key="u" className="pc-corrupt">Не опознан</span>,
  ].filter(Boolean) : [];

  const renderRow = (mod: ParsedPriceMod) => (
    <ModRow key={mod.index} mod={mod} checked={selectedMods.includes(mod.index)}
      min={mins[mod.index] ?? ''} max={maxs[mod.index] ?? ''}
      onToggle={() => toggleMod(mod.index)}
      onMin={value => setMins(current => ({...current, [mod.index]: value}))}
      onMax={value => setMaxs(current => ({...current, [mod.index]: value}))} />
  );

  return <div ref={root} className="pc" role="region" aria-label="Прайс-чек предмета"
    onKeyDown={event => {
      if (event.key === 'Enter' && analyzed && !checking && event.target instanceof HTMLInputElement && event.target.type !== 'range') {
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

        {allMods.length > 0 && (
          <section className="pc-section" aria-label="Свойства для поиска">
            <div className="pc-section-head">
              <span>Свойства · в поиске {selectedMods.length} из {matched.length}</span>
              <span className="pc-head-tools">
                <Seg label="Границы от выпавших значений" value={String(tolerance) as '0' | '10' | '20'}
                  options={[{value: '0', label: 'Точно'}, {value: '10', label: '−10%'}, {value: '20', label: '−20%'}]}
                  onChange={value => applyPreset(Number(value) as PriceTolerancePct)} />
                <button type="button" className="pc-mini" title="Добавить в поиск все найденные свойства"
                  onClick={() => setSelectedMods(matched.map(m => m.index))}>Все</button>
                <button type="button" className="pc-mini" title="Убрать все свойства из поиска" onClick={() => setSelectedMods([])}>Сброс</button>
              </span>
            </div>
            {analyzed.pseudoMods.length > 0 && <>
              <p className="pc-sub">Итоги по предмету — ищут сумму со всех строк</p>
              <ul className="pc-mods">{analyzed.pseudoMods.map(renderRow)}</ul>
              <p className="pc-sub">Свойства</p>
            </>}
            <ul className="pc-mods">{analyzed.mods.map(renderRow)}</ul>
            {unknown > 0 && <p className="pc-note">Серые строки не нашлись в базе Trade и в поиск не попадут.</p>}
            {matched.length === 0 && <p className="pc-note">Ни одно свойство не нашлось в базе статов Trade — поиск пойдёт только по базе предмета.</p>}
          </section>
        )}

        <section className="pc-filters" aria-label="Фильтры поиска">
          <div className="pc-frow">
            <span className="pc-flabel">Лоты</span>
            <select className="pc-select" value={status} aria-label="Тип объявлений" title={STATUS_OPTIONS.find(o => o.value === status)?.title}
              onChange={event => setStatus(event.target.value as TradeStatus)}>
              {STATUS_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <label className={'pc-chip' + (collapse ? ' on' : '')} title="Показывать один лот на продавца — прайс-фиксер с 20 копиями не займёт весь список">
              <input type="checkbox" checked={collapse} onChange={event => setCollapse(event.target.checked)} />
              <span>1 лот на продавца</span>
            </label>
          </div>
          <div className="pc-frow">
            <span className="pc-flabel">Цена</span>
            <Seg label="Валюта цены (запоминается)" value={currency} options={CURRENCY_OPTIONS} onChange={setCurrency} />
            <label className={'pc-chip' + (priceMax ? ' on' : '')} title="Максимальная цена в выбранной валюте">
              <span>до</span>
              <input className="pc-chip-num wide" inputMode="decimal" value={priceMax} placeholder="—" aria-label="Максимальная цена"
                onChange={event => setPriceMax(event.target.value.replace(/[^\d.,]/g, ''))} />
            </label>
          </div>
          {searchByOptions.length > 1 && (
            <div className="pc-frow">
              <span className="pc-flabel">Искать</span>
              <Seg label="Что искать" value={searchBy} options={searchByOptions} onChange={setSearchBy} />
              {analyzed.localizedBase && searchBy !== 'category' && (
                <span className="pc-warn" title="Trade понимает только английские названия">RU-название: лучше «Любая база»</span>
              )}
            </div>
          )}
          <div className="pc-frow">
            {analyzed.itemLevel && <FilterChip label="iLvl" toggle={itemLevel} onChange={setItemLevel} />}
            {analyzed.quality && <FilterChip label="Кач." toggle={quality} onChange={setQuality} />}
            {analyzed.sockets && <FilterChip label="Гнёзд" toggle={sockets} onChange={setSockets} />}
            {analyzed.isWaystone && <FilterChip label="Тир" toggle={mapTier} onChange={setMapTier} />}
            <label className={'pc-chip' + (corrupted !== 'any' ? ' on' : '')}>
              <span>Порча</span>
              <select value={corrupted} onChange={event => setCorrupted(event.target.value as Corrupted)} aria-label="Порча">
                <option value="any">любая</option>
                <option value="yes">да</option>
                <option value="no">нет</option>
              </select>
            </label>
          </div>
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
                    {row.whisper
                      ? <button type="button" className="pc-mini" onClick={() => void copyText(row.whisper!, row.id)}
                          title="Скопировать сообщение продавцу">{copied === row.id ? '✓' : 'Шёпот'}</button>
                      : <span className="pc-age" title="Лот с мгновенным выкупом — покупка в убежище продавца">выкуп</span>}
                  </li>
                ))}
              </ul>
              {liveResult.cached && <p className="pc-note">Из кеша (до 3 мин) — так мы не упираемся в лимиты Trade.</p>}
            </> : (
              <p className="pc-note" role="status">
                Ничего не нашлось{liveResult.total ? ` (лотов без цены: ${liveResult.total})` : ''}. Снизь границы (−10% / −20%), сними 1–2 свойства или выбери «Любая база».
              </p>
            ))}
          </section>
        )}

        {analyzed.mode === 'fast-cache' && isUnique && (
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
