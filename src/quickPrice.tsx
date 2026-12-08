import {CurrencyIcon} from './currencyArt';
import {ItemIcon} from './ui/components';
import {useEffect, useMemo, useRef, useState} from 'react';
import {
  analyzeItemForPriceCheck,
  buildPriceCheckPayload,
  buildPriceCheckTradeUrl,
  defaultModMax,
  defaultModMin,
  estimatePrice,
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
const LISTINGS_SHOWN = 6;

const STATUS_OPTIONS: {value: TradeStatus; label: string; title: string}[] = [
  {value: 'securable', label: 'Instant buyout', title: 'Only instant-buyout listings (no whisper needed)'},
  {value: 'available', label: 'Buyout + online', title: 'Instant buyout and online sellers'},
  {value: 'online', label: 'Online', title: 'Seller is online, buy by whisper'},
  {value: 'any', label: 'Any', title: 'All listings, including offline sellers'},
];

const CURRENCY_OPTIONS: {value: TradeCurrency; label: string; title: string}[] = [
  {value: 'any', label: 'Any currency', title: 'Any currency (sorted by Exalted value)'},
  {value: 'exalted', label: 'Exalted', title: 'Only prices in Exalted Orbs'},
  {value: 'chaos', label: 'Chaos', title: 'Only prices in Chaos Orbs'},
  {value: 'divine', label: 'Divine', title: 'Only prices in Divine Orbs'},
];

const TYPE_TAG: Partial<Record<PriceModType, string>> = {
  implicit: 'impl', enchant: 'ench', rune: 'rune', fractured: 'frac', desecrated: 'desc', crafted: 'craft', pseudo: 'total',
};

const SAMPLE_ITEMS: {label: string; raw: string}[] = [
  {
    label: 'Rare body armour',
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
    label: 'Rare ring',
    raw: [
      'Item Class: Rings', 'Rarity: Rare', 'Storm Coil', 'Gold Ring', '--------', 'Item Level: 82', '--------',
      '22% increased Rarity of Items found (implicit)', '--------',
      '+86 to maximum Life', '+42% to Fire Resistance', '+38% to Lightning Resistance', '+15 to Strength', '+12 to Dexterity',
      'Adds 4 to 9 Physical Damage to Attacks',
    ].join('\n'),
  },
  {
    label: 'Rare boots',
    raw: [
      'Item Class: Boots', 'Rarity: Rare', 'Gale Stride', 'Lattice Sandals', '--------', 'Item Level: 80', '--------',
      '30% increased Movement Speed', '+71 to maximum Life', '+35% to Cold Resistance', '+28% to Lightning Resistance', '+14 to Strength',
    ].join('\n'),
  },
];

/** parseItemPreview returns canonical rarity names in Russian; these map them to CSS and labels. */
const RARITY_CLASS: Record<string, string> = {
  'Обычный': 'normal', 'Магический': 'magic', 'Редкий': 'rare', 'Уникальный': 'unique', 'Валюта': 'currency', 'Камень': 'gem',
};
const UNIQUE = 'Уникальный';

const CURRENCY_LABEL: Record<string, string> = {
  exalted: 'ex', divine: 'div', chaos: 'c', alch: 'alch', aug: 'aug', transmute: 'trans', regal: 'regal', vaal: 'vaal', annul: 'annul',
};

const CONFIDENCE: Record<'high' | 'medium' | 'low', {label: string; title: string}> = {
  high: {label: 'solid', title: 'Many listings close together — a reliable price'},
  medium: {label: 'rough', title: 'Few listings or a wide spread — treat as a ballpark'},
  low: {label: 'guess', title: 'Very few listings — loosen the filters for a better read'},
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
  if (diffMin < 1) return 'now';
  if (diffMin < 60) return `${diffMin}m`;
  const hours = Math.floor(diffMin / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

function formatAmount(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(value < 10 ? 2 : 1).replace(/\.?0+$/, '');
}

/** Numbers inside a mod line are what the player compares, so they get their own colour. */
function ModText({text}: {text: string}) {
  const parts = text.split(/([+-]?\d+(?:\.\d+)?%?)/);
  return <>{parts.map((part, i) => i % 2 ? <b key={i} className="pc-num">{part}</b> : part)}</>;
}

function Price({amount, currency, size = 15}: {amount: number; currency: string; size?: number}) {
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

function FilterChip({label, toggle, onChange, title}: {label: string; toggle: Toggle; onChange: (next: Toggle) => void; title?: string}) {
  return <label className={'pc-chip' + (toggle.on ? ' on' : '')} title={title}>
    <input type="checkbox" checked={toggle.on} onChange={event => onChange({...toggle, on: event.target.checked})} />
    <span>{label} ≥</span>
    <input className="pc-chip-num" inputMode="numeric" value={toggle.value} aria-label={`${label}, minimum`}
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

/** One searchable property on a single line: the row toggles it, bounds sit inline once it is searched. */
function ModRow({mod, checked, min, max, onToggle, onMin, onMax}: ModRowProps) {
  const searchable = Boolean(mod.statId);
  const numeric = searchable && mod.value !== null;
  const tag = TYPE_TAG[mod.modType];
  const key = searchable && mod.priority >= 8 && mod.highlight === 'neutral';
  const clean = (value: string) => value.replace(/[^\d.,-]/g, '');
  const showMax = mod.better < 0 || max !== '';
  return <li className={`pc-mod pc-hl-${mod.highlight}${checked ? ' on' : ''}${searchable ? '' : ' off'}`}>
    <div className="pc-mod-main" role="checkbox" aria-checked={checked} aria-disabled={!searchable} tabIndex={searchable ? 0 : -1}
      title={searchable ? (mod.highlightReason ?? (key ? 'Price-driving stat for this slot' : 'Click to add to or remove from the search')) : 'Not in the Trade stat list — not searched'}
      onClick={() => { if (searchable) onToggle(); }}
      onKeyDown={event => {
        if (searchable && (event.key === ' ' || event.key === 'Enter')) { event.preventDefault(); event.stopPropagation(); onToggle(); }
      }}>
      <span className={'pc-box' + (checked ? ' on' : '')} aria-hidden="true">{checked ? '✓' : ''}</span>
      {tag && <em className={`pc-type pc-type-${mod.modType}`}>{tag}</em>}
      <span className="pc-mod-text"><ModText text={mod.raw} /></span>
      {key && <em className="pc-key" aria-label="key stat">★</em>}
      {mod.highlight === 'danger' && <em className="qp-tag-danger">Danger</em>}
      {mod.highlight === 'valuable' && <em className="qp-tag-valuable">Valuable</em>}
    </div>
    {checked && numeric && (
      <span className="pc-bounds" onClick={event => event.stopPropagation()}>
        <input className="pc-min" inputMode="decimal" placeholder="min" value={min} aria-label={`Minimum: ${mod.raw}`}
          onChange={event => onMin(clean(event.target.value))} />
        {showMax && <input className="pc-min" inputMode="decimal" placeholder="max" value={max} aria-label={`Maximum: ${mod.raw}`}
          onChange={event => onMax(clean(event.target.value))} />}
      </span>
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
  // Set when an item arrives whole (hotkey, paste, sample) so it is searched at once; typing doesn't search.
  const searchOnLoad = useRef(false);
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
  const [allListings, setAllListings] = useState(false);
  const [showRaw, setShowRaw] = useState(false);

  const analyzed = useMemo(() => analyzeItemForPriceCheck(raw), [raw]);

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
  const estimate = useMemo(
    () => liveResult ? estimatePrice(liveResult.listings, liveResult.total) : null,
    [liveResult],
  );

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
      text => { if (active && analyzeItemForPriceCheck(text)) loadItem(text); },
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
    setAllListings(false);
    if (!analyzed) {
      setSelectedMods([]);
      setMins({});
      setMaxs({});
      return;
    }
    setSelectedMods([...analyzed.pseudoMods, ...analyzed.mods].filter(m => m.selected && m.statId).map(m => m.index));
    applyBounds(analyzed, tolerance);
    setSearchBy(analyzed.localizedBase && analyzed.tradeCategory ? 'category' : analyzed.rarity === UNIQUE ? 'name' : 'base');
    setItemLevel({on: false, value: analyzed.itemLevel ? String(analyzed.itemLevel) : ''});
    setQuality({on: false, value: analyzed.quality ? String(analyzed.quality) : ''});
    setSockets({on: false, value: analyzed.sockets ? String(analyzed.sockets) : ''});
    setMapTier({on: Boolean(analyzed.waystoneTier), value: analyzed.waystoneTier ? String(analyzed.waystoneTier) : ''});
    setCorrupted(analyzed.corrupted ? 'yes' : 'any');
    if (searchOnLoad.current) {
      searchOnLoad.current = false;
      setAutoSearch(true);
    }
  }, [analyzed?.raw]);

  function loadItem(text: string) {
    searchOnLoad.current = true;
    setRaw(text);
  }

  // Like Awakened PoE Trade: the item is searched right away with its key stats (one request per item).
  // Runs one render after the pre-fill above, so the search uses the pre-filled mods and filters.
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
      if (!payloadIsSearchable(current)) throw Error('this item has no base to search by');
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
      setAllListings(false);
    } catch (error) {
      const text = error instanceof TypeError
        ? 'the market server is not responding (off or still starting)'
        : error instanceof Error ? error.message : String(error);
      setMessage(`Search failed: ${text}. “Trade ↗” still opens this search in the browser.`);
    } finally {
      setChecking(false);
    }
  }

  /** The search-id link is short and exact, but only valid for the filters it was made with. */
  async function tradeUrl(): Promise<string> {
    if (!analyzed) throw Error('No item');
    const fromSearch = liveResult && !stale && liveResult.searchId ? safeTradeHref(liveResult.tradeUrl) : null;
    return fromSearch ?? await buildPriceCheckTradeUrl(await activeLeague(), analyzed, selectedMods, tolerance, options);
  }

  async function openTradeLink() {
    setMessage('');
    try {
      // Always through the native command: a plain <a target=_blank> does nothing inside the Tauri window.
      await call('trade_link', {url: await tradeUrl(), open: true});
    } catch (error) {
      setMessage(`Couldn't open Trade: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      window.setTimeout(() => setCopied(current => current === label ? '' : current), 1800);
    } catch (error) {
      setMessage(`Clipboard unavailable: ${String(error)}`);
    }
  }

  const hotkey = shortcut || 'the price-check key';
  const rarityClass = analyzed ? RARITY_CLASS[analyzed.rarity] ?? 'normal' : 'normal';
  const allMods = analyzed ? [...analyzed.pseudoMods, ...analyzed.mods] : [];
  const matched = allMods.filter(m => m.statId);
  const isUnique = analyzed?.rarity === UNIQUE;
  const searchByOptions: {value: SearchBy; label: string; title: string}[] = analyzed ? [
    ...(isUnique ? [{value: 'name' as const, label: 'This unique', title: 'Search the unique by name'}] : []),
    {value: 'base', label: isUnique ? 'Base only' : 'This base', title: `Base: ${analyzed.base || analyzed.name}`},
    ...(analyzed.tradeCategory ? [{value: 'category' as const, label: 'Any base', title: `Any ${analyzed.itemClass || 'item of this class'}`}] : []),
  ] : [];
  const meta = analyzed ? [
    analyzed.waystoneTier && `T${analyzed.waystoneTier}`,
    analyzed.itemLevel && `iLvl ${analyzed.itemLevel}`,
    analyzed.quality && `Q ${analyzed.quality}%`,
    analyzed.sockets && `${analyzed.sockets} socket${analyzed.sockets > 1 ? 's' : ''}`,
  ].filter(Boolean).join(' · ') : '';
  const listings = liveResult?.listings ?? [];
  const shownListings = allListings ? listings : listings.slice(0, LISTINGS_SHOWN);

  const renderRow = (mod: ParsedPriceMod) => (
    <ModRow key={mod.index} mod={mod} checked={selectedMods.includes(mod.index)}
      min={mins[mod.index] ?? ''} max={maxs[mod.index] ?? ''}
      onToggle={() => toggleMod(mod.index)}
      onMin={value => setMins(current => ({...current, [mod.index]: value}))}
      onMax={value => setMaxs(current => ({...current, [mod.index]: value}))} />
  );

  return <div ref={root} className="pc" role="region" aria-label="Item price check"
    onKeyDown={event => {
      if (event.key === 'Enter' && analyzed && !checking && event.target instanceof HTMLInputElement) {
        event.preventDefault();
        void runLiveTradeCheck();
      }
    }}>
    {pending ? <header className="pc-head"><strong className="pc-title">Reading item…</strong>
      <button type="button" className="pc-close" onClick={onClose} aria-label="Close price check">×</button></header>
    : analyzed ? <>
      <header className={`pc-head pc-r-${rarityClass}`}>
        <ItemIcon id={isUnique ? analyzed.name : (analyzed.base || analyzed.name)} size={28} />
        <div className="pc-head-text">
          <h2 title={analyzed.name}>{analyzed.name}</h2>
          <p>
            {analyzed.base && analyzed.base !== analyzed.name && <span>{analyzed.base}</span>}
            {meta && <span>{meta}</span>}
            {analyzed.corrupted && <span className="pc-corrupt">Corrupted</span>}
            {analyzed.unidentified && <span className="pc-corrupt">Unidentified</span>}
          </p>
        </div>
        {league && <span className="pc-league" title="Trade league (change it in the app header)">{league}</span>}
        <button type="button" className="pc-close" onClick={onClose} aria-label="Close price check" title="Close (Esc)">×</button>
      </header>

      {/* Price first: estimate, then the cheapest sellers — what you came for. */}
      <section className={'pc-results' + (stale ? ' stale' : '')} aria-label="Trade prices" aria-busy={checking}>
        <div className="pc-est">
          <div className="pc-est-main">
            {checking && !liveResult ? <span className="pc-est-loading" role="status">Searching Trade…</span>
              : estimate ? <>
                <span className="pc-est-label">Estimate</span>
                <span className="pc-est-value">≈ <Price amount={estimate.value} currency={estimate.currency} size={20} /></span>
                <span className="pc-est-sub">
                  {estimate.low !== estimate.high && <>{formatAmount(estimate.low)}–{formatAmount(estimate.high)} · </>}
                  {liveResult!.total} listed
                  <em className={`pc-conf pc-conf-${estimate.confidence}`} title={CONFIDENCE[estimate.confidence].title}>
                    {CONFIDENCE[estimate.confidence].label}
                  </em>
                </span>
              </> : liveResult ? <span className="pc-est-none" role="status">
                No priced listings{liveResult.total ? ` (${liveResult.total} unpriced)` : ''}. Loosen to −20%, untick a stat or pick “Any base”.
              </span> : <span className="pc-est-none">Press Search to price this item.</span>}
          </div>
          <div className="pc-est-actions">
            <button type="button" className={'primary' + (stale || !liveResult ? ' pc-pulse' : '')} disabled={checking}
              onClick={() => void runLiveTradeCheck()} title="Search Trade (Enter)">
              {checking ? '…' : liveResult && !stale ? 'Refresh' : 'Search'}
            </button>
            <button type="button" onClick={() => void openTradeLink()} title="Open this search on pathofexile.com">Trade ↗</button>
            <button type="button" className="pc-ghost" title="Copy search link"
              onClick={() => void tradeUrl().then(url => copyText(url, 'link'), error => setMessage(String(error)))}>
              {copied === 'link' ? '✓' : '🔗'}
            </button>
          </div>
        </div>
        {stale && <p className="pc-stale">Filters changed — press Search (or Enter) to update.</p>}
        {liveResult?.summary?.priceFixerWarning && estimate && estimate.skipped > 0 && (
          <p className="qp-fixer-warn" role="alert">
            Ignored {estimate.skipped} bait listing{estimate.skipped > 1 ? 's' : ''} far below the rest (price fixing).
          </p>
        )}
        {shownListings.length > 0 && (
          <ul className="pc-list">
            {shownListings.map(row => (
              <li key={row.id}>
                <Price amount={row.priceAmount} currency={row.priceCurrency} />
                <span className="pc-seller" title={row.account}>{row.account ?? 'hidden seller'}</span>
                <span className="pc-age">{formatAge(row.indexed)}</span>
                {row.whisper
                  ? <button type="button" className="pc-mini" onClick={() => void copyText(row.whisper!, row.id)}
                      title="Copy whisper to seller">{copied === row.id ? '✓' : 'Whisper'}</button>
                  : <span className="pc-buyout" title="Instant buyout — buy in the seller's hideout">buyout</span>}
              </li>
            ))}
          </ul>
        )}
        {listings.length > LISTINGS_SHOWN && (
          <button type="button" className="pc-more" onClick={() => setAllListings(v => !v)}>
            {allListings ? 'Show fewer' : `Show ${listings.length - LISTINGS_SHOWN} more`}
          </button>
        )}
        {liveResult?.cached && <p className="pc-note">Cached · up to 3 min</p>}
      </section>

      <div className="pc-scroll">
        {(analyzed.isWaystone || analyzed.isTablet) && (analyzed.dangerCount > 0 || analyzed.valuableCount > 0 || analyzed.mapHeader.length > 0) && (
          <div className="qp-mod-summary" role="status">
            {analyzed.dangerCount > 0 && <span className="qp-badge-danger">⚠ {analyzed.dangerCount} dangerous</span>}
            {analyzed.valuableCount > 0 && <span className="qp-badge-valuable">★ {analyzed.valuableCount} valuable</span>}
            {analyzed.mapHeader.map(stat => (
              <span key={stat.key} className={`qp-badge-header qp-header-${stat.level}`}
                title={stat.level === 'low' ? `${stat.label} from the waystone header — a small roll` : `${stat.label} from the waystone header`}>
                {stat.label} +{stat.value}%
              </span>
            ))}
          </div>
        )}

        {allMods.length > 0 && (
          <section className="pc-section" aria-label="Stats to search">
            <div className="pc-section-head">
              <span>Stats · {selectedMods.length}/{matched.length} searched</span>
              <span className="pc-head-tools">
                <Seg label="Bounds from rolled values" value={String(tolerance) as '0' | '10' | '20'}
                  options={[{value: '0', label: 'Exact'}, {value: '10', label: '−10%'}, {value: '20', label: '−20%'}]}
                  onChange={value => applyPreset(Number(value) as PriceTolerancePct)} />
                <button type="button" className="pc-mini" title="Search all recognised stats"
                  onClick={() => setSelectedMods(matched.map(m => m.index))}>All</button>
                <button type="button" className="pc-mini" title="Clear all stats" onClick={() => setSelectedMods([])}>None</button>
              </span>
            </div>
            <ul className="pc-mods">
              {analyzed.pseudoMods.map(renderRow)}
              {analyzed.pseudoMods.length > 0 && analyzed.mods.length > 0 && <li className="pc-divider" aria-hidden="true" />}
              {analyzed.mods.map(renderRow)}
            </ul>
            {matched.length === 0 && <p className="pc-note">No tradable stats · base only</p>}
          </section>
        )}

        <section className="pc-filters" aria-label="Search filters">
          <select className="pc-select" value={status} aria-label="Listing type" title={STATUS_OPTIONS.find(o => o.value === status)?.title}
            onChange={event => setStatus(event.target.value as TradeStatus)}>
            {STATUS_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <select className="pc-select" value={currency} aria-label="Price currency" title={CURRENCY_OPTIONS.find(o => o.value === currency)?.title}
            onChange={event => setCurrency(event.target.value as TradeCurrency)}>
            {CURRENCY_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <label className={'pc-chip' + (priceMax ? ' on' : '')} title="Maximum price in the chosen currency">
            <span>max</span>
            <input className="pc-chip-num wide" inputMode="decimal" value={priceMax} placeholder="—" aria-label="Maximum price"
              onChange={event => setPriceMax(event.target.value.replace(/[^\d.,]/g, ''))} />
          </label>
          <label className={'pc-chip' + (collapse ? ' on' : '')} title="One listing per seller, so a price fixer with 20 copies doesn't fill the list">
            <input type="checkbox" checked={collapse} onChange={event => setCollapse(event.target.checked)} />
            <span>1/seller</span>
          </label>
          {searchByOptions.length > 1 && <Seg label="What to search" value={searchBy} options={searchByOptions} onChange={setSearchBy} />}
          {analyzed.itemLevel && <FilterChip label="iLvl" toggle={itemLevel} onChange={setItemLevel} />}
          {analyzed.quality && <FilterChip label="Q" toggle={quality} onChange={setQuality} />}
          {analyzed.sockets && <FilterChip label="Sockets" toggle={sockets} onChange={setSockets} />}
          {analyzed.isWaystone && <FilterChip label="Tier" toggle={mapTier} onChange={setMapTier} />}
          <label className={'pc-chip' + (corrupted !== 'any' ? ' on' : '')}>
            <span>Corrupted</span>
            <select value={corrupted} onChange={event => setCorrupted(event.target.value as Corrupted)} aria-label="Corrupted">
              <option value="any">any</option>
              <option value="yes">yes</option>
              <option value="no">no</option>
            </select>
          </label>
          {analyzed.localizedBase && searchBy !== 'category' && (
            <span className="pc-warn" title="Trade only understands English base names">Non-English base: use “Any base”</span>
          )}
        </section>

        {analyzed.mode === 'fast-cache' && isUnique && (
          <Appraisal key={analyzed.raw} raw={analyzed.raw} host={host} token={token} compact />
        )}

        {showRaw && <pre className="pc-raw">{analyzed.raw}</pre>}
      </div>

      <footer className="pc-foot">
        <span className="pc-hint"><kbd>{hotkey}</kbd> next item · <kbd>Enter</kbd> search · <kbd>Esc</kbd> close</span>
        <span className="pc-spacer" />
        <button type="button" className="pc-link" onClick={() => setShowRaw(v => !v)}>{showRaw ? 'Hide text' : 'Item text'}</button>
        <button type="button" className="pc-link" onClick={() => onItems(analyzed.raw)}>Details</button>
        <button type="button" className="pc-link" onClick={() => setRaw('')}>Paste other</button>
      </footer>
    </> : <>
      <header className="pc-head">
        <strong className="pc-title">Price check</strong>
        {league && <span className="pc-league">{league}</span>}
        <button type="button" className="pc-close" onClick={onClose} aria-label="Close price check">×</button>
      </header>
      <div className="pc-pad">
        <p>Hover an item in game, press <kbd>{hotkey}</kbd> — or paste it below</p>
        <div className="qp-samples" role="group" aria-label="Sample items">
          {SAMPLE_ITEMS.map(sample => (
            <button key={sample.label} type="button" onClick={() => loadItem(sample.raw)}>{sample.label}</button>
          ))}
        </div>
        <label>Item text<textarea rows={5} value={raw} maxLength={32768} autoFocus={!isTauri()}
          onPaste={() => { searchOnLoad.current = true; }}
          onChange={event => setRaw(event.target.value)} /></label>
        {raw.trim() && <p className="pc-note" role="status">Copy the item in game (needs a “Rarity:” line)</p>}
      </div>
    </>}
    {message && <p className="pc-msg" role="status">{message}</p>}
  </div>;
}
