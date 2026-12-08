import {useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type WheelEvent} from 'react';
import {
  appendQuote, appendTrade, bestMarketBook, bookFlip, bookFromGrid, bookPrices, counterpart, currencyOfName, divineBalance, flipPlan, marketPricing, parseMarketWords,
  priceDisplay, priceStep, ratioLabel, ratioNumber, ratioOfPrice, reducedRatio, tradesOfDay, VS_CURRENCIES, type BookPrices, type BookQuote, type GridRead,
  type MarketBook, type MarketPricing, type MarketWord, type QuotePoint, type VsCurrency,
} from '../shared/vaalStreet';
import {CurrencyIcon, matchItemName} from './currencyArt';
import {ItemIcon} from './ui/components';
import {broadcast, call, emitInBrowser, isTauri, read, read as readStore, subscribe, write} from './native';
import {QUOTES_EVENT, QUOTES_KEY} from './vaalCharts';
import {MARKET_LAST_KEY, useVsLog, useVsRates, VS_IDEA_EVENT, VS_IDEA_KEY, type VsIdea} from './vaalStreetData';
import {useVaalWindow} from './vaalWindow';
import './vaalStreetPanel.css';

const SHORT: Record<VsCurrency, string> = {chaos: 'c', divine: 'div', exalted: 'ex'};
const VIEW_KEY = 'vaal-street-view';
const POSITION_KEY = 'vaal-street-position';
/** Which market columns are turned round from the game's own order (I want : I have). */
const ORIENT_KEY = 'vaal-street-orient';
/** `swapped`: the buyers column on the left, the sellers on the right. */
type Orient = {sellers: boolean; buyers: boolean; swapped?: boolean};
/** How a market row was clicked: Shift sends it to the other flip slot, Ctrl one price step ahead. */
type RowPick = {price: number; stock: number | null; shift: boolean; ctrl: boolean; right: boolean};

export type MarketPayload = {
  words: MarketWord[]; passes?: MarketWord[][]; grid?: GridRead | null; calibrated?: boolean;
  wantName: string; haveName: string; error: string | null;
};

/** The order book of an Alt+R read: the grid reader's, or the older word passes when it found less. */
export function bookOfPayload(payload: Pick<MarketPayload, 'words' | 'passes' | 'grid'>): MarketBook & {dropped: number; source: 'grid' | 'words'} {
  const rows = (book: MarketBook | null) => (book ? book.available.length + book.competing.length : 0);
  const grid = payload.grid ? bookFromGrid(payload.grid) : null;
  const words = payload.passes?.length ? bestMarketBook(payload.passes) : payload.words?.length ? {...parseMarketWords(payload.words), dropped: 0} : null;
  if (grid && (rows(grid) >= 2 || rows(grid) >= rows(words))) return {...grid, source: 'grid'};
  return {...(words ?? {available: [], competing: [], dropped: 0}), source: 'words'};
}

type View = {inventory: boolean};
type Names = {want: string | null; have: string | null};
type NamesPayload = {wantName: string; haveName: string};

const keyboard = (enabled: boolean) => {
  if (isTauri()) void call('band_keyboard', {enabled}).catch(() => {});
};

export const fmt = (value: number) => (value >= 100 ? String(Math.round(value)) : value >= 10 ? value.toFixed(1).replace(/\.0$/, '') : value.toFixed(3).replace(/\.?0+$/, ''));

/** A market price as people say it: "4" each, or "25 for 1" when one unit buys many items (not "0.04"). */
export const priceText = (price: number) => {
  const shown = priceDisplay(price);
  return shown.perUnit ? `${fmt(shown.value)} for 1` : fmt(shown.value);
};

/** The unit of a price: a currency icon, or the item's icon when the other side is not currency. */
function Unit({pricing, size = 13}: {pricing: MarketPricing | null; size?: number}) {
  if (pricing?.unitCurrency) return <CurrencyIcon id={pricing.unitCurrency} size={size}/>;
  if (pricing?.unitName) return <ItemIcon id={pricing.unitName} size={size}/>;
  return null;
}

/** Text read in a name field → the catalog name, or the cleaned text when nothing matches. */
async function resolveName(raw: string): Promise<string | null> {
  const text = raw.replace(/^[^A-Za-z]+/, '').trim();
  if (text.length < 3) return null;
  return (await matchItemName(text)) ?? text;
}

function ItemChip({name, side}: {name: string | null; side: string}) {
  return <span className={'vsp-item' + (name ? '' : ' vsp-item-empty')} title={name ? side : `${side}: not read yet`}>
    {name ? <ItemIcon id={name} size={20} label/> : <><span className="vsp-item-dot" aria-hidden="true"/><span>—</span></>}
  </span>;
}

