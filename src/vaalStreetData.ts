import {useEffect, useState} from 'react';
import {ratesFromExalted, type VsRates, type VsTrade} from '../shared/vaalStreet';
import {resolveInitialLeague} from './leagueState';
import {broadcast, read, subscribe, write} from './native';

export const VS_LOG_KEY = 'vaal-street-log';
export const VS_RATES_KEY = 'vaal-street-rates';
export const VS_LOG_EVENT = 'vaal-street-log-changed';
export const VS_RATES_EVENT = 'vaal-street-rates-changed';
/** Last Alt+R read (lines and error), shown on the Vaal Street tab. */
export const DEPTH_LAST_KEY = 'vaal-street-depth-last';

/** Why the market service did not answer, in words the player can act on. */
export function marketProblem(error: unknown, ratesBelow = true): string {
  const text = String(error);
  if (/HTTP 404/.test(text)) return 'The market service is an older version without this data. Restart Exile Desk (or rebuild) so it updates.';
  if (/HTTP 401|HTTP 403/.test(text)) return 'The market service refused the request. Check the connection token in Settings.';
  if (/HTTP \d+/.test(text)) return `The market service answered with an error (${text.match(/HTTP \d+/)?.[0]}).`;
  if (/abort|timeout/i.test(text)) return 'The market service did not answer in time. It may still be loading the archive.';
  return 'The market service is not running. Turn it on on the Market tab' + (ratesBelow ? ', or type the rates below.' : '.');
}

/** GET from the local market service with the saved host and token; throws "HTTP nnn" on errors. */
export async function marketGet<T>(path: string, params: Record<string, string> = {}): Promise<{body: T; league: string}> {
  const conn = await read<{host: string; token: string}>('connection', {host: 'http://127.0.0.1:4178', token: ''});
  const league = (await resolveInitialLeague(conn.host, conn.token)).active;
  const res = await fetch(conn.host + path + '?' + new URLSearchParams({league, ...params}), {
    headers: conn.token ? {Authorization: 'Bearer ' + conn.token} : {},
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw Error('HTTP ' + res.status);
  return {body: await res.json() as T, league};
}

export type VsRatesState = {
  rates: VsRates;
  source: 'market' | 'manual' | 'none';
  league: string;
  problem: string;
  manual: VsRates;
  saveManual: (next: VsRates) => void;
};

/**
 * Chaos / Exalted per Divine: the market ticker when the service answers, otherwise what the player
 * typed. A missing market never blocks the panel (that was why Vaal Street showed nothing before).
 */
export function useVsRates(): VsRatesState {
  const [market, setMarket] = useState<VsRates | null>(null);
  const [manual, setManual] = useState<VsRates>({chaosPerDivine: null, exaltedPerDivine: null});
  const [league, setLeague] = useState('');
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let live = true;
    const loadManual = () => void read<VsRates | null>(VS_RATES_KEY, null).then(saved => {
      if (live && saved) setManual(saved);
    }).catch(() => {});
    const loadMarket = () => void marketGet<{rates?: {chaos: number | null; divine: number | null}; items?: {id: string; priceEx: number}[]}>('/v1/market/bar')
      .then(({body, league: used}) => {
        if (!live) return;
        const chaos = body.rates?.chaos ?? body.items?.find(item => item.id === 'chaos')?.priceEx ?? null;
        const divine = body.rates?.divine ?? body.items?.find(item => item.id === 'divine')?.priceEx ?? null;
        const rates = ratesFromExalted(chaos, divine);
        setLeague(used);
        if (rates.chaosPerDivine || rates.exaltedPerDivine) {
          setMarket(rates);
          setProblem('');
        } else {
          setMarket(null);
          setProblem(`No Chaos / Divine prices for ${used} yet. Load the GGG archive on the Market tab, or type the rates below.`);
        }
      })
      .catch(error => {
        if (!live) return;
        setMarket(null);
        setProblem(marketProblem(error));
      });
    loadManual();
    loadMarket();
    const subs = [subscribe(VS_RATES_EVENT, loadManual), subscribe('league-changed', loadMarket), subscribe('vaal-street-open', loadMarket)];
    return () => {live = false; subs.forEach(sub => void sub.then(stop => stop()));};
  }, []);

  const pick = (key: keyof VsRates) => market?.[key] ?? manual[key];
  const rates: VsRates = {chaosPerDivine: pick('chaosPerDivine'), exaltedPerDivine: pick('exaltedPerDivine')};
  const source = market ? 'market' : manual.chaosPerDivine || manual.exaltedPerDivine ? 'manual' : 'none';
  const saveManual = (next: VsRates) => {
    setManual(next);
    void write(VS_RATES_KEY, next).then(() => broadcast(VS_RATES_EVENT)).catch(() => {});
  };
  return {rates, source, league, problem, manual, saveManual};
}

/** The trade log, shared by the in-game panel and the Vaal Street tab. */
export function useVsLog(): [VsTrade[], (next: VsTrade[]) => void] {
  const [log, setLog] = useState<VsTrade[]>([]);
  useEffect(() => {
    let live = true;
    const load = () => void read<VsTrade[]>(VS_LOG_KEY, []).then(saved => {
      if (live) setLog(Array.isArray(saved) ? saved : []);
    }).catch(() => {});
    load();
    const sub = subscribe(VS_LOG_EVENT, load);
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  const save = (next: VsTrade[]) => {
    setLog(next);
    void write(VS_LOG_KEY, next).then(() => broadcast(VS_LOG_EVENT)).catch(() => {});
  };
  return [log, save];
}
