import {useEffect, useState} from 'react';
import {bookPrices, currencyOfName, divineBalance, parseMarketWords, tradesOfDay, type MarketWord, type VsCurrency, type VsRates, type VsTrade} from '../shared/vaalStreet';
import {CurrencyIcon, useCurrencyCatalog} from './currencyArt';
import {BarPinsPicker, ExchangeCalcStandalone} from './exchangeCalc';
import {HotkeyField, shortcutLabel, type Bindings} from './hotkeys';
import {isTauri, read, subscribe} from './native';
import {FlipIdeasList} from './vaalIdeas';
import {MARKET_LAST_KEY, useVsLog, useVsRates} from './vaalStreetData';

/** One side of a logged trade: amount, then the item's icon (the name read on screen, or the currency). */
function Side({amount, currency, item}: {amount: number; currency: VsCurrency | null; item?: string}) {
  const name = item ?? currency;
  return <span className="vs-side" title={item ?? currency ?? 'item (name not read)'}>
    <b>{amount}</b>{name ? <CurrencyIcon id={name} size={20}/> : null}<small>{item ?? (currency ? '' : 'item')}</small>
  </span>;
}

function RatesSettings() {
  const {rates, source, league, problem, manual, saveManual} = useVsRates();
  const [draft, setDraft] = useState<{chaos: string; exalted: string} | null>(null);
  const shown = draft ?? {chaos: manual.chaosPerDivine ? String(manual.chaosPerDivine) : '', exalted: manual.exaltedPerDivine ? String(manual.exaltedPerDivine) : ''};
  const save = () => {
    const parse = (text: string) => {
      const value = Number(text.replace(',', '.'));
      return Number.isFinite(value) && value > 0 ? value : null;
    };
    const next: VsRates = {chaosPerDivine: parse(shown.chaos), exaltedPerDivine: parse(shown.exalted)};
    saveManual(next);
    setDraft(null);
  };
  return <div className="vs-rates">
    <p>
      {source === 'market' && <>Rates from the market{league ? ` (${league})` : ''}: </>}
      {source === 'manual' && <>Market not available, using your rates: </>}
      {source === 'none' && <>No rates yet. </>}
      {rates.chaosPerDivine && <span className="vs-rate"><CurrencyIcon id="divine" size={16}/> = {rates.chaosPerDivine} <CurrencyIcon id="chaos" size={16}/></span>}
      {rates.exaltedPerDivine && <span className="vs-rate"><CurrencyIcon id="divine" size={16}/> = {rates.exaltedPerDivine} <CurrencyIcon id="exalted" size={16}/></span>}
    </p>
    {problem && <p className="muted">{problem}</p>}
    <form className="vs-rates-form" onSubmit={event => {event.preventDefault(); save();}}>
      <label>Chaos per Divine<input inputMode="decimal" value={shown.chaos} placeholder="e.g. 30" onChange={event => setDraft({...shown, chaos: event.target.value})}/></label>
      <label>Exalted per Divine<input inputMode="decimal" value={shown.exalted} placeholder="e.g. 150" onChange={event => setDraft({...shown, exalted: event.target.value})}/></label>
      <button disabled={!draft}>Save my rates</button>
    </form>
    <p className="muted">Your rates are used only when the market has no price, and for the balance of the trade log.</p>
  </div>;
}

