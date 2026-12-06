import {investmentQuotes} from '../shared/investments';
import {Investments} from './investments';
import {MarketServerGate} from './marketServer';
import {AtlasCatalog} from './atlasCatalog';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  affordableFlipQuantity,
  convertAmount,
  chaosQuote,
  settlementQuote,
  divineQuote,
  flip,
  flipConversion,
  marketPairDirection,
  orderFlipPair,
  marketDay,
  marketHour,
  marketWatchSignal,
  sameMarketCurrency,
  rankMarketPairs,
  rankHourlyMovers,
  MOVER_MIN_UNITS,
  type FlipCurrency,
  type Market,
  type MarketLiquidity,
  type MarketTarget,
  type Pair,
  type Point,
} from '../shared/market';
import type {TradeExchange, TradePlan, TradePosition} from '../shared/tradeJournal';
import {CurrencyIcon, currencyName as name, currencyShortName} from './currencyArt';
import {DEMO_LEAGUES, getDemoMarket, getDemoSparkline} from './demoMarket';
import {GoldIcon} from './gameIcons';
import {isTauri, read, write, subscribe} from './native';
import {TradeJournal} from './tradeJournal';
import {FlipComparison, type FlipInputs, type FlipScenario} from './flipComparison';
import {MarketTargetEditor, MarketTargetList} from './marketTargets';
import {MarketQuoteImport} from './marketQuoteImport';
import './flip.css';

const fmt = (n: number, digits = 4) => n.toLocaleString('ru', {maximumFractionDigits: digits});
const pairKey = (p: Pick<Pair, 'base' | 'quote'>) => p.base + '|' + p.quote;
const favoritePair = (pair: string) => pair.split('|').sort().join('|');
const snapshotDate = (hour: number) => new Date(hour * 1000).toLocaleString('ru', {dateStyle: 'short', timeStyle: 'short'});

async function retryDelay(signal: AbortSignal) {
  if (signal.aborted) return;
  await new Promise<void>(resolve => {
    const finish = () => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = window.setTimeout(finish, 1500);
    signal.addEventListener('abort', finish, {once: true});
  });
}

function PairIcons({base, quote, size = 24}: {base: string; quote: string; size?: number}) {
  return (
    <span className="pair-icon-stack">
      <CurrencyIcon id={base} size={size} />
      <CurrencyIcon id={quote} size={Math.max(16, Math.round(size * 0.78))} className="pair-icon-sub" />
    </span>
  );
}

function PairName({base, quote, compact = false}: Pick<Pair, 'base' | 'quote'> & {compact?: boolean}) {
  return (
    <span className="currency-pair">
      <CurrencyIcon id={base} size={compact ? 22 : 24} />
      <span>{compact ? currencyShortName(base) : name(base)}</span>
      <span className="currency-separator" aria-hidden="true">/</span>
      <CurrencyIcon id={quote} size={compact ? 20 : 22} />
      <span>{compact ? currencyShortName(quote) : name(quote)}</span>
    </span>
  );
}

function MiniSparkline({values, positive}: {values: number[]; positive: boolean}) {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * 72;
      const y = 22 - ((v - lo) / span) * 18;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const stroke = positive ? '#9ee395' : '#f0a48a';
  return (
    <svg className="mini-spark" width="72" height="26" viewBox="0 0 72 26" aria-hidden="true">
      <polyline fill="none" stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" points={pts} />
    </svg>
  );
}

function TrendBadge({pct}: {pct: number | null}) {
  if (pct === null || !Number.isFinite(pct)) return <span className="trend-flat" title="Нет данных за соседний час">—</span>;
  const up = pct > 0.01;
  const down = pct < -0.01;
  return (
    <span className={`mono trend-val ${up ? 'delta-pos' : down ? 'delta-neg' : ''}`}>
      {up ? '▲ +' : down ? '▼ ' : ''}
      {fmt(pct, 1)}%
    </span>
  );
}

const marketViews = [
  {id: 'overview', name: 'Курсы', icon: 'divine'},
  {id: 'flip', name: 'Флип', icon: 'exalted'},
  {id: 'signals', name: 'Движение цен', icon: 'chaos'},
  {id: 'investments', name: 'Инвестиции', icon: 'divine'},
  {id: 'gamble', name: 'Атлас / Trade', icon: 'waystone'},
  {id: 'journal', name: 'Журнал сделок', icon: 'artificers'},
] as const;

const flipModes: readonly {id: string; label: string; currency: readonly [FlipCurrency, FlipCurrency]}[] = [
  {id: 'ee', label: 'Exalted → Exalted', currency: ['Exalted Orb', 'Exalted Orb']},
  {id: 'dd', label: 'Divine → Divine', currency: ['Divine Orb', 'Divine Orb']},
  {id: 'ed', label: 'Exalted → Divine', currency: ['Exalted Orb', 'Divine Orb']},
  {id: 'de', label: 'Divine → Exalted', currency: ['Divine Orb', 'Exalted Orb']},
  {id: 'cc', label: 'Chaos → Chaos', currency: ['Chaos Orb', 'Chaos Orb']},
  {id: 'ec', label: 'Exalted → Chaos', currency: ['Exalted Orb', 'Chaos Orb']},
  {id: 'ce', label: 'Chaos → Exalted', currency: ['Chaos Orb', 'Exalted Orb']},
  {id: 'cd', label: 'Chaos → Divine', currency: ['Chaos Orb', 'Divine Orb']},
  {id: 'dc', label: 'Divine → Chaos', currency: ['Divine Orb', 'Chaos Orb']},
];

function ratePairKeyFor(modeId: string) {
  const selected = flipModes.find(item => item.id === modeId);
  return selected && selected.currency[0] !== selected.currency[1] ? orderFlipPair(...selected.currency).join('|') : '';
}

const emptyTrade = ['', '', '10', '0', '5', '', ''];
const marketRefreshMs = 60_000;

function Chart({day, baseName, quoteName}: {day: ReturnType<typeof marketDay>; baseName: string; quoteName: string}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const points = day.groups.flat();
  if (!points.length) return <p>В последних 24 снимках лиги нет записей по этой паре.</p>;

  const lo = Math.min(...points.map(p => p.rate));
  const hi = Math.max(...points.map(p => p.rate));
  const start = day.slots[0].hour;
  const x = (h: number) => 14 + ((h - start) / (23 * marketHour)) * 512;
  const y = (v: number) => 112 - ((v - lo) / (hi - lo || 1)) * 90;
  const maxVol = Math.max(...points.map(p => p.baseVolume), 1);

  const selectedIndex = hovered !== null && day.slots[hovered] ? hovered : 23;
  const selected = day.slots[selectedIndex];
  const activePoint = selected.point;
  const coords = (point: Point) => `${x(point.hour).toFixed(1)},${y(point.rate).toFixed(1)}`;

  return (
    <div className="market-chart-box">
      <div className="chart-readout">
        <span>
          {snapshotDate(selected.hour)}
          {' · '}
          {activePoint ? <><strong className="mono">{fmt(activePoint.rate)}</strong> {quoteName} за 1 {baseName}</> : 'Нет записи о паре'}
        </span>
        <span className="mono muted">
          {activePoint ? `Объём часа: ${fmt(activePoint.baseVolume, 0)} ${currencyShortName(baseName)}` : `${points.length}/24 ч с данными`}
        </span>
      </div>

      <svg
        viewBox="0 0 540 160"
        role="slider"
        tabIndex={0}
        aria-valuemin={1}
        aria-valuemax={24}
        aria-valuenow={selectedIndex+1}
        aria-valuetext={snapshotDate(selected.hour) + (activePoint ? `, ${fmt(activePoint.rate)} ${quoteName}` : ', нет записи о паре')}
        aria-label="Почасовой курс и проторгованный объём"
        onMouseLeave={() => setHovered(null)}
        onKeyDown={event => {
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? 23 : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
            ? Math.max(0,selectedIndex-1) : event.key === 'ArrowRight' || event.key === 'ArrowUp' ? Math.min(23,selectedIndex+1) : null;
          if (next !== null) {event.preventDefault(); setHovered(next);}
        }}
      >
        {[22, 67, 112].map(v => (
          <line key={v} x1="0" x2="540" y1={v} y2={v} stroke="#28312d" strokeDasharray="3 4" />
        ))}
        {day.average !== null && <line x1="14" x2="526" y1={y(day.average)} y2={y(day.average)} stroke="#4b6352" strokeDasharray="5 4" strokeWidth="1" />}
        {day.groups.filter(group => group.length > 1).map(group => (
          <polyline
            key={group[0].hour}
            fill="none"
            stroke="#b6e7ae"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={group.map(coords).join(' ')}
          />
        ))}
        {day.slots.map(({hour,point:pt}, i) => {
          const cx = x(hour);
          const isHot = i === selectedIndex;
          if (!pt) return <g key={hour} onMouseEnter={() => setHovered(i)}>
            <rect x={cx - 10} y="10" width="20" height="145" fill="transparent"/>
            <line x1={cx-3} y1="153" x2={cx+3} y2="153" stroke={isHot ? '#eee8d8' : '#687269'} strokeWidth="2"/>
          </g>;
          const cy = y(pt.rate);
          const volH = Math.max(2, (pt.baseVolume / maxVol) * 28);
          return (
            <g key={pt.hour} onMouseEnter={() => setHovered(i)} style={{cursor: 'crosshair'}}>
              <rect x={cx - 10} y="10" width="20" height="145" fill="transparent" />
              <rect
                x={cx - 4.5}
                y={156 - volH}
                width="9"
                rx="2"
                height={volH}
                fill={isHot ? '#85be80' : '#3a5444'}
              />
              <circle
                cx={cx}
                cy={cy}
                r={isHot ? 4.5 : 2.3}
                fill={isHot ? '#e0ffd9' : '#b6e7ae'}
                stroke={isHot ? '#141817' : 'none'}
                strokeWidth="1.5"
              />
            </g>
          );
        })}
      </svg>

      <div className="chart-axis-meta">
        <span>Мин: <strong className="mono">{fmt(lo)}</strong></span>
        {day.average !== null && <span>Средняя по объёму: <strong className="mono">{fmt(day.average)}</strong></span>}
        <span>Макс: <strong className="mono">{fmt(hi)}</strong></span>
        <span>{points.length}/24 ч с данными</span>
      </div>
    </div>
  );
}

