import {useEffect, useMemo, useState} from 'react';
import {formatPrice, parseOverview, priceRewards, RUNE_NAMES, REWARD_CATEGORIES, type OcrLine, type PriceBook, type PriceQuote, type RewardMatch} from '../shared/rewardPrices';
import {call, isTauri, read, subscribe, write} from './native';
import {ItemIcon} from './ui/components';
import './rewardPrices.css';

type Scan = {lines: OcrLine[]; width: number; height: number; millis: number; error: string | null};

const CACHE_KEY = 'reward-price-cache';
const FRESH_MS = 15 * 60_000;
const HIDE_AFTER_MS = 12_000;
/** With the panel watched, the overlay stays while the player decides; this only catches a missed close. */
const WATCH_BACKSTOP_MS = 120_000;
/** Panel title and button lines, watched together with the rewards so a tooltip over a few lines is not a close. */
const PANEL_ANCHOR = /remnant|inscribe|choose|select|reward|остат|выбер|наград/i;

let bookPromise: {at: number; promise: Promise<PriceBook>} | null = null;

/**
 * Prices for every category a reward window can show, from the local market server (poe.ninja
 * snapshots it caches). Kept for 15 minutes in memory; the last good set is saved, so the overlay
 * still prices things when the server is off.
 */
export function loadPriceBook(force = false): Promise<PriceBook> {
  if (!force && bookPromise && Date.now() - bookPromise.at < FRESH_MS) return bookPromise.promise;
  const promise = (async () => {
    const [conn, league] = await Promise.all([
      read<{host: string; token: string}>('connection', {host: 'http://127.0.0.1:4178', token: ''}),
      read<string>('league', 'Standard'),
    ]);
    const quotes: PriceQuote[] = [];
    let exaltedPerDivine: number | null = null;
    let received = 0, stale = false;
    await Promise.all(REWARD_CATEGORIES.map(async category => {
      try {
        const response = await fetch(conn.host + '/v1/overview?' + new URLSearchParams({league, type: category}), {
          headers: conn.token ? {Authorization: 'Bearer ' + conn.token} : {}, signal: AbortSignal.timeout(6000),
        });
        if (!response.ok) return;
        const body = await response.json() as {data: unknown; received: number; stale?: boolean};
        const parsed = parseOverview(body.data, category);
        quotes.push(...parsed.quotes);
        exaltedPerDivine ??= parsed.exaltedPerDivine;
        received = Math.max(received, Number(body.received) || 0);
        stale ||= body.stale === true;
      } catch {
        // One category missing is fine; the others still price.
      }
    }));
    if (quotes.length) {
      const book: PriceBook = {quotes, exaltedPerDivine, league, received, stale};
      void write(CACHE_KEY, book).catch(() => {});
      return book;
    }
    const saved = await read<PriceBook | null>(CACHE_KEY, null).catch(() => null);
    if (saved?.quotes?.length) return {...saved, stale: true};
    throw Error('No prices: the market server is off and nothing is saved yet. Turn it on in Settings.');
  })();
  bookPromise = {at: Date.now(), promise};
  promise.catch(() => {bookPromise = null;});
  return promise;
}

/** Example screen for the browser preview (`?rewards&demo=1`): a Runes of Aldur Remnant panel. */
const DEMO: Scan = {
  width: 1600, height: 900, millis: 240, error: null,
  lines: [
    {text: 'Remnant of the Ancients', x: 600, y: 210, w: 260, h: 22},
    {text: 'Inscribe', x: 690, y: 640, w: 90, h: 20},
    {text: 'Ancient Rune of Shatterlng', x: 560, y: 290, w: 260, h: 20},
    {text: '3x Perfect Flux', x: 560, y: 330, w: 150, h: 20},
    {text: 'Greater Rune of Leadershlp', x: 560, y: 370, w: 250, h: 20},
    {text: '20x Chaos 0rb', x: 560, y: 410, w: 140, h: 20},
    {text: 'Runic Alloy', x: 560, y: 450, w: 110, h: 20},
    {text: 'Requires Level 45', x: 560, y: 490, w: 170, h: 18},
  ],
};
const DEMO_BOOK: PriceBook = {
  league: 'Runes of Aldur', received: Date.now(), stale: false, exaltedPerDivine: 300,
  quotes: [
    {name: 'Ancient Rune of Shattering', divine: 2.4, category: 'Runes'},
    {name: 'Perfect Flux', divine: 0.35, category: 'Expedition'},
    {name: 'Greater Rune of Leadership', divine: 0.02, category: 'Runes'},
    {name: 'Chaos Orb', divine: 0.0042, category: 'Currency'},
  ],
};
/** Names recognised even without a market price, so they still get a tag (alloys are not traded on poe.ninja). */
const KNOWN_UNPRICED = ['Runic Alloy', 'Adaptive Alloy', 'Protective Alloy', 'Expansive Alloy', 'Swift Alloy', 'Cyclonic Alloy', 'Prismatic Alloy', 'Mystic Alloy', 'Sovereign Alloy'];