/** Which side is a currency: click cycles item → Chaos → Divine → Exalted. Set by itself from the names. */
function CurrencyToggle({value, onChange, label}: {value: VsCurrency | null; onChange: (next: VsCurrency | null) => void; label: string}) {
  const next = () => {
    const index = value ? VS_CURRENCIES.indexOf(value) : -1;
    onChange(index + 1 < VS_CURRENCIES.length ? VS_CURRENCIES[index + 1] : null);
  };
  return <button type="button" className={'vsp-cur' + (value ? ' vsp-cur-on' : '')} onClick={next}
    title={`${label} is ${value ?? 'an item'} (click to change). Currency sides count toward today's balance.`}>
    {value ? <CurrencyIcon id={value} size={16}/> : <span>item</span>}
  </button>;
}

/** The item's icon (a currency or any exchange item). */
function Item({pricing, size = 13}: {pricing: MarketPricing | null; size?: number}) {
  return pricing?.itemName ? <ItemIcon id={pricing.itemName} size={size}/> : null;
}

/**
 * One side of the market as the game writes ratios ("7.8 : 1"), in the order the column is set to: the
 * game's own (I want : I have) or turned round with ⇄, so "1 : 7" and "7 : 1" both read as the player
 * thinks of the trade.
 */
function Quotes({title, hint, rows, pricing, itemFirst, slot, onTurn, onPick}: {
  title: string; hint: string; rows: BookQuote[]; pricing: MarketPricing | null; itemFirst: boolean; slot: 'Buy at' | 'Sell at';
  onTurn: () => void; onPick: (pick: RowPick) => void;
}) {
  const other = slot === 'Buy at' ? 'Sell at' : 'Buy at';
  const names = itemFirst ? [pricing?.itemName, pricing?.unitName] : [pricing?.unitName, pricing?.itemName];
  // Currencies by their short name (the 13 px icons of Chaos and Divine look alike), other items by icon.
  const itemCurrency = currencyOfName(pricing?.itemName);
  const item = itemCurrency ? <b>{SHORT[itemCurrency]}</b> : <Item pricing={pricing}/>;
  const unit = pricing?.unitCurrency ? <b>{SHORT[pricing.unitCurrency]}</b> : <Unit pricing={pricing}/>;
  const left = itemFirst ? item : unit;
  const right = itemFirst ? unit : item;
  return <div className="vsp-book-side">
    <div className="vsp-book-head">
      <small title={hint}>{title}</small>
      <button type="button" className="vsp-orient" onClick={onTurn}
        title={`Shown as ${names[0] ?? 'left'} : ${names[1] ?? 'right'}. Click to turn this column round.`}>
        {left}<span>:</span>{right}<span aria-hidden="true">⇄</span>
      </button>
    </div>
    {rows.length === 0 && <span className="vsp-muted">—</span>}
    {rows.slice(0, 6).map((row, index) => <button key={index} type="button" className={'vsp-quote' + (index === 0 && !row.worse ? ' vsp-best' : '')}
      onClick={event => onPick({price: row.price, stock: row.stock, shift: event.shiftKey, ctrl: event.ctrlKey, right: false})}
      onContextMenu={event => {
        event.preventDefault();
        onPick({price: row.price, stock: row.stock, shift: event.shiftKey, ctrl: event.ctrlKey, right: true});
      }}
      title={`${row.worse ? 'This ratio or worse, summed. ' : ''}${ratioOfPrice(row.price, itemFirst).text} = ${priceText(row.price)} ${pricing?.unitName ?? ''} each.\nClick: into ${slot} · Shift+click: into ${other} · Ctrl: one step ahead · Right-click: Qty = its stock`}>
      <b>{ratioOfPrice(row.price, itemFirst).text}</b>{row.worse && <i className="vsp-worse" aria-label="or worse">+</i>}
      {row.stock !== null && <small>×{row.stock.toLocaleString()}</small>}
    </button>)}
  </div>;
}

function Section({title, extra, children}: {title: string; extra?: ReactNode; children: ReactNode}) {
  return <section className="vsp-section">
    <header><h3>{title}</h3>{extra}</header>
    {children}
  </section>;
}

/**
 * The Vaal Street panel next to the in-game Currency Exchange (`?vaalstreet` window, opened by its
 * hotkey). It reads the two item names and, on Alt+R, the market tables; it types its numbers into the
 * game's boxes on a right click and logs the order when the game's order button is clicked.
 */
