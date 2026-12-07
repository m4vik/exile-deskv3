import {investmentDay, investmentDays, investmentQuotes, leagueLaunch, type InvestmentQuote, type InvestmentTimeline} from '../shared/investments.ts';
import { DatabaseSync } from 'node:sqlite';
import type {Market,MarketLiquidity,Pair,Point} from '../shared/market.ts';
export type Digest={next_change_id:number;markets:{league:string;market_pair:string[];volume_traded:Record<string,number>}[]};
export class Archive {
  db:DatabaseSync;
  constructor(path:string){
    this.db=new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS hours(hour INTEGER PRIMARY KEY,received INTEGER,next INTEGER);
      CREATE TABLE IF NOT EXISTS pairs(league TEXT,base TEXT,quote TEXT,hour INTEGER,a REAL,b REAL,PRIMARY KEY(league,base,quote,hour));
      CREATE INDEX IF NOT EXISTS by_hour ON pairs(league,hour);
      CREATE TABLE IF NOT EXISTS cache(url TEXT PRIMARY KEY,etag TEXT,json TEXT,fetched INTEGER);`);
  }
  ingest(hour:number,data:Digest,received:number){
    if(!Number.isSafeInteger(data.next_change_id)||data.next_change_id<hour||!Array.isArray(data.markets))throw Error('Invalid response from GGG');
    if(data.next_change_id===hour)return false;
    const insert=this.db.prepare('INSERT OR REPLACE INTO pairs VALUES(?,?,?,?,?,?)');
    this.db.exec('BEGIN');
    try {
      for(const row of data.markets){
        const [base,quote]=row.market_pair;
        const a=row.volume_traded[base], b=row.volume_traded[quote];
        if(typeof base!=='string'||typeof quote!=='string'||typeof row.league!=='string'||![a,b].every(Number.isFinite))throw Error('Invalid market entry from GGG');
        if(a>0 && b>0)insert.run(row.league,base,quote,hour,a,b);
      }
      this.db.prepare('INSERT OR REPLACE INTO hours VALUES(?,?,?)').run(hour,received,data.next_change_id);
      this.db.exec('COMMIT');return true;
    } catch(e){this.db.exec('ROLLBACK');throw e}
  }
  leagues(){return this.db.prepare('SELECT league FROM pairs GROUP BY league ORDER BY MAX(hour) DESC, league').all().map(r=>String(r.league))}
  investments(league:string, launch:number) {
    const divine = 'CurrencyModValues';
    const day = 86400;
    const latest = Number(this.db.prepare('SELECT MAX(hour) AS h FROM pairs WHERE league=?').get(league)?.h ?? 0);
    const latestStart = latest - day + 3600;
    const dayRates = (from:number, to:number) => this.db.prepare(`
      WITH sampled AS (
        SELECT *, (base=? OR base GLOB ?) AS baseDivine, (quote=? OR quote GLOB ?) AS quoteDivine
        FROM pairs WHERE league=? AND hour>=? AND hour<?
      )
      SELECT CASE WHEN baseDivine THEN quote ELSE base END AS item,
        SUM(CASE WHEN baseDivine THEN a ELSE b END) AS divine,
        SUM(CASE WHEN baseDivine THEN b ELSE a END) AS units,
        COUNT(DISTINCT hour) AS samples
      FROM sampled WHERE baseDivine != quoteDivine
      GROUP BY item HAVING samples>=3 AND units>0 AND divine>0
    `).all(divine, '*/' + divine, divine, '*/' + divine, league, from, to) as unknown as
      {item:string; divine:number; units:number; samples:number}[];
    const rows = latestStart < launch + day ? [] : (() => {
      const current = new Map(dayRates(latestStart, latest + 3600).map(row => [row.item,row]));
      return dayRates(launch, launch + day).flatMap(first => {
        const last = current.get(first.item);
        if (!last) return [];
        const start = first.divine / first.units;
        const end = last.divine / last.units;
        return [{item:first.item,start,end,changePct:(end/start-1)*100,volume:last.units,
          startSamples:first.samples,endSamples:last.samples}];
      }).sort((a,b)=>b.changePct-a.changePct);
    })();
    return {league, launch, latest, rows};
  }
  investmentTimeline(league: string, currency: InvestmentQuote): InvestmentTimeline {
    const first = Number(this.db.prepare('SELECT MIN(hour) AS first FROM pairs WHERE league=?').get(league)?.first ?? 0);
    const launch = leagueLaunch(league);
    const start = launch ?? (first || null);
    const anchor = launch ? 'launch' : 'archive';
    if (start === null) return {league, start, anchor, days: [], rows: []};

    const quoteId = investmentQuotes[currency];
    const slots = investmentDays.map(() => '?').join(',');
    const sample = `
      SELECT *, CAST((hour - ?) / ${investmentDay} AS INTEGER) + 1 AS day
      FROM pairs WHERE league=? AND hour>=? AND hour<?
    `;
    const params = [start, league, start, start + investmentDays.at(-1)! * investmentDay];
    const days = this.db.prepare(`
      WITH sampled AS (${sample})
      SELECT day, COUNT(DISTINCT hour) AS hours FROM sampled WHERE day IN (${slots}) GROUP BY day
    `).all(...params, ...investmentDays) as unknown as InvestmentTimeline['days'];
    const values = this.db.prepare(`
      WITH sampled AS (${sample}),
      quoted AS (
        SELECT *, (base=? OR base GLOB ?) AS baseQuote, (quote=? OR quote GLOB ?) AS quoteQuote
        FROM sampled WHERE day IN (${slots})
      )
      SELECT CASE WHEN baseQuote THEN quote ELSE base END AS item, day,
        SUM(CASE WHEN baseQuote THEN a ELSE b END) AS turnover,
        SUM(CASE WHEN baseQuote THEN b ELSE a END) AS units,
        COUNT(DISTINCT hour) AS hours
      FROM quoted WHERE baseQuote != quoteQuote
      GROUP BY item,day HAVING units>0 AND turnover>0 ORDER BY item,day
    `).all(...params, quoteId, '*/' + quoteId, quoteId, '*/' + quoteId, ...investmentDays) as unknown as
      {item: string; day: number; turnover: number; units: number; hours: number}[];
    const rows = new Map<string, InvestmentTimeline['rows'][number]>();
    for (const {item, day, turnover, units, hours} of values) {
      const row = rows.get(item) ?? {item, points: []};
      row.points.push({day, price: turnover / units, turnover, units, hours});
      rows.set(item, row);
    }
    return {league, start, anchor, days, rows: [...rows.values()]};
  }

  market(league:string,base?:string,quote?:string):Market {
    const latest=Number(this.db.prepare('SELECT MAX(hour) AS h FROM pairs WHERE league=?').get(league)?.h??0);
    const pairs=this.db.prepare(`SELECT p.base,p.quote,p.hour,p.a AS baseVolume,p.b AS quoteVolume,p.b/p.a AS rate,
      COALESCE(old.a,reversed.b) AS previousBaseVolume, COALESCE(old.b,reversed.a) AS previousQuoteVolume,
      COALESCE(old.b/old.a,reversed.a/reversed.b) AS previousRate FROM pairs p
      LEFT JOIN pairs old ON old.league=p.league AND old.base=p.base AND old.quote=p.quote AND old.hour=p.hour-3600
      LEFT JOIN pairs reversed ON reversed.league=p.league AND reversed.base=p.quote AND reversed.quote=p.base AND reversed.hour=p.hour-3600
      WHERE p.league=? AND p.hour=? ORDER BY p.base,p.quote`).all(league,latest) as unknown as Pair[];
    const points=base && quote?this.db.prepare(`SELECT base,quote,hour,a AS baseVolume,b AS quoteVolume,b/a AS rate,received FROM pairs JOIN hours USING(hour)
      WHERE league=? AND ((base=? AND quote=?) OR (base=? AND quote=?)) AND hour>? ORDER BY hour`).all(league,base,quote,quote,base,latest-86400) as unknown as Point[]:[];
    return {league,source:'GGG Currency Exchange',pairs,latest,points:points.map(p=>p.base===base?p:{...p,base:base!,quote:quote!,rate:1/p.rate,baseVolume:p.quoteVolume,quoteVolume:p.baseVolume})};
  }

  /** Hourly units and currency amount of every item traded against `quote` in the last `hours`. */
  flipSeries(league: string, currency: InvestmentQuote, hours = 168): {latest: number; series: {item: string; points: {hour: number; units: number; amount: number}[]}[]} {
    const latest = Number(this.db.prepare('SELECT MAX(hour) AS h FROM pairs WHERE league=?').get(league)?.h ?? 0);
    if (!latest) return {latest, series: []};
    const quoteId = investmentQuotes[currency];
    const rows = this.db.prepare(`
      WITH quoted AS (
        SELECT base,quote,hour,a,b,(base=? OR base GLOB ?) AS baseQuote,(quote=? OR quote GLOB ?) AS quoteQuote
        FROM pairs WHERE league=? AND hour>?
      ), paired AS (
        SELECT CASE WHEN baseQuote THEN quote ELSE base END AS item, hour,
          CASE WHEN baseQuote THEN a ELSE b END AS amount,
          CASE WHEN baseQuote THEN b ELSE a END AS units,
          ROW_NUMBER() OVER (PARTITION BY CASE WHEN baseQuote THEN quote ELSE base END, hour
            ORDER BY CASE WHEN baseQuote THEN a ELSE b END DESC, baseQuote) AS rank
        FROM quoted WHERE baseQuote != quoteQuote
      )
      SELECT item,hour,units,amount FROM paired WHERE rank=1 ORDER BY item,hour
    `).all(quoteId, '*/' + quoteId, quoteId, '*/' + quoteId, league, latest - hours * 3600) as unknown as
      {item: string; hour: number; units: number; amount: number}[];
    const series = new Map<string, {hour: number; units: number; amount: number}[]>();
    for (const row of rows) {
      const points = series.get(row.item) ?? [];
      points.push({hour: Number(row.hour), units: Number(row.units), amount: Number(row.amount)});
      series.set(row.item, points);
    }
    return {latest, series: [...series].map(([item, points]) => ({item, points}))};
  }

  marketLiquidity(league: string, currency: InvestmentQuote, end?: number): MarketLiquidity {
    const latest = end ?? Number(this.db.prepare('SELECT MAX(hour) AS h FROM pairs WHERE league=?').get(league)?.h ?? 0);
    if (!latest) return {league, latest, snapshotHours: 0, rows: []};
    const earliest = latest - investmentDay;
    const snapshotHours = Number(this.db.prepare('SELECT COUNT(*) AS n FROM hours WHERE hour>? AND hour<=?').get(earliest, latest)?.n ?? 0);
    const quoteId = investmentQuotes[currency];
    const observations = this.db.prepare(`
      WITH quoted AS (
        SELECT base,quote,hour,a,b,(base=? OR base GLOB ?) AS baseQuote,(quote=? OR quote GLOB ?) AS quoteQuote
        FROM pairs WHERE league=? AND hour>? AND hour<=?
      ), paired AS (
        SELECT CASE WHEN baseQuote THEN quote ELSE base END AS item, hour,
          CASE WHEN baseQuote THEN a ELSE b END AS amount,
          CASE WHEN baseQuote THEN b ELSE a END AS units,
          ROW_NUMBER() OVER (PARTITION BY CASE WHEN baseQuote THEN quote ELSE base END, hour
            ORDER BY CASE WHEN baseQuote THEN a ELSE b END DESC, baseQuote) AS rank
        FROM quoted WHERE baseQuote != quoteQuote
      )
      SELECT item,SUM(amount) AS turnover,COUNT(*) AS activeHours,
        SUM(amount) FILTER (WHERE hour < ?) AS priorTurnover,
        SUM(units) FILTER (WHERE hour < ?) AS priorUnits,
        COUNT(*) FILTER (WHERE hour < ?) AS priorHours
      FROM paired WHERE rank=1 GROUP BY item
    `).all(quoteId, '*/' + quoteId, quoteId, '*/' + quoteId, league, earliest, latest, latest, latest, latest);
    const rows: MarketLiquidity['rows'] = observations.map(({item, turnover, activeHours, priorTurnover, priorUnits, priorHours}) => ({
      item: String(item), turnover: Number(turnover), activeHours: Number(activeHours),
      ...(priorHours ? {priorTurnover: Number(priorTurnover), priorUnits: Number(priorUnits), priorHours: Number(priorHours)} : {}),
    }));
    return {league, latest, snapshotHours, rows};
  }
}
