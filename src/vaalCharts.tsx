import {useEffect, useState} from 'react';
import {dailyBalances, dayBalanceSeries, ratioNumber, type QuotePoint, type VsRates, type VsTrade} from '../shared/vaalStreet';
import {read, subscribe} from './native';
import './vaalCharts.css';

export const QUOTES_KEY = 'vaal-street-quotes';
export const QUOTES_EVENT = 'vaal-street-quotes-changed';

const W = 320;
const H = 110;
const PAD = 22;
const signed = (value: number) => `${value > 0 ? '+' : ''}${Math.round(value * 100) / 100}`;

/** The running balance through today and each of the last seven days, in Divine (Exile-UI's day and week graphs). */
export function BalanceCharts({log, rates}: {log: VsTrade[]; rates: VsRates}) {
  const now = Date.now();
  const series = dayBalanceSeries(log, rates, now);
  const week = dailyBalances(log, rates, now);
  const start = new Date(new Date(now).setHours(0, 0, 0, 0)).getTime();
  const x = (at: number) => PAD + ((at - start) / 86_400_000) * (W - PAD - 4);
  const values = [0, ...series.map(point => point.balance)];
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  const span = hi - lo || 1;
  const y = (value: number) => 6 + (1 - (value - lo) / span) * (H - 24);
  const path = series.length
    ? `M ${x(start)} ${y(0)} ` + series.map(point => `L ${x(point.at)} ${y(point.balance)}`).join(' ') + ` L ${x(Math.min(now, start + 86_400_000))} ${y(series.at(-1)!.balance)}`
    : '';
  const weekMax = Math.max(0.01, ...week.map(day => Math.abs(day.balance)));
  const barW = (W - PAD - 4) / week.length;
  const mid = H / 2 - 6;
  return <div className="vsc-charts">
    <figure>
      <figcaption>Today</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Divine balance through today">
        <line x1={PAD} x2={W - 4} y1={y(0)} y2={y(0)} className="vsc-zero"/>
        {[0, 6, 12, 18, 24].map(hour => <text key={hour} x={x(start + hour * 3_600_000)} y={H - 4} className="vsc-tick vsc-mid">{hour}h</text>)}
        {series.length > 0 && <>
          <text x={2} y={y(hi) + 4} className="vsc-tick">{signed(hi)}</text>
          {lo < 0 && <text x={2} y={y(lo)} className="vsc-tick">{signed(lo)}</text>}
        </>}
        {path ? <path d={path} className={(series.at(-1)?.balance ?? 0) >= 0 ? 'vsc-up' : 'vsc-down'}/> : <text x={W / 2} y={H / 2} className="vsc-empty">No trades today</text>}
      </svg>
    </figure>
    <figure>
      <figcaption>Last 7 days</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Divine balance of each of the last seven days">
        <line x1={PAD} x2={W - 4} y1={mid} y2={mid} className="vsc-zero"/>
        {week.map((day, index) => {
          const height = (Math.abs(day.balance) / weekMax) * (H / 2 - 14);
          return <g key={day.day}>
            <rect x={PAD + index * barW + 3} y={day.balance >= 0 ? mid - height : mid} width={barW - 6} height={Math.max(1, height)} className={day.balance >= 0 ? 'vsc-bar-up' : 'vsc-bar-down'}>
              <title>{new Date(day.day).toLocaleDateString()}: {signed(day.balance)} div · {day.trades} trades</title>
            </rect>
            <text x={PAD + index * barW + barW / 2} y={H - 4} className="vsc-tick vsc-mid">{new Date(day.day).toLocaleDateString(undefined, {weekday: 'short'})}</text>
          </g>;
        })}
      </svg>
    </figure>
  </div>;
}

/** The best buyer and the cheapest seller of a pair over its Alt+R reads. */
export function QuoteChart() {
  const [log, setLog] = useState<QuotePoint[]>([]);
  const [pair, setPair] = useState('');
  useEffect(() => {
    let live = true;
    const load = () => void read<QuotePoint[]>(QUOTES_KEY, []).then(value => {if (live) setLog(Array.isArray(value) ? value : []);}).catch(() => {});
    load();
    const sub = subscribe(QUOTES_EVENT, load);
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  const pairs = [...new Set(log.map(point => `${point.item} | ${point.unit}`))];
  const chosen = pair && pairs.includes(pair) ? pair : pairs.at(-1) ?? '';
  const points = log.filter(point => `${point.item} | ${point.unit}` === chosen);
  if (!pairs.length) return <p className="muted">Each Alt+R read is kept here: the best buyer and the cheapest seller of the pair, over time.</p>;
  const [from, to] = [points[0]?.at ?? 0, points.at(-1)?.at ?? 1];
  const prices = points.flatMap(point => [point.bid, point.ask]).filter((value): value is number => value !== null);
  const [lo, hi] = [Math.min(...prices), Math.max(...prices)];
  const span = hi - lo || hi * 0.1 || 1;
  const x = (at: number) => PAD + (to > from ? (at - from) / (to - from) : 0.5) * (W - PAD - 4);
  const y = (value: number) => 6 + (1 - (value - (lo - span * 0.1)) / (span * 1.2)) * (H - 24);
  const line = (key: 'bid' | 'ask') => points.filter(point => point[key] !== null).map((point, index) => `${index ? 'L' : 'M'} ${x(point.at)} ${y(point[key]!)}`).join(' ');
  const [item, unit] = chosen.split(' | ');
  const when = (at: number) => new Date(at).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});
  return <div className="vsc-quotes">
    <label>Pair <select value={chosen} onChange={event => setPair(event.target.value)}>
      {pairs.map(option => <option key={option} value={option}>{option.replace(' | ', ' in ')}</option>)}
    </select></label>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Price of ${item} in ${unit} over the reads`}>
      <text x={2} y={y(hi) + 4} className="vsc-tick">{ratioNumber(hi)}</text>
      <text x={2} y={y(lo) + 4} className="vsc-tick">{ratioNumber(lo)}</text>
      <path d={line('ask')} className="vsc-ask"/>
      <path d={line('bid')} className="vsc-bid"/>
      {points.map(point => <g key={point.at}>
        {point.ask !== null && <circle cx={x(point.at)} cy={y(point.ask)} r={2} className="vsc-ask-dot"><title>{when(point.at)}: sellers from {ratioNumber(point.ask)}</title></circle>}
        {point.bid !== null && <circle cx={x(point.at)} cy={y(point.bid)} r={2} className="vsc-bid-dot"><title>{when(point.at)}: buyers up to {ratioNumber(point.bid)}</title></circle>}
      </g>)}
      <text x={PAD} y={H - 4} className="vsc-tick">{when(from)}</text>
      <text x={W - 4} y={H - 4} className="vsc-tick vsc-end">{when(to)}</text>
    </svg>
    <small className="muted"><span className="vsc-key vsc-key-ask"/>cheapest seller · <span className="vsc-key vsc-key-bid"/>best buyer · {unit} per {item} · {points.length} reads</small>
  </div>;
}
