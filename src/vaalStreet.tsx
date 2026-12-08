import {useEffect, useState} from 'react';
import {bookPrices, divineBalance, marketPricing, ratioNumber, tradesOfDay, type VsCurrency, type VsRates, type VsTrade} from '../shared/vaalStreet';
import {bookOfPayload, type MarketPayload} from './vaalStreetPanel';
import {GridPicture} from './vaalGrid';
import {RepriceCard} from './vaalReprice';
import {BalanceCharts, QuoteChart} from './vaalCharts';
import {CurrencyIcon, useCurrencyCatalog} from './currencyArt';
import {BarPinsPicker, ExchangeCalcStandalone} from './exchangeCalc';
import {HotkeyField, shortcutLabel, type Bindings} from './hotkeys';
import {call, isTauri, read, subscribe} from './native';
import {FlipIdeasList} from './vaalIdeas';
import {MARKET_LAST_KEY, useVsLog, useVsRates} from './vaalStreetData';
import {Card, EmptyState, ItemIcon, KeyList} from './ui/components';
import {UiIcon} from './ui/icons';

/** One side of a logged trade: amount, then the item's icon (the name read on screen, or the currency). */
function Side({amount, currency, item}: {amount: number; currency: VsCurrency | null; item?: string}) {
  const name = item ?? currency;
  return <span className="vs-side">
    <b className="ui-num">{amount}</b>{name ? <ItemIcon id={name} size={22}/> : <small>item</small>}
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
    <div className="ui-row">
      <span className={'ui-badge ' + (source === 'market' ? 'ui-badge-positive' : source === 'manual' ? 'ui-badge-warning' : '')}>
        {source === 'market' ? `Market${league ? ' · ' + league : ''}` : source === 'manual' ? 'Your rates' : 'No rates yet'}</span>
      {rates.chaosPerDivine && <span className="vs-rate ui-num"><ItemIcon id="divine" size={18}/> = {rates.chaosPerDivine} <ItemIcon id="chaos" size={18}/></span>}
      {rates.exaltedPerDivine && <span className="vs-rate ui-num"><ItemIcon id="divine" size={18}/> = {rates.exaltedPerDivine} <ItemIcon id="exalted" size={18}/></span>}
    </div>
    {problem && <p className="ui-notice ui-notice-warning">{problem}</p>}
    <form className="vs-rates-form" onSubmit={event => {event.preventDefault(); save();}}>
      <label>Chaos per Divine<input inputMode="decimal" value={shown.chaos} placeholder="e.g. 30" onChange={event => setDraft({...shown, chaos: event.target.value})}/></label>
      <label>Exalted per Divine<input inputMode="decimal" value={shown.exalted} placeholder="e.g. 150" onChange={event => setDraft({...shown, exalted: event.target.value})}/></label>
      <button disabled={!draft}>Save my rates</button>
    </form>
    <small>Used only when the market has no price, and for the trade log balance.</small>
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
    <div className="ui-stats">
      <div className="ui-stat"><small>Today · {today.length} trades</small><b className={day.balance > 0 ? 'ui-up' : day.balance < 0 ? 'ui-down' : ''}>{today.length ? fmt(day.balance) : '—'}</b></div>
      <div className="ui-stat"><small>7 days · {week.counted + week.skipped} trades</small><b className={week.balance > 0 ? 'ui-up' : week.balance < 0 ? 'ui-down' : ''}>{week.counted ? fmt(week.balance) : '—'}</b></div>
    </div>
    {log.length > 0 && <BalanceCharts log={log} rates={rates}/>}
    {recent.length === 0 && <EmptyState icon="vaal" title="No trades yet">Place an order through the panel in game and it shows up here.</EmptyState>}
    {recent.length > 0 && <table className="vs-log-table">
      <thead><tr><th>When</th><th>Received</th><th>Paid</th><th/></tr></thead>
      <tbody>
        {recent.map(trade => <tr key={trade.at + ':' + trade.want + ':' + trade.have}>
          <td>{new Date(trade.at).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'})}</td>
          <td><Side amount={trade.want} currency={trade.wantCurrency} item={trade.wantItem}/></td>
          <td><Side amount={trade.have} currency={trade.haveCurrency} item={trade.haveItem}/></td>
          <td><button type="button" className="ghost ui-icon-btn vs-remove" onClick={() => remove(trade)} title="Remove this trade from the log" aria-label="Remove this trade"><UiIcon name="close" size={15}/></button></td>
        </tr>)}
      </tbody>
    </table>}
    {log.length > 0 && <div className="actions"><button className="danger" onClick={() => {if (window.confirm('Clear the whole trade log?')) saveLog([]);}}>Clear the log</button></div>}
  </div>;
}


type MarketRead = MarketPayload & {at: number};

/** Whether Vaal Street reads from areas the player drew, and a way back to the built-in ones. */
function Calibration() {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let live = true;
    const load = () => void read<unknown>('vaal-street-calibration', null).then(value => {if (live) setSaved(!!value);}).catch(() => {});
    load();
    const sub = subscribe('vaal-street-calibrated', load);
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  const reset = () => void call('vaal_street_reset_calibration').then(() => setSaved(false)).catch(error => setProblem(String(error)));
  return <div className="vs-calibration">
    <p>
      <span className={'ui-badge ' + (saved ? 'ui-badge-positive' : 'ui-badge-warning')}>{saved ? 'Calibrated' : 'Not calibrated'}</span>{' '}
      {saved ? 'Alt+R reads the areas you drew.' : 'Alt+R guesses where the tables are from the window size. Calibrate once for reliable reads.'}
    </p>
    <ol className="vs-calibration-steps">
      <li>Open the Currency Exchange and the panel (its hotkey).</li>
      <li>Click <b>⌖</b> in the panel header.</li>
      <li>Hold <kbd className="ui-kbd">Alt</kbd> so the tables show and press <kbd className="ui-kbd">R</kbd>: the game picture freezes.</li>
      <li>Drag around both tables (titles included), then the two item names. The preview shows the rows it finds; Save.</li>
    </ol>
    {saved && isTauri() && <button type="button" className="ghost" onClick={reset}>Forget the calibration</button>}
    {problem && <p className="ui-notice ui-notice-warning">{problem}</p>}
  </div>;
}

/** The last Alt+R read: what the tables gave, and the raw words to check the reading. */
function LastMarketRead() {
  const {rates} = useVsRates();
  const [last, setLast] = useState<MarketRead | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () => void read<MarketRead | null>(MARKET_LAST_KEY, null).then(value => {if (live) {setLast(value); setCopied(false);}}).catch(() => {});
    load();
    const sub = subscribe('vaal-street-market', () => window.setTimeout(load, 300));
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  if (!last) return <p className="muted">Nothing read yet. Hold Alt over the exchange in game and press R with the panel open.</p>;
  const book = bookOfPayload(last);
  const prices = bookPrices(book, marketPricing(last.wantName, last.haveName, rates).itemSide);
  const rows = (list: typeof book.available, mark: string) => list.map(row => `${row.worse ? mark + ' ' : ''}${ratioNumber(row.want)} : ${ratioNumber(row.have)}${row.stock !== null ? `  ×${row.stock}` : ''}`).join('\n') || '—';
  return <details className="vs-depth-last" open={!!last.error || book.available.length + book.competing.length === 0}>
    <summary>Last read {new Date(last.at).toLocaleTimeString()} · {last.error ? 'error' : `${book.available.length} available, ${book.competing.length} competing`}
      {last.wantName || last.haveName ? ` · “${last.wantName || '?'}” ← “${last.haveName || '?'}”` : ''}
      {prices.spreadPct !== null ? ` · spread ${prices.spreadPct}%` : ''}{book.dropped ? ` · ${book.dropped} row(s) unreadable` : ''}</summary>
    {last.error && <p className="muted">{last.error}</p>}
    <div className="vs-depth-grid">
      {last.grid && <div><small>What the reader saw ({book.source === 'grid' ? 'grid' : 'grid gave less, words used'}{last.calibrated ? ', calibrated' : ', not calibrated'})</small><GridPicture grid={last.grid} maxWidth={240}/></div>}
      <div><small>Available trades</small><pre>{rows(book.available, '<')}</pre></div>
      <div><small>Competing trades</small><pre>{rows(book.competing, '>')}</pre></div>
    </div>
    {!last.grid && <small className="muted">Words read: {(last.words ?? []).map(word => word.text).join(' ') || '—'}</small>}
    <p><button type="button" onClick={() => void navigator.clipboard.writeText(JSON.stringify(last)).then(() => setCopied(true)).catch(() => {})}
      title="Every OCR pass with word positions: paste it in a bug report when the panel reads the tables wrong">{copied ? 'Copied' : 'Copy raw read'}</button></p>
  </details>;
}

/** Vaal Street: the panel beside the in-game Currency Exchange, flip ideas, trade log, rates, calculator. */
export function VaalStreetPage({bindings, onBindings}: {bindings: Bindings; onBindings: (next: Bindings) => void}) {
  useCurrencyCatalog();
  const key = bindings['vaal-street']?.key;
  const hotkey = key ? shortcutLabel(key) : 'Ctrl+Shift+X';
  return <div className="feature-tab vs-page">
    <ol className="ui-steps" aria-label="How to use Vaal Street">
      <li className="ui-step"><span className="ui-step-num">1</span><b>Open the exchange</b><small>Pick <i>I want</i> and <i>I have</i> in game</small></li>
      <li className="ui-step ui-step-live"><span className="ui-step-num">2</span><b>Press <kbd className="ui-kbd">{hotkey}</kbd></b><small>The panel opens beside the exchange</small></li>
      <li className="ui-step"><span className="ui-step-num">3</span><b>Hold <kbd className="ui-kbd">Alt</kbd> + <kbd className="ui-kbd">R</kbd></b><small>Reads sellers, buyers and the spread</small></li>
      <li className="ui-step"><span className="ui-step-num">4</span><b>Set order, right-click boxes</b><small>Numbers are typed in; the trade is logged</small></li>
    </ol>
    <Card title="Panel controls" help={<>
      <p>Hold Alt, press R: the game shows Available trades (people selling) and Competing trades (other buyers). The panel reads both once and suggests a flip: buy one step above the best buyer, sell one step under the cheapest seller.</p>
      <p>Set buy order (or Set sell order) puts the numbers in the panel; right-click the game's boxes to type them in. Selling needs the items swapped in the exchange first. Place order logs the trade and resets the panel to 0 : 0.</p>
      <p>Space is not used: the game rolls on it. Nothing is read while the panel is closed.</p>
    </>} actions={isTauri() ? <HotkeyField command="vaal-street" label="Panel hotkey" bindings={bindings} onChange={onBindings}/> : undefined}>
      <KeyList rows={[
        ['Left-click a box', 'Copy its number into the panel'],
        ['Right-click a box', "Type the panel's number into it"],
        ['Wheel on a number', '±1, Shift ±10'],
        ['Ratio', 'Click locks it; wheel adds a lot'],
        [<kbd key="alt" className="ui-kbd">Alt</kbd>, 'Hide the panel while held'],
        ['Inv', 'Inventory open? Switch if clicks miss'],
        ['⌖', 'Calibrate the reading areas'],
        ['⇄ on a market column', 'Turn its ratios round: 7 : 1 ⇄ 1 : 7'],
        ['Ideas', 'Open the flip ideas window'],
      ]}/>
      <h3>Last market read</h3>
      <LastMarketRead/>
    </Card>
    <Card title="Calibration" help={<p>The panel reads the market tables by finding their rows, the line between the Ratio and Stock columns, and the two titles in the area you drew. Draw it once; it follows the exchange when the inventory opens or closes.</p>}>
      <Calibration/>
    </Card>
    <Card title="Flip ideas" help={<p><b>Today</b>: prices that swing during the day with trades every hour; buy near the low, sell near the high. <b>This week</b>: steady risers, dips in a rising week, and fallers to sell. In game, click an idea in the Ideas window to fill the panel's flip row.</p>}>
      <div className="vsi vsi-embedded"><FlipIdeasList embedded/></div>
    </Card>
    <Card title="Trade log"><TradeLog/></Card>
    <Card title="Market history" sub="Best buyer and cheapest seller of each pair you read with Alt+R"><QuoteChart/></Card>
    <Card title="Quick reprice" sub="Lower the prices of your listed items, one after another" help={<>
      <p>Press the hotkey to turn reprice mode on: a small window stays up until you press it again. Right-click an item you listed: the game opens its price box with the price selected, and the window reads it and offers lower prices (the first one the drop you set, then 5% steps; the wheel adjusts your own). Click one: it is typed into the box and you confirm in the game. Go on to the next item.</p>
      <p>Nothing is clicked for you, and Enter is only sent when you turn on Confirm with Enter. While the mode is on, every right-click in the game reads the selected text, so turn it off when you are done.</p>
    </>} actions={isTauri() ? <HotkeyField command="reprice" label="Reprice hotkey" bindings={bindings} onChange={onBindings}/> : undefined}>
      <RepriceCard/>
    </Card>
    <Card title="Rates"><RatesSettings/></Card>
    <Card title="Exchange calculator" sub="Get the whole-number ratio to post for a stack and price"
      help={<p>The same calculator opens from a price on the market ticker in the bars.</p>}>
      <ExchangeCalcStandalone/>
    </Card>
    <Card title="Ticker slots"><BarPinsPicker/></Card>
  </div>;
}
