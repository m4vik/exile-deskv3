import {useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type WheelEvent} from 'react';
import {
  appendTrade, bestMarketBook, bookFlip, bookPrices, counterpart, currencyOfName, divineBalance, flipPlan, marketPricing, parseMarketWords,
  priceDisplay, ratioLabel, reducedRatio, tradesOfDay, VS_CURRENCIES, type BookPrices, type BookQuote, type MarketPricing, type MarketWord,
  type VsCurrency,
} from '../shared/vaalStreet';
import {CurrencyIcon, matchItemName} from './currencyArt';
import {ItemIcon} from './ui/components';
import {call, isTauri, read, subscribe, write} from './native';
import {MARKET_LAST_KEY, useVsLog, useVsRates, VS_IDEA_EVENT, VS_IDEA_KEY, type VsIdea} from './vaalStreetData';
import {useVaalWindow} from './vaalWindow';
import './vaalStreetPanel.css';

const SHORT: Record<VsCurrency, string> = {chaos: 'c', divine: 'div', exalted: 'ex'};
const VIEW_KEY = 'vaal-street-view';
const POSITION_KEY = 'vaal-street-position';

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

function Quotes({title, hint, rows, pricing, worseMark, onPick}: {title: string; hint: string; rows: BookQuote[]; pricing: MarketPricing | null; worseMark: string; onPick: (price: number) => void}) {
  const perUnitTitle = (price: number) => {
    const shown = priceDisplay(price);
    return shown.perUnit ? `${fmt(shown.value)} ${pricing?.itemName ?? 'items'} for 1 ${pricing?.unitName ?? 'unit'}. ` : '';
  };
  return <div className="vsp-book-side">
    <small title={hint}>{title}</small>
    {rows.length === 0 && <span className="vsp-muted">—</span>}
    {rows.slice(0, 5).map((row, index) => <button key={index} type="button" className={'vsp-quote' + (index === 0 && !row.worse ? ' vsp-best' : '')}
      onClick={() => onPick(row.price)} title={`${row.worse ? 'This price or worse, summed. ' : ''}${perUnitTitle(row.price)}Click: use this price in the flip row`}>
      <b>{row.worse ? worseMark + ' ' : ''}{priceText(row.price)}</b><Unit pricing={pricing}/>
      {row.stock !== null && <small>×{row.stock}</small>}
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
  // Flip row
  const [flipCurrency, setFlipCurrency] = useState<VsCurrency>('chaos');
  const [buy, setBuy] = useState('');
  const [sell, setSell] = useState('');
  const [qty, setQty] = useState('1');
  const [idea, setIdea] = useState<VsIdea | null>(null);
  const typing = useRef(false);
  const state = useRef({want, have, wantCurrency, haveCurrency, locked, log, view, names, rates});
  state.current = {want, have, wantCurrency, haveCurrency, locked, log, view, names, rates};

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
    const loadIdea = () => void read<VsIdea | null>(VS_IDEA_KEY, null).then(picked => {
      if (!picked) return;
      setIdea(picked);
      setFlipCurrency(picked.currency);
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
      subscribe<{words: MarketWord[]; passes?: MarketWord[][]; wantName: string; haveName: string; error: string | null}>('vaal-street-market', payload => void (async () => {
        void write(MARKET_LAST_KEY, {at: Date.now(), ...payload}).catch(() => {});
        const read = await applyNames(payload);
        if (payload.error) {
          setError(payload.error);
          return;
        }
        setError('');
        const book = payload.passes?.length ? bestMarketBook(payload.passes) : {...parseMarketWords(payload.words ?? []), dropped: 0};
        const rows = book.available.length + book.competing.length;
        const pricing = marketPricing(read.want, read.have, state.current.rates);
        const prices = bookPrices(book, pricing.itemSide);
        setMarket({prices, pricing, at: Date.now(), rows});
        if (!rows) {
          show('No trades read. Hold Alt until the two tables show, then press R.');
          return;
        }
        // Only a flip that pays fills the flip row; a thin spread leaves the player's numbers alone.
        const flip = bookFlip(prices);
        if (flip && flip.profitEach > 0) {
          setFlipCurrency(current => pricing.unitCurrency ?? current);
          setBuy(fmt(flip.buy));
          setSell(fmt(flip.sell));
        }
        const oneSided = book.available.length === 0 || book.competing.length === 0
          ? ` (no ${book.available.length ? 'competing' : 'available'} trades read: hold Alt a moment longer, then R)` : '';
        const unread = book.dropped ? ` · ${book.dropped} unreadable` : '';
        show(`Read ${rows} rows${unread}${oneSided}${flip ? flip.profitEach > 0 ? `: flip +${fmt(flip.profitEach)} each` : ': spread too thin to flip' : ''}`);
      })()),
      subscribe<string>('vaal-street-error', message => setError(String(message))),
      subscribe('vaal-street-open', () => {
        setError('');
        setIdeasOpen(false);
      }),
      subscribe(VS_IDEA_EVENT, loadIdea),
      subscribe<boolean>('vaal-ideas-state', open => setIdeasOpen(!!open)),
    ];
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
  const plan = flipPlan(number(buy), number(sell), number(qty));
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

    <Section title="Market" extra={<small className="vsp-muted">{market ? `read ${age < 60 ? `${age}s` : `${Math.round(age / 60)}m`} ago · Alt+R again` : 'hold Alt + R'}</small>}>
      {market && market.rows > 0 ? <>
        <div className="vsp-book">
          <Quotes title="Sellers · you buy at" hint="Cheapest offers: an order at this price fills now" rows={market.prices.asks} pricing={pricingNow} worseMark="≥" onPick={price => setBuy(fmt(price))}/>
          <Quotes title="Buyers · you sell at" hint="Best bids: selling at this price fills now" rows={market.prices.bids} pricing={pricingNow} worseMark="≤" onPick={price => setSell(fmt(price))}/>
        </div>
        {market.prices.spreadPct !== null && <p className={'vsp-spread' + (spreadFlip && spreadFlip.profitEach > 0 ? ' vsp-up' : '')}
          title="Spread: cheapest seller over best buyer. A flip buys one price step above the best buyer and sells one step under the cheapest seller; when those meet, there is nothing left.">

          Spread {market.prices.spreadPct}%{spreadFlip && (spreadFlip.profitEach > 0
            ? ` · flip: buy at ${priceText(spreadFlip.buy)}, sell at ${priceText(spreadFlip.sell)}, +${fmt(spreadFlip.profitEach)} each`
            : ' · too thin to flip now')}
        </p>}
        {pricingNow?.itemName && <p className="vsp-muted vsp-price-of">
          Price of one {pricingNow.itemName} in {pricingNow.unitName ?? 'the other item'}
          {[...market.prices.asks, ...market.prices.bids].some(row => priceDisplay(row.price).perUnit) ? ' · “25 for 1” means 25 of them for one' : ''}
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
        <label className="vsp-field"><small>Buy at</small>
          <input className="vsp-price" inputMode="decimal" aria-label="Buy price each" value={buy} placeholder="122" onFocus={startTyping} onKeyDown={onKey}
            onChange={event => setBuy(event.target.value.replace(/[^\d.,]/g, ''))}/></label>
        <label className="vsp-field"><small>Sell at</small>
          <input className="vsp-price" inputMode="decimal" aria-label="Sell price each" value={sell} placeholder="148" onFocus={startTyping} onKeyDown={onKey}
            onChange={event => setSell(event.target.value.replace(/[^\d.,]/g, ''))}/></label>
        <label className="vsp-field"><small>Qty</small>
          <input className="vsp-qty" inputMode="numeric" aria-label="Quantity" value={qty} onFocus={startTyping} onKeyDown={onKey}
            onChange={event => setQty(event.target.value.replace(/\D/g, ''))}/></label>
      </div>
      <div className="vsp-flip-result">
        {plan ? <span className="vsp-profit"><b className={plan.profitTotal > 0 ? 'vsp-up' : 'vsp-down'}>{plan.profitTotal > 0 ? '+' : ''}{fmt(plan.profitTotal)} {unit}</b>
          <small>{plan.profitEach > 0 ? '+' : ''}{fmt(plan.profitEach)} each · {plan.roiPct}%</small></span> : <small className="vsp-muted">—</small>}
        <button type="button" className={orderSet === 'buy' ? 'vsp-on' : ''} disabled={!plan} onClick={() => useLeg('buy')}
          title={`Puts the buy order in the boxes: I want ${plan?.buy.want ?? 'items'}, I have ${plan?.buy.have ?? 'currency'}`}>Set buy order</button>
        <button type="button" className={orderSet === 'sell' ? 'vsp-on' : ''} disabled={!plan} onClick={() => useLeg('sell')}
          title={`Puts the sell order in the boxes: I want ${plan?.sell.want ?? 'currency'}, I have ${plan?.sell.have ?? 'items'}`}>Set sell order</button>
      </div>
    </Section>

    <footer className="vsp-next" role="status"><span className="vsp-next-tag">Next</span><span>{next}</span></footer>
  </div>;
}