export function VaalStreetPanel() {
  const {rates} = useVsRates();
  const [log, saveLog] = useVsLog();
  const root = useRef<HTMLDivElement>(null);
  const dragProps = useVaalWindow(root, POSITION_KEY);
  const [want, setWant] = useState(0);
  const [have, setHave] = useState(0);
  const [wantCurrency, setWantCurrency] = useState<VsCurrency | null>(null);
  const [haveCurrency, setHaveCurrency] = useState<VsCurrency | null>(null);
  const [names, setNames] = useState<Names>({want: null, have: null});
  const [locked, setLocked] = useState<{want: number; have: number} | null>(null);
  const [view, setView] = useState<View>({inventory: true});
  const [ideasOpen, setIdeasOpen] = useState(false);
  const [flash, setFlash] = useState('');
  const [error, setError] = useState('');
  const [market, setMarket] = useState<{prices: BookPrices; pricing: MarketPricing; at: number; rows: number} | null>(null);
  const [orderSet, setOrderSet] = useState<'buy' | 'sell' | null>(null);
  const [orient, setOrient] = useState<Orient>({sellers: false, buyers: false});
  const [calibrating, setCalibrating] = useState(false);
  // Flip row: prices as currency per item, or (perUnit) items per one currency for cheap items.
  const [flipCurrency, setFlipCurrency] = useState<VsCurrency>('chaos');
  const [buy, setBuy] = useState('');
  const [sell, setSell] = useState('');
  const [qty, setQty] = useState('1');
  const [perUnit, setPerUnit] = useState(false);
  const [idea, setIdea] = useState<VsIdea | null>(null);
  const typing = useRef(false);
  const state = useRef({want, have, wantCurrency, haveCurrency, locked, log, view, names, rates, perUnit});
  state.current = {want, have, wantCurrency, haveCurrency, locked, log, view, names, rates, perUnit};

  /** A price (currency per item) as the flip row shows it. */
  const priceInput = (price: number, unitMode = state.current.perUnit) => (unitMode ? ratioNumber(1 / price) : fmt(price));
  const turn = (side: 'sellers' | 'buyers' | 'both' | 'swap') => setOrient(current => {
    const next = side === 'swap' ? {...current, swapped: !current.swapped}
      : side === 'both' ? {...current, sellers: !current.sellers, buyers: !current.sellers} : {...current, [side]: !current[side]};
    void write(ORIENT_KEY, next).catch(() => {});
    return next;
  });

  // The hook types these numbers into the game's boxes on a right click.
  useEffect(() => {
    if (isTauri()) void call('vaal_street_values', {want: Math.round(want), have: Math.round(have)}).catch(() => {});
  }, [want, have]);

  const changeView = (next: View) => {
    setView(next);
    if (isTauri()) void call('vaal_street_layout', {inventory: next.inventory}).catch(() => {});
    void write(VIEW_KEY, next).catch(() => {});
  };

  const setSide = (side: 'want' | 'have', value: number) => {
    const clean = Math.max(0, Math.floor(value));
    const lock = state.current.locked;
    if (side === 'want') {
      setWant(clean);
      if (lock) setHave(counterpart(clean, 'want', lock));
    } else {
      setHave(clean);
      if (lock) setWant(counterpart(clean, 'have', lock));
    }
  };

  const show = (text: string) => {
    setFlash(text);
    window.setTimeout(() => setFlash(current => (current === text ? '' : current)), 4000);
  };

  /** Names from the game: the currency sides and the flip currency follow them. */
  const applyNames = async (payload: NamesPayload): Promise<Names> => {
    const [wantName, haveName] = await Promise.all([resolveName(payload.wantName ?? ''), resolveName(payload.haveName ?? '')]);
    const previous = state.current.names;
    // Only one name read: when it is the other field's old name, the player swapped the two items,
    // so the unread field now holds the other old name, not its own stale one.
    const distinct = previous.want !== previous.have;
    const swapped = distinct && ((wantName && !haveName && wantName === previous.have) || (haveName && !wantName && haveName === previous.want));
    const next = swapped
      ? {want: wantName ?? previous.have, have: haveName ?? previous.want}
      : {want: wantName ?? previous.want, have: haveName ?? previous.have};
    setNames(next);
    const wantCur = currencyOfName(next.want);
    const haveCur = currencyOfName(next.have);
    setWantCurrency(wantCur);
    setHaveCurrency(haveCur);
    const unit = marketPricing(next.want, next.have, state.current.rates).unitCurrency;
    if (unit) setFlipCurrency(unit);
    return next;
  };

  useEffect(() => {
    void read<View | null>(VIEW_KEY, null).then(saved => {
      if (saved) setView({inventory: saved.inventory !== false});
      if (isTauri()) void call('vaal_street_layout', {inventory: saved?.inventory !== false}).catch(() => {});
    }).catch(() => {});
    void read<Orient | null>(ORIENT_KEY, null).then(saved => {
      if (saved) setOrient({sellers: !!saved.sellers, buyers: !!saved.buyers, swapped: !!saved.swapped});
    }).catch(() => {});
    const loadIdea = () => void read<VsIdea | null>(VS_IDEA_KEY, null).then(picked => {
      if (!picked) return;
      setIdea(picked);
      setFlipCurrency(picked.currency);
      setPerUnit(false);
      setBuy(fmt(picked.buy));
      setSell(picked.sell ? fmt(picked.sell) : '');
      show(`${picked.name}: pick it in the exchange, then Alt+R to check the live prices`);
    }).catch(() => {});
    const subs = [
      subscribe<{side: 'want' | 'have'; value: number}>('vaal-street-field', payload => setSide(payload.side, payload.value)),
      subscribe<NamesPayload>('vaal-street-names', payload => void applyNames(payload)),
      subscribe<NamesPayload>('vaal-street-order', payload => void applyNames(payload).then(read => {
        const current = state.current;
        if (current.want > 0 && current.have > 0) {
          saveLog(appendTrade(current.log, {
            at: Date.now(), want: current.want, have: current.have,
            wantCurrency: currencyOfName(read.want) ?? current.wantCurrency, haveCurrency: currencyOfName(read.have) ?? current.haveCurrency,
            ...(read.want ? {wantItem: read.want} : {}), ...(read.have ? {haveItem: read.have} : {}),
          }));
          show(`Logged: ${current.want} ${read.want ?? ''} for ${current.have} ${read.have ?? ''}`.replace(/\s+/g, ' '));
        }
        // Like Exile-UI: placing the order starts the next one from 0 : 0.
        setWant(0);
        setHave(0);
        setLocked(null);
        setOrderSet(null);
      })),
      subscribe<MarketPayload>('vaal-street-market', payload => void (async () => {
        void write(MARKET_LAST_KEY, {at: Date.now(), ...payload}).catch(() => {});
        const read = await applyNames(payload);
        const book = bookOfPayload(payload);
        const rows = book.available.length + book.competing.length;
        if (payload.error && !rows) {
          setError(payload.error);
          return;
        }
        setError('');
        const pricing = marketPricing(read.want, read.have, state.current.rates);
        const prices = bookPrices(book, pricing.itemSide);
        setMarket({prices, pricing, at: Date.now(), rows});
        // Every read goes to the pair's price chart on the Vaal Street tab.
        if (rows && pricing.itemName && pricing.unitName) {
          const point = {at: Date.now(), item: pricing.itemName, unit: pricing.unitName, bid: prices.bestBid, ask: prices.bestAsk};
          void readStore<QuotePoint[]>(QUOTES_KEY, []).then(saved => write(QUOTES_KEY, appendQuote(Array.isArray(saved) ? saved : [], point)))
            .then(() => broadcast(QUOTES_EVENT)).catch(() => {});
        }
        if (!rows) {
          show(payload.calibrated ? 'No trades read. Hold Alt until the two tables show, then press R.'
            : 'No trades read. Calibrate (⌖ in the header) so the panel knows where the tables are.');
          return;
        }
        // Only a flip that pays fills the flip row; a thin spread leaves the player's numbers alone.
        const flip = bookFlip(prices);
        if (flip && flip.profitEach > 0) {
          // Cheap items read better as "items per one currency".
          const unitMode = flip.buy < 1;
          setPerUnit(unitMode);
          setFlipCurrency(current => pricing.unitCurrency ?? current);
          setBuy(priceInput(flip.buy, unitMode));
          setSell(priceInput(flip.sell, unitMode));
        }
        const oneSided = book.available.length === 0 || book.competing.length === 0
          ? ` (no ${book.available.length ? 'competing' : 'available'} trades read: hold Alt a moment longer, then R)` : '';
        const unread = book.dropped ? ` · ${book.dropped} unreadable` : '';
        const hint = !payload.calibrated && (book.dropped || oneSided) ? ' · calibrate (⌖) for better reads' : '';
        show(`Read ${rows} rows${unread}${oneSided}${flip ? flip.profitEach > 0 ? `: flip +${fmt(flip.profitEach)} each` : ': spread too thin to flip' : ''}${hint}`);
      })()),
      subscribe<boolean>('vaal-street-calibrating', on => setCalibrating(!!on)),
      subscribe<boolean>('vaal-street-calibrated', saved => {
        setCalibrating(false);
        if (saved) show('Calibrated. Hold Alt + R to read the market.');
      }),
      subscribe<string>('vaal-street-error', message => setError(String(message))),
      subscribe('vaal-street-open', () => {
        setError('');
        setIdeasOpen(false);
      }),
      subscribe(VS_IDEA_EVENT, loadIdea),
      subscribe<boolean>('vaal-ideas-state', open => setIdeasOpen(!!open)),
    ];
    // Browser preview: a real market read, as the desktop app would send it.
    if (!isTauri() && new URLSearchParams(location.search).has('demo')) {
      void import('./vaalStreetDemo').then(({DEMO_MARKET}) => window.setTimeout(() => emitInBrowser('vaal-street-market', DEMO_MARKET), 200));
    }
    return () => subs.forEach(sub => void sub.then(stop => stop()));
  }, []);

  const startTyping = () => {
    if (!typing.current) {
      typing.current = true;
      keyboard(true);
    }
  };
  const stopTyping = () => {
    if (typing.current) {
      typing.current = false;
      keyboard(false);
    }
  };
  const close = () => {
    stopTyping();
    if (isTauri()) void call('vaal_street_close').catch(() => {});
  };
  const toggleIdeas = () => {
    if (isTauri()) void call<boolean>('vaal_ideas_toggle').then(setIdeasOpen).catch(() => {});
  };
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') close();
    if (event.key === 'Enter') {
      event.currentTarget.blur();
      stopTyping();
    }
  };

  const ratio = ratioLabel(want, have);
  const lot = reducedRatio(want, have);
  const today = tradesOfDay(log, Date.now());
  const balance = divineBalance(today, rates);

  // Wheel: ±1 (Shift ±10) on a box; on the ratio, one whole lot more or less on both sides.
  const wheelSide = (side: 'want' | 'have') => (event: WheelEvent) => {
    const step = (event.shiftKey ? 10 : 1) * (event.deltaY < 0 ? 1 : -1);
    setSide(side, (side === 'want' ? want : have) + step);
  };
  const wheelRatio = (event: WheelEvent) => {
    if (!lot) return;
    const lots = Math.max(1, Math.round(want / lot[0]) + (event.deltaY < 0 ? 1 : -1));
    setWant(lot[0] * lots);
    setHave(lot[1] * lots);
  };

  const amount = (side: 'want' | 'have', value: number) => <input inputMode="numeric" aria-label={side === 'want' ? 'I want' : 'I have'}
    value={value || ''} placeholder="0" onFocus={startTyping} onKeyDown={onKey} onWheel={wheelSide(side)}
    onChange={event => setSide(side, Number(event.target.value.replace(/\D/g, '')) || 0)}/>;

  const number = (text: string) => {
    const value = Number(text.replace(',', '.'));
    return Number.isFinite(value) && value > 0 ? value : 0;
  };
  // The flip row's numbers as currency per item, whichever way they are typed.
  const asPrice = (text: string) => {
    const value = number(text);
    return value > 0 ? (perUnit ? 1 / value : value) : 0;
  };
  const plan = flipPlan(asPrice(buy), asPrice(sell), number(qty));
  /** A market row into a flip slot: its column's own slot, the other with Shift; Ctrl one step ahead of it. */
  const usePick = (pick: RowPick, natural: 'buy' | 'sell') => {
    if (pick.right) {
      if (pick.stock && pick.stock > 0) setQty(String(pick.stock));
      return;
    }
    const slot = pick.shift ? (natural === 'buy' ? 'sell' : 'buy') : natural;
    const step = priceStep(pick.price);
    // Ahead of the row: a buy order one step above it, a sell order one step under it.
    const price = pick.ctrl ? Math.max(step, Number((pick.price + (slot === 'buy' ? step : -step)).toFixed(4))) : pick.price;
    (slot === 'buy' ? setBuy : setSell)(priceInput(price));
  };
  // Wheel: Qty ±1 (Shift ±10, Ctrl ±100); a price one step of its size (Shift ten).
  const wheelQty = (event: WheelEvent) => {
    const step = (event.ctrlKey ? 100 : event.shiftKey ? 10 : 1) * (event.deltaY < 0 ? 1 : -1);
    setQty(current => String(Math.max(1, (Number(current) || 0) + step)));
  };
  const wheelPrice = (text: string, set: (value: string) => void) => (event: WheelEvent) => {
    const value = number(text);
    if (!(value > 0)) return;
    const step = priceStep(value) * (event.shiftKey ? 10 : 1) * (event.deltaY < 0 ? 1 : -1);
    const next = Number((value + step).toFixed(4));
    if (next > 0) set(perUnit ? ratioNumber(next) : fmt(next));
  };
  const switchUnit = () => {
    const next = !perUnit;
    const convert = (text: string) => (asPrice(text) > 0 ? priceInput(asPrice(text), next) : text);
    setBuy(convert(buy));
    setSell(convert(sell));
    setPerUnit(next);
  };
  const calibrate = () => {
    if (!isTauri()) return;
    void call('vaal_street_calibrate').then(() => setCalibrating(true)).catch(error => setError(String(error)));
  };
  const unit = SHORT[flipCurrency];
  // Which way round the game's fields are: the item in "I want" means the game is set up to buy it.
  const livePricing = names.want || names.have ? marketPricing(names.want, names.have, rates) : null;
  const gameBuying = !!livePricing && livePricing.itemSide === 'want' && !!haveCurrency;
  const gameSelling = !!livePricing && livePricing.itemSide === 'have' && !!wantCurrency;
  const itemName = livePricing?.itemName ?? idea?.name ?? null;
  const useLeg = (leg: 'buy' | 'sell') => {
    if (!plan) return;
    setLocked(null);
    const order = leg === 'buy' ? plan.buy : plan.sell;
    setWant(order.want);
    setHave(order.have);
    setOrderSet(leg);
    const swap = (leg === 'buy' && gameSelling) || (leg === 'sell' && gameBuying);
    show(swap ? 'Swap the two items in the exchange first, then right-click both boxes' : 'Now right-click both boxes in game, then Place order');
  };

  const next = (() => {
    if (error) return <span className="vsp-error">{error}</span>;
    if (calibrating) return <><b>Calibrate:</b> hold <kbd>Alt</kbd> so the market tables show, then press <kbd>R</kbd>. The game picture freezes and you draw the areas on it.</>;
    if (flash) return flash;
    if (!names.want && !names.have) return <>Pick two items, then <kbd>Alt</kbd>+<kbd>R</kbd></>;
    if (!market) return <><b>Hold Alt + press R</b> over the exchange: reads who sells and who buys {itemName ?? 'the item'} and at what price.</>;
    if (orderSet) return <>Right-click <b>I want</b> and <b>I have</b> in game to type the numbers, then <b>Place order</b>. It goes to the log.</>;
    if (plan) return <>Check the prices, then <b>Set buy order</b> {gameSelling ? '(swap the items in game first)' : ''} or <b>Set sell order</b>.</>;
    return <>Click a market price or type buy and sell</>;
  })();

  const age = market ? Math.round((Date.now() - market.at) / 1000) : 0;
  const pricingNow = market?.pricing ?? null;
  const spreadFlip = market ? bookFlip(market.prices) : null;

  return <div ref={root} className="vsp" role="region" aria-label="Vaal Street">
    <header className="vsp-head" {...dragProps} title="Drag to move">
      <span className="vsp-grip" aria-hidden="true">⠿</span>
      <span className="vsp-tag">Vaal Street</span>
      <span className="vsp-today" title={balance.skipped ? `${balance.skipped} trade(s) without a currency side or rate are not counted` : 'Currency received minus currency paid today'}>
        <small>Today</small>
        <b className={balance.balance > 0 ? 'vsp-up' : balance.balance < 0 ? 'vsp-down' : ''}>
          {today.length ? `${balance.balance > 0 ? '+' : ''}${balance.balance}` : '—'}
        </b>
        <CurrencyIcon id="divine" size={14}/>
      </span>
      <span className="vsp-tools">
        <button type="button" className={ideasOpen ? 'vsp-on' : ''} aria-pressed={ideasOpen} onClick={toggleIdeas} title="Flip ideas">Ideas</button>
        <button type="button" className={view.inventory ? 'vsp-on' : ''} aria-pressed={view.inventory} onClick={() => changeView({...view, inventory: !view.inventory})}
          title={view.inventory ? 'Inventory open: the exchange sits left of centre. Click if your inventory is closed, or the clicks miss the boxes.' : 'Inventory closed: the exchange is centred. Click if your inventory is open.'}>Inv</button>
        <button type="button" className={calibrating ? 'vsp-on' : ''} aria-pressed={calibrating} onClick={calibrate}
          title="Calibrate: freeze the game picture with Alt+R and draw where the market tables and item names are">⌖</button>
        <button type="button" onClick={close} aria-label="Close Vaal Street" title="Close (Esc)">✕</button>
      </span>
    </header>

    <div className="vsp-pair" title="Read from the exchange (click a box or Alt+R)">
      <ItemChip name={names.want} side="I want"/>
      <span className="vsp-arrow" aria-hidden="true">←</span>
      <ItemChip name={names.have} side="I have"/>
      <button type="button" className="vsp-icon" onClick={() => isTauri() && void call('vaal_street_read_names').catch(() => {})} title="Read the item names again" aria-label="Read the item names again">↻</button>
    </div>

    <Section title="Order" extra={<small className="vsp-muted">right-click a box in game to type it</small>}>
      <div className="vsp-order">
        <label className="vsp-field"><small>I want</small>{amount('want', want)}
          <CurrencyToggle value={wantCurrency} onChange={setWantCurrency} label="What you receive"/></label>
        <button type="button" className={'vsp-ratio' + (locked ? ' vsp-locked' : '')} disabled={!lot} onWheel={wheelRatio}
          title={locked ? 'Ratio locked: typing one box fills the other. Click to unlock. Scroll: one lot more or less.' : 'Click to lock this ratio. Scroll: one lot more or less on both sides.'}
          onClick={() => setLocked(locked ? null : lot ? {want: lot[0], have: lot[1]} : null)}>
          <b>{ratio ?? '— : —'}</b><small>{locked ? 'locked' : lot && lot[0] !== want ? `lot ${lot[0]} : ${lot[1]}` : 'lock'}</small>
        </button>
        <label className="vsp-field"><small>I have</small>{amount('have', have)}
          <CurrencyToggle value={haveCurrency} onChange={setHaveCurrency} label="What you pay"/></label>
      </div>
    </Section>

    <Section title="Market" extra={<span className="vsp-market-tools">
      <small className="vsp-muted">{market ? `read ${age < 60 ? `${age}s` : `${Math.round(age / 60)}m`} ago · Alt+R again` : 'hold Alt + R'}</small>
      {market && market.rows > 0 && <>
        <button type="button" className={'vsp-icon' + (orient.swapped ? ' vsp-on' : '')} aria-pressed={!!orient.swapped} onClick={() => turn('swap')}
          title="Swap the two columns: the left one fills Buy at, the right one Sell at" aria-label="Swap the two columns">⇆</button>
        <button type="button" className="vsp-icon" onClick={() => turn('both')} title="Turn both columns round (7 : 1 ⇄ 1 : 7)" aria-label="Turn both columns round">⇄</button>
      </>}
    </span>}>
      {market && market.rows > 0 ? <>
        <div className="vsp-book">
          {[
            <Quotes key="sellers" title="Sellers · you buy at" hint="Cheapest offers: an order at this ratio fills now" rows={market.prices.asks} pricing={pricingNow}
              itemFirst={(pricingNow?.itemSide === 'want') !== orient.sellers} slot={orient.swapped ? 'Sell at' : 'Buy at'}
              onTurn={() => turn('sellers')} onPick={pick => usePick(pick, orient.swapped ? 'sell' : 'buy')}/>,
            <Quotes key="buyers" title="Buyers · you sell at" hint="Best bids: selling at this ratio fills now" rows={market.prices.bids} pricing={pricingNow}
              itemFirst={(pricingNow?.itemSide === 'want') !== orient.buyers} slot={orient.swapped ? 'Buy at' : 'Sell at'}
              onTurn={() => turn('buyers')} onPick={pick => usePick(pick, orient.swapped ? 'buy' : 'sell')}/>,
          ][orient.swapped ? 'reverse' : 'slice']()}
        </div>
        {market.prices.spreadPct !== null && <p className={'vsp-spread' + (spreadFlip && spreadFlip.profitEach > 0 ? ' vsp-up' : '')}
          title="Spread: cheapest seller over best buyer. A flip buys one price step above the best buyer and sells one step under the cheapest seller; when those meet, there is nothing left.">

          Spread {market.prices.spreadPct}%{spreadFlip && (spreadFlip.profitEach > 0
            ? ` · flip: buy at ${priceText(spreadFlip.buy)}, sell at ${priceText(spreadFlip.sell)}, +${fmt(spreadFlip.profitEach)} each`
            : ' · too thin to flip now')}
        </p>}
        {pricingNow?.itemName && <p className="vsp-muted vsp-price-of">
          Click a row: left column → Buy at, right → Sell at; Shift+click the other way; Ctrl one step ahead; right-click sets Qty. ⇆ swaps the columns, ⇄ turns ratios round. Spread and flip: {pricingNow.unitName ?? 'the other item'} per {pricingNow.itemName}
          {[...market.prices.asks, ...market.prices.bids].some(row => priceDisplay(row.price).perUnit) ? ' (“25 for 1”: 25 of them for one)' : ''}.
        </p>}
      </> : <p className="vsp-muted">Not read yet</p>}
    </Section>

    <Section title="Flip" extra={<span className="vsp-flip-cur" role="group" aria-label="Flip currency">
      {VS_CURRENCIES.map(option => <button key={option} type="button" className={option === flipCurrency ? 'vsp-on' : ''} aria-pressed={option === flipCurrency}
        onClick={() => setFlipCurrency(option)} title={`Prices in ${option}`}><CurrencyIcon id={option} size={14}/></button>)}
    </span>}>
      {idea && <p className="vsp-idea">Idea <ItemIcon id={idea.item} size={16} label={idea.name}/>
        <button type="button" className="vsp-icon" onClick={() => setIdea(null)} aria-label="Dismiss the idea">✕</button></p>}
      <div className="vsp-flip">
        <label className="vsp-field"><small>{perUnit ? 'Buy: per 1' : 'Buy at'}</small>
          <input className="vsp-price" inputMode="decimal" aria-label="Buy price each" value={buy} placeholder="122" onFocus={startTyping} onKeyDown={onKey}
            onWheel={wheelPrice(buy, setBuy)} title="Wheel: one price step (Shift ×10)"
            onChange={event => setBuy(event.target.value.replace(/[^\d.,]/g, ''))}/></label>
        <label className="vsp-field"><small>{perUnit ? 'Sell: per 1' : 'Sell at'}</small>
          <input className="vsp-price" inputMode="decimal" aria-label="Sell price each" value={sell} placeholder="148" onFocus={startTyping} onKeyDown={onKey}
            onWheel={wheelPrice(sell, setSell)} title="Wheel: one price step (Shift ×10)"
            onChange={event => setSell(event.target.value.replace(/[^\d.,]/g, ''))}/></label>
        <label className="vsp-field"><small>Qty</small>
          <input className="vsp-qty" inputMode="numeric" aria-label="Quantity" value={qty} onFocus={startTyping} onKeyDown={onKey}
            onWheel={wheelQty} title="Wheel: ±1 · Shift ±10 · Ctrl ±100. Middle-click: back to 1" onAuxClick={event => {if (event.button === 1) setQty('1');}}
            onChange={event => setQty(event.target.value.replace(/\D/g, ''))}/></label>
        <button type="button" className={'vsp-unit' + (perUnit ? ' vsp-on' : '')} aria-pressed={perUnit} onClick={switchUnit}
          title={perUnit ? `Prices are ${itemName ?? 'items'} per 1 ${unit}. Click for ${unit} per item.` : `Prices are ${unit} per item. Click for items per 1 ${unit} (cheap items).`}>
          {perUnit ? `per 1 ${unit}` : `${unit} each`}</button>
      </div>
      <div className="vsp-flip-result">
        {plan ? <span className="vsp-profit"><b className={plan.profitTotal > 0 ? 'vsp-up' : 'vsp-down'}>{plan.profitTotal > 0 ? '+' : ''}{fmt(plan.profitTotal)} {unit}</b>
          <small>{plan.profitEach > 0 ? '+' : ''}{fmt(plan.profitEach)} each · {plan.roiPct}% · {plan.buy.want} items</small></span> : <small className="vsp-muted">—</small>}
        <button type="button" className={orderSet === 'buy' ? 'vsp-on' : ''} disabled={!plan} onClick={() => useLeg('buy')}
          title={`Puts the buy order in the boxes: I want ${plan?.buy.want ?? 'items'}, I have ${plan?.buy.have ?? 'currency'}`}>Set buy order</button>
        <button type="button" className={orderSet === 'sell' ? 'vsp-on' : ''} disabled={!plan} onClick={() => useLeg('sell')}
          title={`Puts the sell order in the boxes: I want ${plan?.sell.want ?? 'currency'}, I have ${plan?.sell.have ?? 'items'}`}>Set sell order</button>
      </div>
    </Section>

    <footer className="vsp-next" role="status"><span className="vsp-next-tag">Next</span><span>{next}</span></footer>
  </div>;
}