export function MarketPage({host, token}: {host: string; token: string}) {
  return <MarketServerGate>{revision => <MarketContent key={revision} host={host} token={token}/>}</MarketServerGate>;
}

function MarketContent({host, token}: {host: string; token: string}) {
  const [leagues, setLeagues] = useState<string[]>([]);
  const [league, setLeague] = useState('');
  const selectedLeague = useRef('');
  const [pair, setPair] = useState('');
  const [filter, setFilter] = useState('');
  const [visiblePairs, setVisiblePairs] = useState(60);
  const [loadingPair, setLoadingPair] = useState(false);
  const [shelfTab, setShelfTab] = useState<'all' | 'fav' | 'exalted' | 'chaos' | 'divine' | 'targets'>('all');
  const [signalsCurrency, setSignalsCurrency] = useState<FlipCurrency>('Exalted Orb');
  const [signalsPeriod, setSignalsPeriod] = useState<'hour'|'day'>('day');
  const [watchFilter, setWatchFilter] = useState<'all' | 'drops' | 'rallies'>('all');
  const [signalsFilter, setSignalsFilter] = useState('');
  const [minimumTradeHours, setMinimumTradeHours] = useState(0);
  const [liquidityReport, setLiquidityReport] = useState<{key:string; report?:MarketLiquidity; failed?:boolean}>();
  const [amount, setAmount] = useState('10');
  const [data, setData] = useState<Market>();
  const [snapshotOrigin, setSnapshotOrigin] = useState<{host: string; source: 'ggg' | 'cache' | 'demo'}>();
  const [checkedAt, setCheckedAt] = useState(0);
  const [msg, setMsg] = useState('');
  const [retry, setRetry] = useState(0);
  const [quoteRefresh, setQuoteRefresh] = useState(0);
  const lastRefresh = useRef(0);
  const [rev, setRev] = useState(false);
  const [fav, setFav] = useState<string[]>([]);
  const [targets, setTargets] = useState<MarketTarget[]>();
  const savingTarget = useRef(false);
  const [demoMode, setDemoMode] = useState(false);
  const [values, setValues] = useState(emptyTrade);
  const [activeSpread, setActiveSpread] = useState<number | null>(null);
  const [scenarioPrices, setScenarioPrices] = useState({buy: false, sell: false});
  const [scenarioOrigin, setScenarioOrigin] = useState('');
  const [budget, setBudget] = useState('');
  const [savingTrade, setSavingTrade] = useState(false);
  const purchaseTimeInput = useRef<HTMLInputElement>(null);
  const [flipMode, setFlipMode] = useState('pair');
  const [exaltedRate, setExaltedRate] = useState<string | null>(null);
  const [rateReference, setRateReference] = useState<{source: 'ggg' | 'demo'; hour: number}>();
  const [records, setRecords] = useState<string[]>([]);
  const [journalToast, setJournalToast] = useState('');
  const [journalError, setJournalError] = useState('');
  const [view, setView] = useState<(typeof marketViews)[number]['id']>('overview');
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    setExaltedRate(null);
    setRateReference(undefined);
  }, [league, host, demoMode]);

  // The cross rate means "cheaper per 1 pricier" for the mode's pair (Ex/Div, Chaos/Div, Ex/Chaos),
  // so a typed rate must not carry over to a mode with a different currency pair.
  const ratePairKey = ratePairKeyFor(flipMode);
  const lastRatePair = useRef(ratePairKey);
  useEffect(() => {
    if (!ratePairKey || lastRatePair.current === ratePairKey) return;
    lastRatePair.current = ratePairKey;
    setExaltedRate(null);
    setRateReference(undefined);
  }, [ratePairKey]);

  useEffect(() => {
    let active = true;
    void Promise.all([read<MarketTarget[]>('market-targets', []), read<string[]>('watch', []), read<string[]>('trades', [])])
      .then(([entries, favorites, history]) => {
        if (active) {setTargets(entries); setFav(favorites); setRecords(history);}
      }).catch(() => {if (active) setMsg('Не удалось открыть локальные настройки рынка.');});
    return () => {active = false;};
  }, []);

  useEffect(() => {
    if (demoMode) return;
    const refresh = () => {
      const now = Date.now();
      if (document.visibilityState !== 'visible' || now - lastRefresh.current < marketRefreshMs) return;
      lastRefresh.current = now;
      if (selectedLeague.current) setQuoteRefresh(version => version + 1);
      else setRetry(version => version + 1);
    };
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [demoMode]);

  function setActiveLeague(next: string) {
    selectedLeague.current = next;
    setLeague(next);
  }

  const request = async <T,>(path: string, signal: AbortSignal): Promise<T> => {
    const res = await fetch(host + path, {headers: token ? {Authorization: 'Bearer ' + token} : {}, signal});
    if (!res.ok) throw Error('HTTP ' + res.status);
    return res.json();
  };

  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    (async () => {
      if (demoMode) {
        setLeagues(DEMO_LEAGUES);
        setActiveLeague(DEMO_LEAGUES[0]);
        setMsg('Демо · пример курсов и расчёта');
        return;
      }
      lastRefresh.current = Date.now();
      const ls = await read<string[]>('leagues:' + host, []);
      let live = ls;
      const local = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(host);
      const attempts = isTauri() && local && !ls.length ? 6 : 1;
      const timeoutMs = isTauri() ? 5000 : 1200;
      for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
          const current = await request<string[]>('/v1/leagues', AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]));
          if (signal.aborted) return;
          if (current.length) {
            live = current;
            await write('leagues:' + host, live);
            setMsg('');
            break;
          }
          setMsg('Рынок загружает историю GGG…');
        } catch (e) {
          if (signal.aborted) return;
          const status =
            attempt < attempts
              ? 'Проверяю подключение к локальному рынку…'
              : String(e) + (ls.length ? ' · последняя локальная копия' : ' · доступна демо-сводка');
          setMsg(status);
        }
        if (attempt < attempts) await retryDelay(signal);
        if (signal.aborted) return;
      }

      const previous = await read('league', '');
      if (!signal.aborted) {
        const current = selectedLeague.current;
        if (current) {
          setLeagues(live.includes(current) ? live : [current, ...live]);
          return;
        }
        setLeagues(previous && !live.includes(previous) ? [previous,...live] : live);
        const defaultLeague = live.find(name => name !== 'Standard' && !/^(?:HC|Hardcore)(?:\s|$)|\(PL\d+\)$/i.test(name));
        const nextLeague = (previous || defaultLeague) ?? live[0] ?? '';
        setActiveLeague(nextLeague);
        if (nextLeague && nextLeague !== previous) void write('league', nextLeague).catch(() => {});
      }
    })().catch(e => !signal.aborted && setMsg(String(e)));
    return () => controller.abort();
  }, [host, token, retry, demoMode]);

  useEffect(() => {
    if (!league) return;
    const controller = new AbortController();
    const {signal} = controller;
    const key = 'market:last:' + host + ':' + league;
    setLoadingPair(true);
    (async () => {
      const pieces = pair.split('|');
      const baseQ = pieces.length === 2 ? pieces[rev ? 1 : 0] : undefined;
      const quoteQ = pieces.length === 2 ? pieces[rev ? 0 : 1] : undefined;

      if (demoMode) {
        const result = getDemoMarket(league, baseQ, quoteQ);
        if (signal.aborted) return;
        setData(result);
        setSnapshotOrigin({host, source: 'demo'});
        if (!pair && result.pairs.length) {
          setPair(current => current || pairKey(result.pairs[0]));
        }
        return;
      }

      const query = new URLSearchParams({league});
      if (baseQ && quoteQ) {
        query.set('base', baseQ);
        query.set('quote', quoteQ);
      }
      let result: Market;
      let source: 'ggg' | 'cache' = 'ggg';
      try {
        lastRefresh.current = Date.now();
        result = await request<Market>('/v1/market?' + query, AbortSignal.any([signal, AbortSignal.timeout(8000)]));
        if (signal.aborted) return;
        setCheckedAt(Date.now());
        void write(key, result).catch(() => {});
        setMsg('');
      } catch (e) {
        if (signal.aborted) return;
        const cache = await read<Market | null>(key, null);
        if (signal.aborted) return;
        setMsg(String(e) + (cache ? ' · сохранённый снимок' : ' · нет соединения'));
        if (!cache) {
          setData(undefined);
          setSnapshotOrigin(undefined);
          return;
        }
        result = cache;
        source = 'cache';
      }
      if (signal.aborted) return;
      setData(result);
      setSnapshotOrigin({host, source});
      if (!pair && result.pairs.length) {
        const saved = await read('pair:' + league, '');
        if (signal.aborted) return;
        const initial =
          result.pairs.find(p => pairKey(p) === saved) ??
          result.pairs.find(p => [p.base, p.quote].every(v => ['Divine Orb', 'Exalted Orb'].includes(name(v)))) ??
          result.pairs[0];
        setPair(current => current || pairKey(initial));
      }
    })().catch(e => !signal.aborted && setMsg(String(e))).finally(() => {
      if (!signal.aborted) setLoadingPair(false);
    });
    return () => controller.abort();
  }, [league, pair, host, token, rev, retry, quoteRefresh, demoMode]);

  const selected = pair.split('|');
  const baseId = selected[rev ? 1 : 0] ?? '';
  const quoteId = selected[rev ? 0 : 1] ?? '';
  const base = name(baseId);
  const quote = name(quoteId);

  const currentSnapshot = Boolean(data && data.league === league && snapshotOrigin?.host === host && (snapshotOrigin.source === 'demo') === demoMode);
  const snapshotHour = currentSnapshot ? data?.latest : undefined;
  const oldSnapshot = !!snapshotHour && Date.now() / 1000 - snapshotHour >= 3 * 3600;
  const snapshotLabel = demoMode ? 'Демо · вымышленные цены' : snapshotOrigin?.source === 'cache' ? 'Сохранённая копия' : oldSnapshot ? 'Архив GGG' : 'Обмены GGG';
  const liquidityQuote = signalsCurrency === 'Exalted Orb' ? 'exalted' : signalsCurrency === 'Chaos Orb' ? 'chaos' : 'divine';
  const liquidityKey = `${host}|${league}|${liquidityQuote}|${snapshotHour}`;
  const liquidity = liquidityReport?.key === liquidityKey ? liquidityReport : undefined;
  useEffect(() => {
    if (view !== 'signals' || signalsPeriod !== 'day' || !league || !snapshotHour || demoMode) return;
    const controller = new AbortController();
    const {signal} = controller;
    setLiquidityReport({key:liquidityKey});
    const params = new URLSearchParams({league,quote:liquidityQuote,end:String(snapshotHour)});
    void request<MarketLiquidity>('/v1/market/liquidity?' + params, AbortSignal.any([signal,AbortSignal.timeout(8000)]))
      .then(report => {if (!signal.aborted) setLiquidityReport({key:liquidityKey,report});})
      .catch(() => {if (!signal.aborted) setLiquidityReport({key:liquidityKey,failed:true});});
    return () => controller.abort();
  }, [view,signalsPeriod,league,host,token,demoMode,snapshotHour,liquidityKey,liquidityQuote,retry]);
  const sample = currentSnapshot ? data?.points.at(-1) : undefined;
  const hasHistory = sample?.base === baseId && sample?.quote === quoteId;
  const history = hasHistory ? data?.points ?? [] : [];
  const ticker = currentSnapshot ? data?.pairs.find(item => pairKey(item) === pair) : undefined;
  const directedTicker = ticker && rev ? {
    ...ticker, base: ticker.quote, quote: ticker.base, rate: 1 / ticker.rate,
    previousRate: ticker.previousRate ? 1 / ticker.previousRate : null,
    baseVolume: ticker.quoteVolume, quoteVolume: ticker.baseVolume,
    previousBaseVolume: ticker.previousQuoteVolume, previousQuoteVolume: ticker.previousBaseVolume,
  } : ticker;
  const p = directedTicker ?? (hasHistory ? sample : undefined);

  const mode = flipModes.find(item => item.id === flipMode);
  const buyCurrency = mode?.currency[0] ?? quote;
  const sellCurrency = mode?.currency[1] ?? quote;
  const crossCurrency = buyCurrency !== sellCurrency;
  // Cross-currency rate is quoted as units of the cheaper currency per 1 of the pricier one.
  const [ratePricier, rateCheaper] = mode ? orderFlipPair(...mode.currency) : (['Divine Orb', 'Exalted Orb'] as const);
  const referenceQuote = currentSnapshot && data ? settlementQuote(data.pairs, ratePricier, rateCheaper) : null;
  const divineReference = currentSnapshot && data ? divineQuote(data.pairs) : null;
  const chaosReference = currentSnapshot && data ? chaosQuote(data.pairs) : null;

  function updateFlipValue(index: number, next: string) {
    if (index < 2) {
      setActiveSpread(null);
      setScenarioPrices(prev => ({...prev, [index === 0 ? 'buy' : 'sell']: false}));
    }
    if (index !== 4 && index !== 5) {
      setJournalToast('');
      setJournalError('');
    }
    setValues(prev => prev.map((value, position) => position === index ? next : value));
  }

  // Auto-populate Exalted/Divine rate when user selects cross-currency mode and rate is blank
  useEffect(() => {
    if (crossCurrency && exaltedRate === null && referenceQuote) {
      setExaltedRate(String(referenceQuote.rate));
      setRateReference({source: demoMode ? 'demo' : 'ggg', hour: referenceQuote.hour});
    }
  }, [crossCurrency, exaltedRate, referenceQuote, demoMode]);

  // Spread presets estimate two hypothetical prices around the executed rate.
  function applySpreadPreset(spreadPct: number) {
    const rate = p?.rate;
    if (!rate || !Number.isFinite(rate) || rate <= 0) return;
    const factor = spreadPct / 100;
    const buyVal = Number((rate * (1 - factor)).toPrecision(8));
    const sellVal = Number((rate * (1 + factor)).toPrecision(8));
    if (!Number.isFinite(buyVal) || !Number.isFinite(sellVal) || buyVal <= 0 || sellVal <= 0) return;
    setActiveSpread(spreadPct);
    setScenarioOrigin('Сценарий от архивного курса');
    setScenarioPrices({buy: true, sell: true});
    setJournalToast('');
    setJournalError('');
    setValues(prev => [String(buyVal), String(sellVal), prev[2] || '10', prev[3] || '0', prev[4] || '5', prev[5], prev[6]]);
  }

  const exaltedPerDivine = Number(exaltedRate?.trim().replace(',', '.'));
  const salePerBuy = mode ? flipConversion(...mode.currency, exaltedPerDivine) : 1;
  const [buy, sell, qty, cost, drop, depth, gold] = values.map(Number);
  const calc =
    pair && salePerBuy !== null
      ? flip(buy, sell, qty, cost, drop, values[5] === '' ? null : depth, salePerBuy)
      : null;
  const perGold = calc && gold > 0 ? (calc.net / gold) * 10_000 : NaN;
  const profitPerGold = Number.isFinite(perGold) ? perGold : null;
  const roiPct = calc ? calc.roi * 100 : null;
  const affordable = budget.trim() ? affordableFlipQuantity(buy, cost, Number(budget)) : null;
  const overBudget = affordable !== null && qty > affordable;
  const simulated = scenarioPrices.buy || scenarioPrices.sell;
  const comparisonKey = 'flip-comparison:' + (demoMode ? 'demo:' : '') + league;
  const comparisonScenario: FlipScenario | null = calc && Number.isSafeInteger(gold) && gold >= 0 ? {
    inputs: {pair, reverse: rev, mode: flipMode, values, budget, conversion: exaltedRate,
      ...(simulated && scenarioOrigin ? {origin: scenarioOrigin} : {})},
    item: baseId, buyCurrency, sellCurrency, capital: calc.capital, profit: calc.net, roi: calc.roi,
    filled: calc.filled, cashAfterSale: calc.cashAfterSale, profitPerGold, quantity: qty, overBudget,
  } : null;

  const exchange: TradeExchange | undefined =
    crossCurrency && salePerBuy !== null
      ? {buyCurrency, salePerBuy, exaltedPerDivine, source: rateReference?.source ?? 'manual', hour: rateReference?.hour}
      : undefined;
  const draft: TradePlan | null =
    calc &&
    league &&
    !demoMode &&
    !simulated &&
    !overBudget &&
    (!budget.trim() || affordable !== null) &&
    Number.isSafeInteger(gold) &&
    gold >= 0
      ? {league, base, quote: sellCurrency, quantity: qty, buy, sell, cost, gold, goldKnown: values[6].trim() !== '', exchange}
      : null;

  const equivalent = p ? convertAmount(amount, p.rate) : null;
  const favoritePrefix = league + '|';
  const favoriteKeys = useMemo(() => new Set(fav.filter(key => key.startsWith(favoritePrefix))
    .map(key => favoritePair(key.slice(favoritePrefix.length)))), [fav, favoritePrefix]);
  const favoriteSelected = favoriteKeys.has(favoritePair(pair));
  const leagueTargets = demoMode ? [] : targets?.filter(target => target.league === league) ?? [];
  const activeTarget = leagueTargets.find(target => sameMarketCurrency(target.base, baseId) && sameMarketCurrency(target.quote, quoteId));
  const activeMarket = currentSnapshot ? data : undefined;
  const targetMarket = snapshotOrigin?.source === 'ggg' ? activeMarket : undefined;

  function save<T>(key: string, v: T) {
    void write(key, v).catch(e => setMsg(String(e)));
  }

  const previousRate = directedTicker?.previousRate;
  const pairChangePct = directedTicker && previousRate && previousRate > 0 ? 100 * (directedTicker.rate / previousRate - 1) : null;
  const day = marketDay(history, snapshotHour ?? 0);
  const covered = day.groups.reduce((total, group) => total + group.length, 0);

  const shown = useMemo(() => {
    const queryWords = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (currentSnapshot ? data?.pairs ?? [] : [])
      .filter(item => {
        if (shelfTab === 'fav' && !favoriteKeys.has(favoritePair(pairKey(item)))) return false;
        if (shelfTab === 'exalted' && ![item.base, item.quote].some(id => name(id) === 'Exalted Orb')) return false;
        if (shelfTab === 'chaos' && ![item.base, item.quote].some(id => name(id) === 'Chaos Orb')) return false;
        if (shelfTab === 'divine' && ![item.base, item.quote].some(id => name(id) === 'Divine Orb')) return false;
        const label = `${name(item.base)} ${name(item.quote)}`.toLowerCase();
        return queryWords.every(word => label.includes(word));
      })
      .sort((a, b) => {
        const priority = (entry: Pair) =>
          Number(pairKey(entry) === pair) * 2 + Number(favoriteKeys.has(favoritePair(pairKey(entry))));
        return priority(b) - priority(a);
      });
  }, [currentSnapshot, data?.pairs, shelfTab, favoriteKeys, filter, pair]);
  const missingFavorites = shelfTab === 'fav' ? [...favoriteKeys].flatMap(key => {
    const [base, quote] = key.split('|');
    if (!base || !quote || activeMarket?.pairs.some(item => favoritePair(pairKey(item)) === key)) return [];
    const label = `${name(base)} ${name(quote)}`.toLowerCase();
    return filter.trim().toLowerCase().split(/\s+/).every(word => label.includes(word)) ? [{base, quote}] : [];
  }) : [];

  const movers = useMemo(
    () =>
      currentSnapshot && data ? rankHourlyMovers(data.pairs, divineQuote(data.pairs)?.rate ?? null, 12, chaosQuote(data.pairs)?.rate ?? null) : [],
    [currentSnapshot, data],
  );

  const dailySignals = !demoMode && signalsPeriod === 'day';
  const dailyReport = dailySignals ? liquidity?.report : undefined;
  const signalsAvailable = !!dailyReport && dailyReport.snapshotHours >= 20 && dailyReport.rows.some(row => row.priorHours);
  const effectiveWatch = signalsAvailable ? watchFilter : 'all';
  const candidates = useMemo(() => {
    if (!currentSnapshot || !data) return [];
    const words = signalsFilter.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = data.pairs.filter(item => {
      const label = `${name(item.base)} ${name(item.quote)}`.toLowerCase();
      return words.every(word => label.includes(word));
    });
    return rankMarketPairs(matches, signalsCurrency, Number.POSITIVE_INFINITY,
      dailyReport ? {rows:dailyReport.rows,minHours:minimumTradeHours} : undefined)
      .map(candidate => ({...candidate, signal: marketWatchSignal(candidate, dailyReport?.snapshotHours ?? 0)}))
      .filter(({signal}) => effectiveWatch === 'all' || (signal && (effectiveWatch === 'drops' ? signal.changePct < 0 : signal.changePct > 0)))
      .slice(0, 8);
  }, [currentSnapshot,data,signalsCurrency,dailyReport,effectiveWatch,minimumTradeHours,signalsFilter]);

  function resetFlip() {
    setActiveSpread(null);
    setScenarioPrices({buy: false, sell: false});
    setScenarioOrigin('');
    setBudget('');
    if (purchaseTimeInput.current) purchaseTimeInput.current.value = '';
    setValues(emptyTrade);
    setJournalError('');
    setJournalToast('');
  }

  function resetSelectedPair() {
    setPair('');
    setRev(false);
    setFlipMode('pair');
    resetFlip();
  }

  useEffect(() => {
    if (demoMode) return;
    let live = true;
    const stop = subscribe("league-changed", async () => {
      const next = await read("league", "");
      if (live && next && next !== selectedLeague.current) {
        setActiveLeague(next);setLeagues(rows => rows.includes(next) ? rows : [next,...rows]);resetSelectedPair();
      }
    });
    return () => {live=false;void stop.then(fn=>fn());};
  },[demoMode]);

  function chooseLeague(next: string) {
    if (next === league) return;
    setActiveLeague(next);
    resetSelectedPair();
    if (!demoMode) save('league', next);
  }

  function selectPair(nextPair: Pick<Pair, 'base' | 'quote'>) {
    setPair(pairKey(nextPair));
    setRev(false);
    setFlipMode('pair');
    resetFlip();
    save('pair:' + league, pairKey(nextPair));
  }

  function openTarget(target: MarketTarget) {
    const direction = marketPairDirection(activeMarket?.pairs ?? [], target.base, target.quote);
    selectPair(direction);
    setRev(direction.reverse);
  }

  function openFlipScenario(item: string, currency: string, buy: number | undefined, sell: number | undefined,
    origin: string, quantity?: number, budgetLimit?: number) {
    const direction = marketPairDirection(activeMarket?.pairs ?? [], item, currency);
    selectPair(direction);
    setRev(direction.reverse);
    setValues([buy?.toString() ?? '', sell?.toString() ?? '', quantity?.toString() ?? emptyTrade[2], ...emptyTrade.slice(3)]);
    setBudget(budgetLimit?.toString() ?? '');
    setScenarioPrices({buy: buy !== undefined, sell: sell !== undefined});
    setScenarioOrigin(origin);
    setView('flip');
  }

  async function saveTarget(buy?: number, sell?: number) {
    if (!targets || !league || demoMode || !baseId || !quoteId) return;
    if (savingTarget.current) throw Error('Предыдущее сохранение ещё выполняется.');
    const next = targets.filter(target => target !== activeTarget);
    if (buy !== undefined || sell !== undefined) next.push({league, base: baseId, quote: quoteId, buy, sell});
    savingTarget.current = true;
    try {await write('market-targets', next); setTargets(next);}
    finally {savingTarget.current = false;}
  }

  function reversePair() {
    setRev(r => !r);
    resetFlip();
  }

  function openPair(nextPair: Pair, targetView: 'overview' | 'flip' = 'overview') {
    selectPair(nextPair);
    setView(targetView);
  }

  function loadFlip(input: FlipInputs) {
    resetFlip();
    setPair(input.pair);
    setRev(input.reverse);
    lastRatePair.current = ratePairKeyFor(input.mode) || lastRatePair.current;
    setFlipMode(input.mode);
    setValues(input.values);
    setBudget(input.budget);
    setExaltedRate(input.conversion);
    setRateReference(undefined);
    setScenarioPrices({buy: true, sell: true});
    setScenarioOrigin(input.origin ?? 'Сохранённый сценарий');
  }

  async function recordDealToJournal() {
    if (!draft || savingTrade) return;
    const now = Date.now();
    const purchaseTime = purchaseTimeInput.current?.value;
    const at = purchaseTime ? new Date(purchaseTime).getTime() : now;
    if (!Number.isFinite(at) || at <= 0 || at > now) {
      setJournalError('Укажи время покупки в прошлом или оставь поле пустым.');
      return;
    }
    setSavingTrade(true);
    setJournalError('');
    setJournalToast('');
    try {
      const existing = await read<TradePosition[]>('trade-positions', []);
      const position = {...draft, id: crypto.randomUUID(), at, sales: []};
      await write('trade-positions', [position, ...existing]);
      setJournalToast('Покупка записана в журнал позиций');
    } catch (error) {
      setJournalError('Запись покупки не сохранилась. ' + String(error));
    } finally {
      setSavingTrade(false);
    }
  }

  const pairDragType = 'application/x-exiledesk-pair';

  return (
    <div className="market-shell">
      {/* Top Toolbar */}
      <div className="market-top-row">
        <nav className="market-views" aria-label="Режимы рынка">
          {marketViews.map(item => (
            <button
              key={item.id}
              type="button"
              aria-pressed={view === item.id}
              onClick={() => setView(item.id)}
            >
              <CurrencyIcon id={item.icon} size={20} />
              <span>{item.name}</span>
            </button>
          ))}
        </nav>

        <div className="market-toolbar">
          <select
            aria-label="Лига"
            value={league}
            onChange={e => chooseLeague(e.target.value)}
          >
            {leagues.map(l => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              if (demoMode) {resetSelectedPair(); setActiveLeague(''); setLeagues([]);}
              setDemoMode(false);
              setRetry(r => r + 1);
            }}
          >
            {demoMode ? 'Повторить live' : 'Обновить'}
          </button>
          {!demoMode && (
            <button
              type="button"
              onClick={() => {
                resetSelectedPair();
                setActiveLeague('');
                setLeagues([]);
                setDemoMode(true);
              }}
            >
              Демо-сводка
            </button>
          )}
        </div>
      </div>

      {msg && (
        <p role="status" className="market-status-note">
          {msg}
        </p>
      )}
      {(demoMode || !!snapshotHour) && (
        <div className={`market-snapshot ${demoMode || oldSnapshot || snapshotOrigin?.source === 'cache' ? 'market-snapshot-caution' : ''}`} role="status">
          <strong>{snapshotLabel}</strong>
          {!demoMode && !!snapshotHour && <time dateTime={new Date(snapshotHour * 1000).toISOString()}>{snapshotDate(snapshotHour)}</time>}
          {!demoMode && <small>Завершённые сделки Currency Exchange</small>}
          {!demoMode && snapshotOrigin?.source === 'ggg' && checkedAt > 0 && <small>
            Проверено <time dateTime={new Date(checkedAt).toISOString()}>{new Date(checkedAt).toLocaleTimeString('ru', {hour:'2-digit', minute:'2-digit'})}</time>
          </small>}
        </div>
      )}

      {/* VIEW 1: OVERVIEW (Visual Pair Shelf + Interactive Chart + Quick Converter) */}
      {view === 'overview' && (
        <div className="market-overview-grid">
          <section className="market-shelf-panel">
            <div className="sectionhead">
              <h2>Валютные пары</h2>
              <small className="mono">{shown.length}</small>
            </div>

            <div className="segmented" role="tablist" aria-label="Фильтр пар">
              {(
                [
                  ['all', 'Все'],
                  ['exalted', 'За Exalted'],
                  ['chaos', 'За Chaos'],
                  ['divine', 'За Divine'],
                  ['fav', `★ (${favoriteKeys.size})`],
                  ['targets', `Цели (${leagueTargets.length})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`seg ${shelfTab === id ? 'on' : ''}`}
                  aria-pressed={shelfTab === id}
                  onClick={() => {setShelfTab(id); setVisiblePairs(60);}}
                >
                  {label}
                </button>
              ))}
            </div>

            {shelfTab === 'targets' ? <MarketTargetList targets={leagueTargets} market={targetMarket} onOpen={openTarget}/> : <><input
              aria-label="Найти валютную пару"
              placeholder="Быстрый фильтр валюты…"
              value={filter}
              onChange={e => {setFilter(e.target.value); setVisiblePairs(60);}}
            />

            <div className="pair-cards-list">
              {!shown.length && !missingFavorites.length && <p className="muted">Пары не найдены</p>}
              {shown.slice(0, visiblePairs).map(item => {
                const key = pairKey(item);
                const selectedRow = key === pair;
                const change =
                  item.previousRate && item.previousRate > 0
                    ? 100 * (item.rate / item.previousRate - 1)
                    : null;
                const spark = demoMode ? getDemoSparkline(item.base, item.quote) : null;
                const isFav = favoriteKeys.has(favoritePair(key));

                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={selectedRow}
                    draggable
                    onDragStart={e => {
                      e.dataTransfer.setData(pairDragType, key);
                      setDragging(true);
                    }}
                    onDragEnd={() => setDragging(false)}
                    className={`pair-card ${selectedRow ? 'on' : ''}`}
                    onClick={() => selectPair(item)}
                  >
                    <PairIcons base={item.base} quote={item.quote} size={38} />
                    <span className="pair-card-info">
                      <strong>
                        {currencyShortName(item.base)} / {currencyShortName(item.quote)}
                        {isFav && <span className="fav-star" aria-label="В избранном"> ★</span>}
                      </strong>
                      <small className="mono">
                        1 → {fmt(item.rate, item.rate >= 10 ? 2 : 3)} {currencyShortName(item.quote)}
                      </small>
                    </span>
                    <span className="pair-card-right">
                      {spark && <MiniSparkline values={spark} positive={(change ?? 0) >= 0} />}
                      <TrendBadge pct={change} />
                    </span>
                  </button>
                );
              })}
              {missingFavorites.map(item => <button key={pairKey(item)} type="button" className="pair-card"
                aria-pressed={favoritePair(pair) === pairKey(item)} onClick={() => selectPair(item)}>
                <PairIcons base={item.base} quote={item.quote} size={38}/>
                <span className="pair-card-info"><strong>{currencyShortName(item.base)} / {currencyShortName(item.quote)} ★</strong>
                  <small>Нет обменов в последнем снимке</small></span>
              </button>)}
              {shown.length > visiblePairs && <button className="more-pairs" onClick={() => setVisiblePairs(visiblePairs + 60)}>Показать ещё · {shown.length - visiblePairs}</button>}
            </div></>}
          </section>

          <section className="market-detail-panel">
            <div className="exchange-hero-head">
              <div className="exchange-pair-title">
                {pair ? (
                  <>
                    <PairIcons base={baseId} quote={quoteId} size={38} />
                    <div>
                      <h2>
                        {base} <span className="muted">→</span> {quote}
                      </h2>
                    </div>
                  </>
                ) : (
                  <h2>Выбери пару слева</h2>
                )}
              </div>

              <div className="actions" style={{margin: 0}}>
                <button type="button" disabled={!pair} onClick={reversePair}>
                  ⇄ Направление
                </button>
                <button
                  type="button"
                  disabled={!pair}
                  onClick={() => {
                    const targetKey = favoritePair(pair);
                    const v = favoriteSelected ? fav.filter(key => !key.startsWith(favoritePrefix) || favoritePair(key.slice(favoritePrefix.length)) !== targetKey)
                      : [...fav, favoritePrefix + targetKey];
                    setFav(v);
                    save('watch', v);
                  }}
                >
                  {favoriteSelected ? '★ В избранном' : '☆ В избранное'}
                </button>
                <button
                  type="button"
                  disabled={!pair}
                  className="primary"
                  onClick={() => setView('flip')}
                >
                  В флип-верстак →
                </button>
                {activeTarget && <button type="button" onClick={() =>
                  openFlipScenario(activeTarget.base, activeTarget.quote, activeTarget.buy, activeTarget.sell, 'Ценовые цели')}>
                  Цели во флип →
                </button>}
              </div>
            </div>

            {!!pair && !!league && !demoMode && targets &&
              <MarketTargetEditor key={`${league}|${baseId}|${quoteId}`} base={baseId} quote={quoteId} target={activeTarget} save={saveTarget}/>}

            {/* 4 KPI Strip */}
            <div className="kpi-strip-4">
              <div className="kpi-tile">
                <small>{directedTicker ? 'Курс из последнего снимка' : 'Последний известный курс'}</small>
                <strong className="mono accent-val">{p ? fmt(p.rate) : '—'}</strong>
                <small>{quote ? `${currencyShortName(quote)} / 1 ${currencyShortName(base)}` : ''}</small>
              </div>
              <div className="kpi-tile">
                <small>Сдвиг за час</small>
                <strong><TrendBadge pct={pairChangePct} /></strong>
                <small>{previousRate ? `было ${fmt(previousRate)}` : 'Нет данных за час'}</small>
              </div>
              <div className="kpi-tile">
                <small>Оборот 24ч</small>
                <strong className="mono">{covered ? fmt(day.baseVolume, 0) : '—'}</strong>
                <small>{covered ? `${currencyShortName(base)} · ${covered}/24 ч данных` : ''}</small>
              </div>
              <div className="kpi-tile">
                <small>Обменяно за час</small>
                <strong className="mono">{p ? fmt(p.baseVolume, 0) : '—'}</strong>
                <small>{p ? snapshotDate(p.hour) : '—'}</small>
              </div>
            </div>

            {loadingPair && !history.length ? <p role="status">Загружаю график обменов…</p> :
              <Chart key={`${baseId}|${quoteId}`} day={day} baseName={base} quoteName={quote}/>}

            {/* Visual Quick Converter (clickable amount chips, minimal typing) */}
            <div className="converter-card">
              <div className="converter-chips">
                <small>Быстрый расчёт:</small>
                {['1', '5', '10', '25', '100'].map(preset => (
                  <button
                    key={preset}
                    type="button"
                    className={`seg ${amount === preset ? 'on' : ''}`}
                    disabled={!p}
                    onClick={() => setAmount(preset)}
                  >
                    ×{preset}
                  </button>
                ))}
              </div>
              <div className="converter-flow">
                <div className="converter-side">
                  <CurrencyIcon id={baseId} size={28} />
                  <input
                    aria-label={pair ? `Сумма в ${base}` : 'Сумма'}
                    disabled={!p}
                    inputMode="decimal"
                    value={amount}
                    onChange={e => setAmount(e.target.value)}
                  />
                  <span>{currencyShortName(base)}</span>
                </div>
                <span className="converter-eq" aria-hidden="true">=</span>
                <output className="converter-side converter-out" aria-live="polite">
                  <CurrencyIcon id={quoteId} size={28} />
                  <strong className="mono">{equivalent === null ? '—' : fmt(equivalent, 2)}</strong>
                  <span>{currencyShortName(quote)}</span>
                </output>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* VIEW 2: VISUAL FLIP WORKBENCH */}
      {view === 'flip' && (
        <div className="flip-workbench-grid">
          {/* Compact visual pair picker on the left */}
          <section className="flip-picker-col">
            <h2>Выбор пары</h2>
            <div
              className={'flip-slot' + (dragging ? ' ready' : '')}
              onDragOver={e => {
                if (e.dataTransfer.types.includes(pairDragType)) e.preventDefault();
              }}
              onDrop={e => {
                e.preventDefault();
                setDragging(false);
                const target = data?.pairs.find(item => pairKey(item) === e.dataTransfer.getData(pairDragType));
                if (target) selectPair(target);
              }}
            >
              {pair ? (
                <PairName base={baseId} quote={quoteId} compact />
              ) : (
                <strong>Перетащи или выбери пару</strong>
              )}
              {p && <small className="mono">{fmt(p.rate)}</small>}
            </div>

            <input aria-label="Найти пару для флипа" placeholder="Найти предмет или валюту" value={filter}
              onChange={event => {setFilter(event.target.value); setVisiblePairs(60);}}/>
            <div className="pair-cards-list compact">
              {!shown.length && <p className="muted">Пары не найдены</p>}
              {shown.slice(0, visiblePairs).map(item => {
                const key = pairKey(item);
                const activeCard = key === pair;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={activeCard}
                    draggable
                    onDragStart={e => {
                      e.dataTransfer.setData(pairDragType, key);
                      setDragging(true);
                    }}
                    onDragEnd={() => setDragging(false)}
                    className={`pair-card compact ${activeCard ? 'on' : ''}`}
                    onClick={() => selectPair(item)}
                  >
                    <PairIcons base={item.base} quote={item.quote} size={26} />
                    <span className="pair-card-info">
                      <strong>{currencyShortName(item.base)} / {currencyShortName(item.quote)}</strong>
                      <small className="mono">{fmt(item.rate, 3)}</small>
                    </span>
                  </button>
                );
              })}
              {shown.length > visiblePairs && <button className="more-pairs" onClick={() => setVisiblePairs(visiblePairs + 60)}>Показать ещё · {shown.length - visiblePairs}</button>}
            </div>
          </section>

          {/* Main Visual Flip Calculator */}
          <section className="flip-calc-col">
            <div className="sectionhead">
              <div>
                <h2>Флип-верстак</h2>
                <small>Введи цены заявок за 1 предмет. Пресеты от курса показывают сценарий.</small>
                {simulated && scenarioOrigin && <div className="flip-scenario-source">{scenarioOrigin}</div>}
              </div>
              <button type="button" disabled={!pair} onClick={reversePair}>
                ⇄ Направление
              </button>
            </div>

            {/* Visual Deal Flow Diagram */}
            {pair && (
              <div className="deal-flow-banner">
                <div className="deal-node">
                  <CurrencyIcon id={buyCurrency} size={32} />
                  <div>
                    <small>Покупка за 1</small>
                    <strong className="mono">{buy > 0 ? fmt(buy) : '—'} {currencyShortName(buyCurrency)}</strong>
                  </div>
                </div>
                <div className="deal-arrow">
                  <CurrencyIcon id={baseId} size={26} />
                  <span className="mono">×{qty > 0 ? fmt(qty, 0) : '0'} {currencyShortName(base)}</span>
                </div>
                <div className="deal-node">
                  <CurrencyIcon id={sellCurrency} size={32} />
                  <div>
                    <small>Продажа за 1</small>
                    <strong className="mono">{sell > 0 ? fmt(sell) : '—'} {currencyShortName(sellCurrency)}</strong>
                  </div>
                </div>
              </div>
            )}

            {/* Quick Visual Presets: Spread, Quantity, Gold, Stress */}
            <div className="flip-preset-panel">
              <div className="flip-preset-row">
                <span className="flip-preset-label">Сценарий от курса</span>
                <div className="segmented" style={{margin: 0}}>
                  {[3, 5, 8, 12].map(sp => (
                    <button
                      key={sp}
                      type="button"
                      disabled={!p?.rate || flipMode !== 'pair'}
                      className={`seg ${activeSpread === sp ? 'on' : ''}`}
                      onClick={() => applySpreadPreset(sp)}
                    >
                      ±{sp}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="flip-preset-row">
                <span className="flip-preset-label">Количество</span>
                <div className="segmented" style={{margin: 0}}>
                  {['1', '5', '10', '25', '50', '100'].map(q => (
                    <button
                      key={q}
                      type="button"
                      className={`seg ${values[2] === q ? 'on' : ''}`}
                    onClick={() => updateFlipValue(2, q)}
                    >
                      ×{q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flip-preset-row">
                <span className="flip-preset-label">
                  <GoldIcon size={15} /> Золото
                </span>
                <div className="segmented" style={{margin: 0}}>
                  {[
                    ['0', '0'],
                    ['5000', '5k'],
                    ['15000', '15k'],
                    ['50000', '50k'],
                    ['100000', '100k'],
                  ].map(([rawG, lbl]) => (
                    <button
                      key={rawG}
                      type="button"
                      className={`seg ${values[6] === rawG ? 'on' : ''}`}
                      onClick={() => updateFlipValue(6, rawG)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flip-preset-row">
                <span className="flip-preset-label">Стресс падения</span>
                <div className="segmented" style={{margin: 0}}>
                  {['0', '5', '10', '15'].map(dr => (
                    <button
                      key={dr}
                      type="button"
                      className={`seg ${values[4] === dr ? 'on' : ''}`}
                    onClick={() => updateFlipValue(4, dr)}
                    >
                      −{dr}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Currency Mode Selector with Game Icons */}
            <fieldset className="deal-modes">
              <legend>Валюта сделки (покупка → продажа)</legend>
              <button
                type="button"
                aria-pressed={flipMode === 'pair'}
                onClick={() => {
                  if (flipMode !== 'pair') {
                    setFlipMode('pair');
                    resetFlip();
                  }
                }}
              >
                По паре
              </button>
              {flipModes.map(item => (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  aria-pressed={flipMode === item.id}
                  onClick={() => {
                    if (flipMode !== item.id) {
                      setFlipMode(item.id);
                      resetFlip();
                    }
                  }}
                >
                  <CurrencyIcon id={item.currency[0]} size={20} /> → <CurrencyIcon id={item.currency[1]} size={20} />
                </button>
              ))}
            </fieldset>

            {crossCurrency && (
              <div className="cross-rate-bar">
                <label style={{margin: 0, flex: 1}}>
                  Курс: {currencyShortName(rateCheaper)} за 1 {currencyShortName(ratePricier)}
                  <input
                    inputMode="decimal"
                    value={exaltedRate ?? ''}
                    onChange={event => {
                      setExaltedRate(event.target.value);
                      setRateReference(undefined);
                      setJournalToast('');
                    }}
                  />
                  {rateReference && (
                    <small>{rateReference.source === 'demo' ? 'Демо' : 'GGG'} · {new Date(rateReference.hour * 1000).toLocaleString('ru')}</small>
                  )}
                </label>
                {referenceQuote && (
                  <button
                    type="button"
                    onClick={() => {
                      setExaltedRate(String(referenceQuote.rate));
                      setRateReference({source: demoMode ? 'demo' : 'ggg', hour: referenceQuote.hour});
                      setJournalToast('');
                    }}
                  >
                    Взять курс ({fmt(referenceQuote.rate, 1)})
                  </button>
                )}
              </div>
            )}

            {/* Fine-tune compact numeric inputs */}
            <div className="fields flip-compact-fields">
              {[
                {idx: 0, label: `Покупка (${currencyShortName(buyCurrency)})`},
                {idx: 1, label: `Продажа (${currencyShortName(sellCurrency)})`},
                {idx: 2, label: 'Количество'},
                {idx: 6, label: 'Золото'},
              ].map(field => (
                <label key={field.idx}>
                  {field.label}
                  <input
                    type="number"
                    step={field.idx === 2 || field.idx === 6 ? 1 : 'any'}
                    min="0"
                    value={values[field.idx]}
                    onChange={e => updateFlipValue(field.idx, e.target.value)}
                  />
                </label>
              ))}
            </div>

            {pair && <MarketQuoteImport key={JSON.stringify([league,pair,rev,flipMode])} quantity={qty}
              buyCurrency={currencyShortName(buyCurrency)} sellCurrency={currencyShortName(sellCurrency)}
              onApply={(purchase,sale,demand) => {
                setActiveSpread(null);
                setScenarioPrices({buy:false,sell:false});
                setScenarioOrigin('');
                setJournalToast('');
                setJournalError('');
                setValues(previous => previous.map((value,index) => index === 0 ? String(purchase) :
                  index === 1 ? String(sale) : index === 5 ? String(demand) : value));
              }}/>}
            <details className="flip-advanced-details">
              <summary>Бюджет, расходы и спрос</summary>
              <div className="fields">
                <label>
                  Лимит закупки ({currencyShortName(buyCurrency)})
                  <input type="number" step="any" min="0" placeholder="Без лимита" value={budget} onChange={e => setBudget(e.target.value)}/>
                </label>
                <label>
                  Доп. расходы ({currencyShortName(buyCurrency)})
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={values[3]}
                    onChange={e => updateFlipValue(3, e.target.value)}
                  />
                </label>
                <label>
                  Спрос по цене продажи (шт.)
                  <input
                    type="number"
                    step="1"
                    min="0"
                    placeholder="Неизвестно"
                    value={values[5]}
                    onChange={e => updateFlipValue(5, e.target.value)}
                  />
                </label>
              </div>
              {affordable !== null && <div className="actions flip-budget-action">
                <small className={overBudget ? 'delta-neg' : ''}>В пределах бюджета · {fmt(affordable, 0)} шт.</small>
                <button type="button" disabled={affordable === 0 || affordable === qty} onClick={() => updateFlipValue(2, String(affordable))}>
                  Установить количество
                </button>
              </div>}
            </details>

            {/* Visual Profit & Risk Dashboard */}
            {pair && buy > 0 && sell > 0 && !calc &&
              <small role="status">Для расчёта проверь цены, курс, целое количество и неотрицательные расходы и спрос.</small>}
            {calc && (
              <div className="flip-result-dashboard">
                <div className="market-results">
                  <div>
                    <small>Вложение с расходами</small>
                    <strong className="mono">{fmt(calc.capital)} {currencyShortName(buyCurrency)}</strong>
                  </div>
                  <div className={calc.net >= 0 ? 'res-good' : 'res-bad'}>
                    <small>Чистая прибыль за всю партию</small>
                    <strong className="mono">
                      {calc.net >= 0 ? '+' : ''}
                      {fmt(calc.net, 2)} {currencyShortName(sellCurrency)}
                    </strong>
                    {roiPct !== null && (
                      <small className="mono">ROI {roiPct >= 0 ? '+' : ''}{fmt(roiPct, 1)}% · маржа {fmt(calc.margin * 100, 1)}%</small>
                    )}
                  </div>
                  <div>
                    <small>Безубыточность / шт.</small>
                    <strong className="mono">{fmt(calc.breakEven, 3)} {currencyShortName(sellCurrency)}</strong>
                    <small>Мин. цена продажи</small>
                  </div>
                  <div className={calc.stress >= 0 ? 'res-good' : 'res-bad'}>
                    <small>Стресс (−{drop}%)</small>
                    <strong className="mono">
                      {calc.stress >= 0 ? '+' : ''}
                      {fmt(calc.stress, 2)} {currencyShortName(sellCurrency)}
                    </strong>
                    <small>{calc.stress >= 0 ? 'Остаётся в плюсе' : 'Уйдёт в минус'}</small>
                  </div>
                  <div>
                    <small>За 10 000 золота на закупку</small>
                    <strong className="mono">
                      {profitPerGold !== null ? `${fmt(profitPerGold, 2)} ${currencyShortName(sellCurrency)}` : '—'}
                    </strong>
                    <small>Потрачено {fmt(gold, 0)} золота</small>
                  </div>
                </div>

                <div className="flip-fill-summary" aria-label="Сценарий выхода">
                  {calc.filled === null || calc.cashAfterSale === null ? (
                    <small>Спрос не указан. Прибыль рассчитана при продаже всех {fmt(qty, 0)} шт.</small>
                  ) : (
                    <>
                      <span>Продажа <strong>{fmt(calc.filled, 0)} / {fmt(qty, 0)} шт.</strong></span>
                      <span>Остаток <strong>{fmt(calc.remaining ?? 0, 0)} шт.</strong></span>
                      {calc.profitOnFilled !== null && <span>Прибыль проданной части <strong className={calc.profitOnFilled < 0 ? 'delta-neg' : 'delta-pos'}>
                        {calc.profitOnFilled > 0 ? '+' : ''}{fmt(calc.profitOnFilled)} {currencyShortName(sellCurrency)}
                      </strong></span>}
                      <span>Баланс после закупки и этой продажи <strong className={calc.cashAfterSale < 0 ? 'delta-neg' : 'delta-pos'}>
                        {calc.cashAfterSale >= 0 ? '+' : ''}{fmt(calc.cashAfterSale)} {currencyShortName(sellCurrency)}
                      </strong></span>
                    </>
                  )}
                </div>

                {/* Visual Margin Gauge */}
                <div className="margin-gauge-bar">
                  <div className="margin-gauge-labels">
                    <span>Безубыток: {fmt(calc.breakEven, 2)}</span>
                    <span>Маржа: {fmt(calc.margin * 100, 1)}%</span>
                    <span>Цель: {fmt(sell, 2)}</span>
                  </div>
                  <div className="exile-progress-track">
                    <div
                      className={`exile-progress-fill ${calc.net < 0 ? 'danger' : ''}`}
                      style={{width: `${Math.max(4, Math.min(100, Math.abs(calc.margin) * 400))}%`}}
                    />
                  </div>
                </div>

                <div className="actions">
                  {!demoMode && <label className="flip-purchase-time">Время покупки <small>По умолчанию сейчас</small>
                    <input type="datetime-local" step={1} ref={purchaseTimeInput} onInput={() => setJournalError('')}/>
                  </label>}
                  <button
                    type="button"
                    className="primary"
                    disabled={!draft || savingTrade || !!journalToast}
                    onClick={() => void recordDealToJournal()}
                  >
                    {savingTrade ? 'Сохраняю…' : 'Записать покупку'}
                  </button>
                  <button type="button" onClick={() => setView('journal')}>
                    Открыть журнал позиций
                  </button>
                  {journalToast && <small role="status" className="delta-pos">{journalToast}</small>}
                  {journalError && <small role="alert" className="delta-neg">{journalError}</small>}
                </div>
                {demoMode ? <small className="muted">Демо-расчёты доступны в сценариях сравнения.</small> : simulated &&
                  <small className="muted">Цены из сценария. Для записи покупки укажи обе цены вручную.</small>}
                {overBudget && <small className="delta-neg">Закупка превышает заданный лимит.</small>}
              </div>
            )}
            {league && <FlipComparison key={comparisonKey} storageKey={comparisonKey} current={comparisonScenario} quote={divineReference} chaosQuote={chaosReference} onLoad={loadFlip}/>}
          </section>
        </div>
      )}

      {/* VIEW 3: SIGNALS & HEATMAP (Visual Cards, Always Visible) */}
      {view === 'signals' && (
        <>
          <section className="market-signals">
            <div className="sectionhead">
              <div>
                <h2>Монитор рынка</h2>
                <small>Курс и оборот завершённых обменов GGG</small>
              </div>
              <div className="segmented" aria-label="Валюта оборота">
                {(['Exalted Orb', 'Chaos Orb', 'Divine Orb'] as const).map(currency => (
                  <button type="button" className="seg" aria-pressed={signalsCurrency === currency}
                    key={currency} onClick={() => setSignalsCurrency(currency)}>{currencyShortName(currency)}</button>
                ))}
              </div>
            </div>

            <div className="market-signal-controls">
              <div className="segmented" aria-label="Период оборота">
                <button type="button" className="seg" disabled={demoMode} aria-pressed={dailySignals} onClick={() => setSignalsPeriod('day')}>За 24 ч</button>
                <button type="button" className="seg" aria-pressed={!dailySignals} onClick={() => setSignalsPeriod('hour')}>За час</button>
              </div>
              {dailyReport && <label>Часов с обменами<select value={minimumTradeHours} onChange={event => setMinimumTradeHours(Number(event.target.value))}>
                <option value="0">Любое количество</option><option value="12">12 и больше</option><option value="20">20 и больше</option>
              </select></label>}
              {dailyReport && <small>Архив: {dailyReport.snapshotHours} из 24 часов</small>}
              {demoMode && <small>Демо содержит только почасовые примеры</small>}
              {dailySignals && snapshotHour && !dailyReport && <small role="status">{liquidity?.failed
                ? 'Суточный архив недоступен. Ниже оборот за последний час.'
                : 'Загружаю суточный архив. Ниже оборот за последний час.'}</small>}
              {dailySignals && liquidity?.failed && <button type="button" onClick={() => setRetry(value => value + 1)}>Повторить загрузку</button>}
            </div>
            {signalsAvailable &&
              <div className="market-watch-filters">
                <div className="segmented" aria-label="Тип сигнала">
                  <button type="button" className="seg" aria-pressed={watchFilter === 'all'} onClick={() => setWatchFilter('all')}>По обороту</button>
                  <button type="button" className="seg" aria-pressed={watchFilter === 'drops'} onClick={() => setWatchFilter('drops')}>Падения с оборотом</button>
                  <button type="button" className="seg" aria-pressed={watchFilter === 'rallies'} onClick={() => setWatchFilter('rallies')}>Рост с оборотом</button>
                </div>
                {watchFilter !== 'all' && <small>Сдвиг от 10% к среднему предыдущих часов и оборот от 1,5× обычного активного часа</small>}
              </div>}
            <input className="market-signal-search" aria-label="Найти пару по обороту" placeholder="Например, Chaos Orb"
              value={signalsFilter} onChange={event => setSignalsFilter(event.target.value)}/>

            {candidates.length > 0 ? (
              <div className="opportunity-grid">
                {candidates.map(c => (
                  <article key={pairKey(c.pair)} className="opportunity-card">
                    <div className="opp-head">
                      <PairIcons base={c.pair.base} quote={c.pair.quote} size={32} />
                      <div>
                        <strong>{currencyShortName(c.pair.base)} / {currencyShortName(c.pair.quote)}</strong>
                        <small className="mono">{fmt(c.quotePerItem)} {currencyShortName(signalsCurrency)} за 1 {currencyShortName(name(c.pair.base) === signalsCurrency ? c.pair.quote : c.pair.base)}</small>
                      </div>
                      <TrendBadge pct={c.hourlyChangePct} />
                    </div>

                    <div className="opp-meter">
                      <div className="opp-meter-meta">
                        <span>{c.day ? 'Оборот за 24 ч' : 'Оборот за час'}</span>
                        <span className="mono">{fmt(c.day?.turnover ?? c.turnover, 0)} {currencyShortName(signalsCurrency)}</span>
                      </div>
                      <div className="exile-progress-track">
                        <div className="exile-progress-fill" style={{width: `${Math.round(c.volumeScore * 100)}%`}} />
                      </div>
                    </div>
                    {c.day && <small>{c.day.activeHours} из {liquidity?.report?.snapshotHours} ч с обменами пары · последний час {fmt(c.turnover,0)} {currencyShortName(signalsCurrency)}</small>}
                    {c.signal && <div className="market-watch-detail">
                      <strong>{c.signal.changePct < 0 ? 'Падение' : 'Рост'} {fmt(Math.abs(c.signal.changePct), 1)}% · оборот {fmt(c.signal.turnoverMultiple, 1)}×</strong>
                      <small>Средний курс до последнего часа {fmt(c.signal.reference)} {currencyShortName(signalsCurrency)}</small>
                    </div>}

                    <div className="actions" style={{margin: '8px 0 0'}}>
                      <button type="button" className="primary" onClick={() => {
                        openPair(c.pair, 'flip');
                        setRev(name(c.pair.base) === signalsCurrency);
                      }}>
                        Флип →
                      </button>
                      {c.signal && c.signal.changePct < 0 && <button type="button" onClick={() =>
                        openFlipScenario(c.item, investmentQuotes[liquidityQuote],
                          Number(c.quotePerItem.toPrecision(8)), Number(c.signal!.reference.toPrecision(8)),
                          'Сценарий возврата к среднему курсу GGG. Проверь обе цены в игре.')
                      }>Если цена восстановится</button>}
                      <button type="button" onClick={() => {
                        openPair(c.pair, 'overview');
                        setRev(name(c.pair.base) === signalsCurrency);
                      }}>
                        График
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p>{!snapshotHour ? 'Нет загруженных данных пар.' : 'Нет пар по выбранным условиям.'}</p>
            )}
          </section>

          <section>
            <div className="sectionhead">
              <h2>Тепловая карта · изменение за час</h2>
              <small>Цены в Exalted, Chaos или Divine. Пары, где за час прошло меньше {MOVER_MIN_UNITS} шт. или 20 ex оборота, не учитываются</small>
            </div>
            <div className="heatmap">
              {movers.map(({pair: mp, change}) => (
                <button
                  key={pairKey(mp)}
                  type="button"
                  className={change > 0 ? 'gain' : change < 0 ? 'loss' : ''}
                  onClick={() => openPair(mp)}
                >
                  <div className="heatmap-head">
                    <PairIcons base={mp.base} quote={mp.quote} size={24} />
                    <strong>
                      {change > 0 ? '▲ +' : '▼ '}
                      {fmt(change, 1)}%
                    </strong>
                  </div>
                  <span>{currencyShortName(mp.base)} / {currencyShortName(mp.quote)}</span>
                  <small className="mono">
                    {fmt(mp.previousRate!, 4)} → {fmt(mp.rate, 4)} {currencyShortName(mp.quote)} за 1 {currencyShortName(mp.base)}
                    <br/>{league} · {new Date((mp.hour-3600)*1000).toLocaleTimeString()} → {new Date(mp.hour*1000).toLocaleTimeString()}
                    <br/>Объём {currencyShortName(mp.base)}: {mp.previousBaseVolume ?? "—"} → {mp.baseVolume}
                  </small>
                </button>
              ))}
            </div>
            {!movers.length && <p>Нет пар с достаточным объёмом в двух соседних часах.</p>}
          </section>
        </>
      )}

      {/* VIEW 4: TRADE JOURNAL */}
      {view === 'investments' && <Investments host={host} token={token} league={league} demo={demoMode}
        key={league} availableLeagues={leagues}
        onFlip={(id, quote, buy, sell, period, quantity, budget) =>
          openFlipScenario(id, investmentQuotes[quote], buy, sell, period, quantity, budget)}/>}
      {view === 'gamble' && <AtlasCatalog leagueOverride={demoMode ? undefined : league}/>}
      {view === 'journal' && (
        <>
          <TradeJournal league={league} />
          {records.length > 0 && (
            <section>
              <h2>История расчётов</h2>
              {records.slice(0, 30).map((r, i) => (
                <p key={i} className="journal-record-row">{r}</p>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