function TradeLog() {
  const [log, saveLog] = useVsLog();
  const {rates} = useVsRates();
  const today = tradesOfDay(log, Date.now());
  const day = divineBalance(today, rates);
  const week = divineBalance(log.filter(trade => trade.at > Date.now() - 7 * 86_400_000), rates);
  const recent = [...log].reverse().slice(0, 30);
  const remove = (trade: VsTrade) => saveLog(log.filter(entry => entry !== trade));
  const fmt = (value: number) => `${value > 0 ? '+' : ''}${value} div`;
  return <div className="vs-log">
    <div className="vs-log-summary">
      <div><small>Today</small><b className={day.balance > 0 ? 'vs-up' : day.balance < 0 ? 'vs-down' : ''}>{today.length ? fmt(day.balance) : '—'}</b><small>{today.length} trades</small></div>
      <div><small>Last 7 days</small><b className={week.balance > 0 ? 'vs-up' : week.balance < 0 ? 'vs-down' : ''}>{week.counted ? fmt(week.balance) : '—'}</b><small>{week.counted + week.skipped} trades</small></div>
    </div>
    {recent.length === 0 && <p className="muted">No trades yet. Open the panel in game, set the boxes and click the exchange's order button: the trade is logged here.</p>}
    {recent.length > 0 && <table className="vs-log-table">
      <thead><tr><th>When</th><th>Received</th><th>Paid</th><th/></tr></thead>
      <tbody>
        {recent.map(trade => <tr key={trade.at + ':' + trade.want + ':' + trade.have}>
          <td>{new Date(trade.at).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'})}</td>
          <td><Side amount={trade.want} currency={trade.wantCurrency} item={trade.wantItem}/></td>
          <td><Side amount={trade.have} currency={trade.haveCurrency} item={trade.haveItem}/></td>
          <td><button type="button" className="vs-remove" onClick={() => remove(trade)} title="Remove this trade from the log">✕</button></td>
        </tr>)}
      </tbody>
    </table>}
    {log.length > 0 && <div className="actions"><button onClick={() => {if (window.confirm('Clear the whole trade log?')) saveLog([]);}}>Clear the log</button></div>}
  </div>;
}


type MarketRead = {at: number; words: MarketWord[]; wantName: string; haveName: string; error: string | null};

/** The last Alt+R read: what the tables gave, and the raw words to check the reading. */
function LastMarketRead() {
  const [last, setLast] = useState<MarketRead | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => void read<MarketRead | null>(MARKET_LAST_KEY, null).then(value => {if (live) setLast(value);}).catch(() => {});
    load();
    const sub = subscribe('vaal-street-market', () => window.setTimeout(load, 300));
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  if (!last) return <p className="muted">Nothing read yet. Hold Alt over the exchange in game and press R with the panel open.</p>;
  const book = parseMarketWords(last.words ?? []);
  const prices = bookPrices(book, currencyOfName(last.wantName) ? 'have' : 'want');
  const rows = (list: typeof book.available) => list.map(row => `${row.worse ? '≥ ' : ''}${row.want} : ${row.have}${row.stock !== null ? `  ×${row.stock}` : ''}`).join('\n') || '—';
  return <details className="vs-depth-last" open={!!last.error || book.available.length + book.competing.length === 0}>
    <summary>Last read {new Date(last.at).toLocaleTimeString()} · {last.error ? 'error' : `${book.available.length} available, ${book.competing.length} competing`}
      {last.wantName || last.haveName ? ` · “${last.wantName || '?'}” ← “${last.haveName || '?'}”` : ''}
      {prices.spreadPct !== null ? ` · spread ${prices.spreadPct}%` : ''}</summary>
    {last.error && <p className="muted">{last.error}</p>}
    <div className="vs-depth-grid">
      <div><small>Available trades</small><pre>{rows(book.available)}</pre></div>
      <div><small>Competing trades</small><pre>{rows(book.competing)}</pre></div>
    </div>
    <small className="muted">Words read: {(last.words ?? []).map(word => word.text).join(' ') || '—'}</small>
  </details>;
}

/** Vaal Street: the panel beside the in-game Currency Exchange, flip ideas, trade log, rates, calculator. */
export function VaalStreetPage({bindings, onBindings}: {bindings: Bindings; onBindings: (next: Bindings) => void}) {
  useCurrencyCatalog();
  const key = bindings['vaal-street']?.key;
  const hotkey = key ? shortcutLabel(key) : 'Ctrl+Shift+X';
  return <div className="feature-tab vs-page">
    <section>
      <h2>How to use it</h2>
      <ol className="vs-steps">
        <li><b>Open the Currency Exchange</b> in game and pick the two items, e.g. <i>I want</i> Omen of Light, <i>I have</i> Chaos Orb.</li>
        <li><b>Press <kbd>{hotkey}</kbd>.</b> The panel opens beside the exchange and reads the two item names. Drag it by its header anywhere; it remembers the spot.</li>
        <li><b>Hold <kbd>Alt</kbd>, press <kbd>R</kbd>.</b> The game shows <i>Available trades</i> (people selling) and <i>Competing trades</i> (other buyers); the panel reads both once. You see the cheapest seller, the best buyer, the spread, and a ready flip: buy one step above the best buyer, sell one step under the cheapest seller.</li>
        <li><b>Set buy order</b> (or <b>Set sell order</b>) puts the numbers in the panel. <b>Right-click</b> the game's <i>I want</i> and <i>I have</i> boxes: the numbers are typed in. Selling needs the items swapped in the exchange first.</li>
        <li><b>Place order</b> in game: the trade is logged with both item names, and the panel starts again from 0 : 0.</li>
      </ol>
      <p>The line at the bottom of the panel always says what to do next.</p>
      <dl className="vs-keys">
        <div><dt>Left-click an amount box in game</dt><dd>copies its number into the panel</dd></div>
        <div><dt>Right-click an amount box in game</dt><dd>types the panel's number into it</dd></div>
        <div><dt>Scroll on a panel number</dt><dd>±1, with Shift ±10</dd></div>
        <div><dt>Ratio button</dt><dd>click locks the ratio (typing one box fills the other); scroll adds or removes a whole lot</dd></div>
        <div><dt>Hold Alt</dt><dd>hides the panel and the ideas window</dd></div>
        <div><dt>Inv</dt><dd>tells the panel whether your inventory is open: the exchange window moves with it. Switch it if clicks miss the boxes</dd></div>
        <div><dt>Ideas</dt><dd>opens the flip ideas window next to the panel</dd></div>
      </dl>
      {isTauri() && <HotkeyField command="vaal-street" label="Vaal Street panel" bindings={bindings} onChange={onBindings}/>}
      <p className="muted">Space is not used: the game rolls on it. The panel reacts only to your own clicks and keys while it is open; nothing is read while it is closed.</p>
      <h3>Last market read</h3>
      <LastMarketRead/>
    </section>
    <section>
      <h2>Flip ideas</h2>
      <p className="muted"><b>Today</b>: items whose price swings during the day with trades every hour. Buy near the low, sell near the high. <b>This week</b>: steady risers to buy and hold, dips in a rising week, and fallers to sell. In game, click an idea in the Ideas window to fill the panel's flip row.</p>
      <div className="vsi vsi-embedded"><FlipIdeasList embedded/></div>
    </section>
    <section>
      <h2>Trade log</h2>
      <TradeLog/>
    </section>
    <section>
      <h2>Rates</h2>
      <RatesSettings/>
    </section>
    <section>
      <h2>Exchange calculator</h2>
      <p className="muted">Pick an item, type how many you sell and the price: you get the whole-number ratio to post and what is left over. The same calculator opens from a price on the market ticker in the bars.</p>
      <ExchangeCalcStandalone/>
    </section>
    <section>
      <h2>Ticker slots</h2>
      <BarPinsPicker/>
    </section>
  </div>;
}
