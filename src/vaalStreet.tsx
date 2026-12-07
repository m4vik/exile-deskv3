import {useEffect, useState} from 'react';
import {divineBalance, parseDepthLines, tradesOfDay, type VsCurrency, type VsRates, type VsTrade} from '../shared/vaalStreet';
import {CurrencyIcon} from './currencyArt';
import {BarPinsPicker, ExchangeCalcStandalone} from './exchangeCalc';
import {HotkeyField, shortcutLabel, type Bindings} from './hotkeys';
import {call, isTauri, read, subscribe, write} from './native';
import {DEPTH_LAST_KEY, useVsLog, useVsRates} from './vaalStreetData';

const ICON: Record<VsCurrency, string> = {chaos: 'chaos', divine: 'divine', exalted: 'exalted'};

function Side({amount, currency}: {amount: number; currency: VsCurrency | null}) {
  return <span className="vs-side">
    <b>{amount}</b>{currency ? <CurrencyIcon id={ICON[currency]} size={18}/> : <small>item</small>}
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
          <td><Side amount={trade.want} currency={trade.wantCurrency}/></td>
          <td><Side amount={trade.have} currency={trade.haveCurrency}/></td>
          <td><button type="button" className="vs-remove" onClick={() => remove(trade)} title="Remove this trade from the log">✕</button></td>
        </tr>)}
      </tbody>
    </table>}
    {log.length > 0 && <div className="actions"><button onClick={() => {if (window.confirm('Clear the whole trade log?')) saveLog([]);}}>Clear the log</button></div>}
  </div>;
}

/** Market list area for Alt+R: the whole exchange window by default, or a narrower area drawn on screen. */
function MarketListSettings() {
  const [custom, setCustom] = useState(false);
  const [last, setLast] = useState<{at: number; lines: string[]; error: string | null} | null>(null);
  const [status, setStatus] = useState('');
  useEffect(() => {
    let live = true;
    const load = () => {
      void read<unknown>('exchange-depth-roi', null).then(value => {if (live) setCustom(!!value);}).catch(() => {});
      void read<{at: number; lines: string[]; error: string | null} | null>(DEPTH_LAST_KEY, null).then(value => {if (live) setLast(value);}).catch(() => {});
    };
    load();
    const subs = [subscribe('exchange-depth-roi-changed', load), subscribe('vaal-street-depth', () => window.setTimeout(load, 200))];
    return () => {live = false; subs.forEach(sub => void sub.then(stop => stop()));};
  }, []);
  const rows = last ? parseDepthLines(last.lines) : [];
  return <div className="vs-depth">
    <p>Alt+R reads {custom ? 'the area you drew' : 'the whole exchange window'} once and keeps only lines with a ratio (“1 : 122”), with the stock next to it when there is one.</p>
    <div className="actions">
      {isTauri() && <button onClick={() => {setStatus(''); void call('region_pick_start', {target: 'exchange-depth'}).catch(error => setStatus(String(error)));}}>Select on screen</button>}
      {custom && <button onClick={() => void write('exchange-depth-roi', null).then(() => setCustom(false))}>Use the whole exchange window</button>}
    </div>
    {status && <p className="muted" role="status">{status}</p>}
    <p className="muted">Draw a narrower area only if other text gets mixed in. The list shows only while you hold Alt in game, so draw where it appears.</p>
    {last && <details className="vs-depth-last" open={!!last.error || rows.length === 0}>
      <summary>Last read: {new Date(last.at).toLocaleTimeString()} · {last.error ? 'error' : `${rows.length} ratio rows from ${last.lines.length} lines`}</summary>
      {last.error && <p className="muted">{last.error}</p>}
      {last.lines.length > 0 && <pre>{last.lines.join('\n')}</pre>}
    </details>}
  </div>;
}

/** Vaal Street: panel over the in-game Currency Exchange, its trade log, rates, calculator and ticker slots. */
export function VaalStreetPage({bindings, onBindings}: {bindings: Bindings; onBindings: (next: Bindings) => void}) {
  const key = bindings['vaal-street']?.key;
  return <div className="feature-tab vs-page">
    <section>
      <h2>How it works</h2>
      <p>Open the Currency Exchange in game and press <kbd>{key ? shortcutLabel(key) : 'Ctrl+Shift+X'}</kbd>. A panel appears above the exchange window, like Exile-UI's Vaal Street. It only reacts to your own clicks while it is open:</p>
      <dl className="vs-keys">
        <div><dt>Left-click an amount box</dt><dd>its number is copied into the panel</dd></div>
        <div><dt>Right-click an amount box</dt><dd>the panel's number is typed into it</dd></div>
        <div><dt>Space over an amount box</dt><dd>clears it</dd></div>
        <div><dt>Scroll on a panel number</dt><dd>±1, with Shift ±10</dd></div>
        <div><dt>Ratio button</dt><dd>click locks the ratio (one box fills the other); scroll adds or removes a whole lot</dd></div>
        <div><dt>Currency button next to a box</dt><dd>marks that side as Chaos / Divine / Exalted for the balance</dd></div>
        <div><dt>The exchange's order button</dt><dd>logs the trade and resets the panel to 0 : 0</dd></div>
        <div><dt>Hold Alt</dt><dd>hides the panel</dd></div>
        <div><dt>Inv</dt><dd>tells the panel whether your inventory is open (it moves the exchange window)</dd></div>
      </dl>
      {isTauri() && <HotkeyField command="vaal-street" label="Vaal Street panel" bindings={bindings} onChange={onBindings}/>}
      <p className="muted">The box positions follow Exile-UI's PoE 2 layout and scale with the game window. Nothing is read while the panel is closed.</p>
    </section>
    <section>
      <h2>Flips</h2>
      <p>Press <b>Flip</b> on the panel for a second row: the currency, the price you buy at, the price you sell at and how many. It shows the profit, each and in total, and the return. <b>Buy order</b> and <b>Sell order</b> put the two orders in the panel boxes; right-click the game's boxes to type them in.</p>
      <dl className="vs-keys">
        <div><dt>Alt+R (panel open)</dt><dd>while you hold Alt and the game shows the market list, reads it once: every ratio becomes a chip</dd></div>
        <div><dt>Click a chip</dt><dd>uses it as the buy price</dd></div>
        <div><dt>Right-click a chip</dt><dd>uses it as the sell price</dd></div>
        <div><dt>⇄</dt><dd>flips the chips when the item is on the other side of the ratio</dd></div>
      </dl>
      <p className="muted">The trade log counts both legs: marking the currency side of each order shows the real profit of the flip in today's balance. For flips over hours and days, with volume and budget, use Market → Flip.</p>
      <MarketListSettings/>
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