/**
 * Reward prices overlay (`?rewards`): a click-through window over the game client. Rust captures the
 * screen and OCRs it on the hotkey; this window matches the lines to items, prices them and draws a tag
 * beside each reward plus a summary sorted by value. Hides itself after a few seconds.
 */
export function RewardOverlay() {
  const demo = !isTauri() && new URLSearchParams(location.search).has('demo');
  const [scan, setScan] = useState<Scan | null>(demo ? DEMO : null);
  const [book, setBook] = useState<PriceBook | null>(demo ? DEMO_BOOK : null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (demo) return;
    const sub = subscribe<Scan>('rewards-scan', next => {
      setScan(next);
      setError('');
      loadPriceBook().then(setBook).catch(e => setError(e instanceof Error ? e.message : String(e)));
    });
    // Warm the price cache so the first press is quick.
    void loadPriceBook().then(setBook).catch(() => {});
    return () => {void sub.then(stop => stop());};
  }, [demo]);

  const matches: RewardMatch[] = useMemo(
    () => scan && book ? priceRewards(scan.lines, book, [...KNOWN_UNPRICED, ...RUNE_NAMES]) : [],
    [scan, book],
  );

  // With rewards on screen, Rust watches their lines and hides the overlay as soon as the panel closes
  // (a reward picked, Esc, walking away). The timer is only a backstop; without rewards it is short.
  const watching = matches.length > 0;
  useEffect(() => {
    if (!scan || demo || !isTauri()) return;
    if (watching) {
      const anchors = scan.lines.filter(line => PANEL_ANCHOR.test(line.text));
      const boxes = [...matches, ...anchors].map(box => [box.x, box.y, box.w, box.h] as const);
      void call('rewards_watch', {boxes}).catch(() => {});
    }
    const id = window.setTimeout(() => void call('rewards_hide').catch(() => {}), watching ? WATCH_BACKSTOP_MS : HIDE_AFTER_MS);
    return () => window.clearTimeout(id);
  }, [scan, demo, watching]);
  if (!scan) return null;
  // OCR boxes are physical pixels of the game client; the window covers exactly that area.
  const ratio = scan.width > 0 ? window.innerWidth / scan.width : 1;
  const best = matches.find(m => m.total !== null);
  const rate = book?.exaltedPerDivine ?? null;
  const message = scan.error ?? error;

  return <div className="rp">
    {matches.map((m, i) => <span key={i} className={'rp-tag' + (m === best ? ' rp-best' : '') + (m.total === null ? ' rp-none' : '')}
      style={{left: (m.x + m.w) * ratio + 6, top: (m.y + m.h / 2) * ratio}}>
      {m.total === null ? 'no price' : m.quantity > 1 && m.each !== null ? `${formatPrice(m.total, rate)} (${m.quantity}×${formatPrice(m.each, rate)})` : formatPrice(m.total, rate)}
    </span>)}
    <aside className="rp-summary" aria-label="Reward prices">
      <header><b>Reward prices</b><small>{book ? `${book.league}${book.stale ? ' · saved' : ''}` : 'loading…'}</small></header>
      {message ? <p className="rp-error">{message}</p>
        : !matches.length ? <p className="rp-error">No known rewards on screen</p>
          : <ol>{matches.slice(0, 10).map((m, i) => <li key={i} className={m === best ? 'rp-best-row' : ''}>
            <ItemIcon id={m.name} size={20} label count={m.quantity > 1 ? m.quantity : undefined} link={false}/>
            <b>{formatPrice(m.total, rate)}</b>
          </li>)}</ol>}
      {scan.millis ? <footer>{scan.millis} ms · <kbd>Ctrl+D</kbd> full check</footer> : null}
    </aside>
  </div>;
}
