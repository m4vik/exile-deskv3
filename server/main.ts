import {historicalStarts, investmentHistoryQueue, investmentQuotes, type InvestmentQuote, type MarketServerStatus} from '../shared/investments.ts';
import defaultLeagues from '../shared/trade2Leagues.json' with {type: 'json'};
import {pickActiveLeague, summarizeTradeListings, TradeRateLimiter, type TradeListing} from '../shared/tradeRateLimit.ts';
import Fastify from 'fastify';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {timingSafeEqual} from 'node:crypto';
import {Archive,type Digest} from './store.ts';
import {BAR_TARGETS,cleanBarPins,exchangeCatalog,marketBarFromPairs,pinnedBarItems,ratesFromItems,type BarItem} from '../shared/marketBar.ts';
import {archiveDays,rankLongIdeas,rankShortIdeas,type FlipIdeas} from '../shared/flipIdeas.ts';
import {parsePoe2dbItem,poe2dbUrl,type ItemInfo} from '../shared/itemInfo.ts';
const root=process.env.DATA_DIR??'market-data'; mkdirSync(root,{recursive:true});
// Per-request info logging wrote a line to market.log for every UI poll; keep warnings only.
const store=new Archive(join(root,'market.sqlite'));const api=Fastify({logger:{level:process.env.MARKET_LOG_LEVEL??'warn'}});
const host=process.env.HOST??'127.0.0.1',token=process.env.MARKET_TOKEN;
if(!['127.0.0.1','localhost','::1'].includes(host)&&!token)throw Error('MARKET_TOKEN is required for a network-facing server');
api.addHook('onRequest',async(req,reply)=>{
  const origin=req.headers.origin;
  if(origin && ['http://tauri.localhost','https://tauri.localhost','tauri://localhost','http://localhost:1420','http://127.0.0.1:1420','http://localhost:3000','http://127.0.0.1:3000',...(process.env.MARKET_DEV_ORIGINS?.split(',')??[])].includes(origin)){
    reply.header('Access-Control-Allow-Origin',origin).header('Vary','Origin').header('Access-Control-Allow-Headers','Authorization,Content-Type').header('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  }
  if(req.method==='OPTIONS')return reply.code(204).send();
  if(token){const actual=Buffer.from(req.headers.authorization??''),expected=Buffer.from('Bearer '+token);
    if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return reply.code(401).send({error:'Server access key required'});}
});
api.options('/*',async()=>{});
const blockedUntil=new Map<string,number>();
const USER_AGENT=process.env.MARKET_AGENT??'ExileDesk/1.0 personal market cache';
const tradeLimiter=new TradeRateLimiter(1100);
const priceCheckCache=new Map<string,{received:number;body:unknown}>();

function isValidLeagueName(name:unknown):name is string{
  return typeof name==='string'&&name.trim().length>0&&name.trim().length<=80&&!/[\/\\<>]/.test(name)&&name.trim()!=='.'&&name.trim()!=='..';
}

async function upstream(url:string,etag?:string,init?:RequestInit){
  const site=new URL(url).origin;
  if((blockedUntil.get(site)??0)>Date.now())throw Error('The source is temporarily rate-limiting requests');
  const res=await fetch(url,{...init,headers:{'User-Agent':USER_AGENT,...(etag?{'If-None-Match':etag}:{}),...(init?.headers??{})},signal:AbortSignal.timeout(20000)});
  if(res.status===429){const retry=res.headers.get('retry-after')??'300';const end=/^\d+$/.test(retry)?Date.now()+Number(retry)*1000:Date.parse(retry);blockedUntil.set(site,Number.isFinite(end)?end:Date.now()+300000);}
  if(res.status!==304&&!res.ok)throw Error('Source: HTTP '+res.status);return res;
}
// GGG hourly archive: ~80 KB gzip / ~1.4 MB JSON per hour, ~35 ms to ingest. Requests are made one
// at a time with a pause between them so the server never bursts while the game is running.
const ARCHIVE = 'https://web.poecdn.com/api/currency-exchange/poe2/';
const archiveGapMs = Number(process.env.MARKET_ARCHIVE_GAP_MS ?? 3000);
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms).unref());
// Ordered so every day of every tracked league gets 3 samples first (see investmentHistoryQueue).
const checkpointHours = investmentHistoryQueue(historicalStarts);
const hourSaved = store.db.prepare('SELECT 1 FROM hours WHERE hour=?');
/** Hours GGG answered for but has not published yet (next_change_id === hour). Retried next session. */
const unpublished = new Set<number>();
const latestClosedHour = () => (Math.floor(Date.now() / 3600000) - 1) * 3600;

async function downloadHour(hour: number) {
  const res = await upstream(ARCHIVE + hour);
  if (!store.ingest(hour, await res.json() as Digest, Math.floor(Date.now() / 1000))) unpublished.add(hour);
  await pause(archiveGapMs);
}
const missingCheckpoints = (latest: number) =>
  checkpointHours.filter(hour => hour <= latest && !unpublished.has(hour) && !hourSaved.get(hour));

const historyState: MarketServerStatus['history'] = {total: 0, saved: 0, running: false};
function refreshHistoryState() {
  const due = checkpointHours.filter(hour => hour <= latestClosedHour());
  historyState.total = due.length;
  historyState.saved = due.filter(hour => hourSaved.get(hour)).length;
}

/** Fills the launch checkpoints of past/current leagues in the background, one paced request at a time. */
async function syncHistory() {
  if (historyState.running) return;
  historyState.running = true;
  try {
    for (;;) {
      const next = missingCheckpoints(latestClosedHour())[0];
      if (next === undefined) break;
      try {
        await downloadHour(next);
        historyState.error = undefined;
      } catch (e) {
        historyState.error = String(e);
        api.log.warn('history ' + next + ': ' + String(e));
        const blocked = Math.max(0, ...[...blockedUntil.values()].map(until => until - Date.now()));
        await pause(Math.max(60_000, blocked));
      }
      refreshHistoryState();
    }
  } finally {
    historyState.running = false;
    refreshHistoryState();
  }
}

let syncing=false;
async function sync(){
  if(syncing)return;syncing=true;
  try{
    const latest=latestClosedHour();
    for(let h=latest;h>latest-86400;h-=3600){
      if(hourSaved.get(h)||unpublished.has(h))continue;
      await downloadHour(h);
    }
  }catch(e){api.log.warn(String(e))}finally{syncing=false;refreshHistoryState()}
  void syncHistory();
}

async function cachedJson(url:string,ttlMs:number,sourceName:string){
  const old=store.db.prepare('SELECT * FROM cache WHERE url=?').get(url);
  if(old && Date.now()-Number(old.fetched)<ttlMs){
    return {source:sourceName,received:Number(old.fetched),stale:false,data:JSON.parse(String(old.json))};
  }
  try{
    const res=await upstream(url,old?.etag as string|undefined);
    const data=res.status===304&&old?JSON.parse(String(old.json)):await res.json();
    const received=Date.now();
    store.db.prepare('INSERT OR REPLACE INTO cache VALUES(?,?,?,?)').run(url,res.headers.get('etag')??String(old?.etag??''),JSON.stringify(data),received);
    return {source:sourceName,received,stale:false,data};
  }catch(e){
    if(old)return {source:sourceName,received:Number(old.fetched),stale:true,data:JSON.parse(String(old.json))};
    throw e;
  }
}

async function resolveLiveLeagues(){
  const merged:string[]=[];
  let source='archive';
  let received=Date.now();
  try{
    const scout=await cachedJson('https://api.poe2scout.com/api/leagues',1800_000,'poe2scout');
    const items=Array.isArray(scout.data)?scout.data:Array.isArray((scout.data as {leagues?:unknown[]})?.leagues)?(scout.data as {leagues:unknown[]}).leagues:[];
    for(const row of items){
      const val=typeof row==='string'?row:String((row as {value?:string;id?:string;name?:string})?.value??(row as {id?:string})?.id??(row as {name?:string})?.name??'').trim();
      if(val)merged.push(val);
    }
    if(merged.length){source=scout.source;received=scout.received;}
  }catch{
    // Fall back to GGG trade2 leagues or local archive
  }
  if(!merged.length){
    try{
      const ggg=await cachedJson('https://www.pathofexile.com/api/trade2/data/leagues',1800_000,'GGG trade2');
      const rows=Array.isArray((ggg.data as {result?:unknown[]})?.result)?(ggg.data as {result:unknown[]}).result:[];
      for(const row of rows){
        const r=row as {id?:string;realm?:string};
        if(r.id&&(!r.realm||r.realm==='poe2'))merged.push(r.id.trim());
      }
      if(merged.length){source=ggg.source;received=ggg.received;}
    }catch{
      // Fall back to archive/defaults below
    }
  }
  for(const l of store.leagues())merged.push(l);
  for(const l of defaultLeagues.leagues)merged.push(l);
  const leagues=[...new Set(merged.filter(Boolean))];
  const active=pickActiveLeague(leagues,'Standard');
  return {active,leagues,source,received};
}

api.get('/v1/leagues',async()=>store.leagues());
api.get('/v1/status',async():Promise<MarketServerStatus>=>{
  refreshHistoryState();
  return {latest:Number(store.db.prepare('SELECT MAX(hour) AS h FROM hours').get()?.h??0),history:{...historyState}};
});
api.get('/v1/leagues/active',async()=>resolveLiveLeagues());

api.get<{Querystring:{league?:string;pins?:string}}>('/v1/market/bar',async(req,reply)=>{
  const activeInfo=await resolveLiveLeagues();
  const league=isValidLeagueName(req.query.league)?req.query.league.trim():activeInfo.active;
  // Pinned slots always come from the GGG archive (exact exchange ids), whatever priced the main ticker.
  const pins=cleanBarPins(String(req.query.pins??'').split(','));
  const m=store.market(league);
  const pinned=pins.length?pinnedBarItems(m.pairs,pins):[];
  // Exact names / GGG ids only: a loose match took Chaos shards and Corrupted Essences for the orbs.
  const scoutNames:Record<string,RegExp>={
    divine:/^divine orb$/i,chaos:/^chaos orb$/i,exalted:/^exalted orb$/i,annul:/^orb of annulment$/i,vaal:/^vaal orb$/i,
    'perfect-jeweller':/^perfect jeweller'?s orb$/i,
  };
  const targets=BAR_TARGETS.map(t=>({...t,match:(value:string)=>scoutNames[t.id]?.test(value)||value.split('/').at(-1)===t.gggId}));
  // 1. Try poe2scout currency summary (10-minute cache)
  try{
    const url='https://api.poe2scout.com/api/items/currency/currency?'+new URLSearchParams({league,page:'1',perPage:'100'});
    const scout=await cachedJson(url,600_000,'poe2scout');
    const list=Array.isArray((scout.data as {items?:unknown[]})?.items)?(scout.data as {items:unknown[]}).items:Array.isArray(scout.data)?scout.data:[];
    const items=targets.flatMap(t=>{
      const found=list.find(row=>{
        const r=row as {text?:string;name?:string;apiId?:string};
        return t.match(String(r.text??r.name??'').trim())||t.match(String(r.apiId??''));
      }) as {currentPrice?:number;price?:number;text?:string;name?:string}|undefined;
      const price=Number(found?.currentPrice??found?.price);
      if(!found||!Number.isFinite(price)||price<=0)return [];
      return [{id:t.id,label:t.label,name:String(found.text??found.name??t.label),priceEx:Number(price.toFixed(4))}] as BarItem[];
    });
    if(items.length)return {league,source:scout.source,received:scout.received,stale:scout.stale,items,rates:ratesFromItems(items),pinned};
  }catch{
    // Fall back to local GGG archive pairs
  }
  const {items,rates}=marketBarFromPairs(m.pairs);
  return {league,source:'GGG archive',received:m.latest?m.latest*1000:Date.now(),stale:!items.length,items,rates,pinned};
});

// Everything that traded on the exchange in the latest archive hour, for picking pinned ticker slots.
api.get<{Querystring:{league?:string}}>('/v1/market/exchange-items',async req=>{
  const activeInfo=await resolveLiveLeagues();
  const league=isValidLeagueName(req.query.league)?req.query.league.trim():activeInfo.active;
  const m=store.market(league);
  return {league,latest:m.latest,items:exchangeCatalog(m.pairs)};
});

api.post<{Body:{league?:string;query?:Record<string,unknown>}}>('/v1/price-check',async(req,reply)=>{
  const body=req.body;
  if(!body||typeof body!=='object'||!isValidLeagueName(body.league)||!body.query||typeof body.query!=='object'||Array.isArray(body.query)){
    return reply.code(400).send({error:'Provide a valid league and Trade 2 query object.'});
  }
  const league=body.league.trim();
  const payloadJson=JSON.stringify({query:body.query,sort:{price:'asc'}});
  if(payloadJson.length>8192)return reply.code(400).send({error:'Price check request is too large.'});
  const cacheKey=league+'|'+payloadJson;
  const cached=priceCheckCache.get(cacheKey);
  if(cached&&Date.now()-cached.received<180_000){
    return {...(cached.body as object),cached:true};
  }
  try{
    const result=await tradeLimiter.schedule(async()=>{
      const searchUrl='https://www.pathofexile.com/api/trade2/search/poe2/'+encodeURIComponent(league);
      const searchRes=await upstream(searchUrl,undefined,{
        method:'POST',
        headers:{'Content-Type':'application/json',Accept:'application/json'},
        body:payloadJson,
      });
      tradeLimiter.recordResponse(searchRes.headers);
      const searchData=await searchRes.json() as {id?:string;total?:number;result?:string[]};
      const searchId=String(searchData.id??'');
      const total=Number(searchData.total??0);
      const ids=(Array.isArray(searchData.result)?searchData.result:[])
        .filter((id):id is string=>typeof id==='string'&&/^[a-zA-Z0-9_-]{8,128}$/.test(id))
        .slice(0,10);
      const tradeUrl='https://www.pathofexile.com/trade2/search/poe2/'+encodeURIComponent(league)+(searchId?'/'+encodeURIComponent(searchId):'');
      if(!ids.length||!searchId){
        return {total,searchId,tradeUrl,summary:null,listings:[],received:Date.now(),cached:false};
      }
      const fetchUrl='https://www.pathofexile.com/api/trade2/fetch/'+ids.join(',')+'?'+new URLSearchParams({query:searchId});
      const fetchRes=await upstream(fetchUrl,undefined,{headers:{Accept:'application/json'}});
      tradeLimiter.recordResponse(fetchRes.headers);
      const fetchData=await fetchRes.json() as {result?:Array<{id?:string;listing?:{indexed?:string;whisper?:string;account?:{name?:string};price?:{amount?:number;currency?:string}}}>};
      const listings:TradeListing[]=(Array.isArray(fetchData.result)?fetchData.result:[]).flatMap(entry=>{
        const price=entry?.listing?.price;
        if(!price||!Number.isFinite(Number(price.amount))||!price.currency)return [];
        return [{
          id:String(entry.id??''),
          priceAmount:Number(price.amount),
          priceCurrency:String(price.currency),
          indexed:entry.listing?.indexed,
          account:entry.listing?.account?.name,
          whisper:entry.listing?.whisper,
        }];
      });
      return {
        total,
        searchId,
        tradeUrl,
        summary:summarizeTradeListings(listings),
        listings:listings.slice(0,10),
        received:Date.now(),
        cached:false,
      };
    });
    if(priceCheckCache.size>200)priceCheckCache.clear();
    priceCheckCache.set(cacheKey,{received:Date.now(),body:result});
    return result;
  }catch(e){
    return reply.code(503).send({error:'Trade 2 unavailable: '+String(e)});
  }
});

api.get<{Querystring:{league:string;base?:string;quote?:string}}>('/v1/market',async(req,reply)=>{
  if(typeof req.query.league!=='string')return reply.code(400).send({error:'League is required'});
  return store.market(req.query.league,req.query.base,req.query.quote);
});
api.get<{Querystring:{league:string;quote?:string;end?:string}}>('/v1/market/liquidity', async(req,reply)=>{
  const {league,quote='exalted',end}=req.query;
  const epoch=end===undefined?undefined:Number(end);
  if(typeof league!=='string'||!league.trim()||!Object.hasOwn(investmentQuotes,quote))
    return reply.code(400).send({error:'Provide a league and volume currency.'});
  if(epoch!==undefined&&(!Number.isSafeInteger(epoch)||epoch<=0||epoch%3600!==0||epoch>Date.now()/1000))
    return reply.code(400).send({error:'Invalid snapshot hour.'});
  return store.marketLiquidity(league, quote as InvestmentQuote, epoch);
});
// Flip ideas for the Vaal Street window: swing trades of the last day and moves of the last week.
api.get<{Querystring:{league?:string;quote?:string}}>('/v1/market/flips',async(req,reply)=>{
  const {quote='chaos'}=req.query;
  if(!Object.hasOwn(investmentQuotes,quote))return reply.code(400).send({error:'Unknown currency.'});
  const league=isValidLeagueName(req.query.league)?req.query.league.trim():(await resolveLiveLeagues()).active;
  const {latest,series}=store.flipSeries(league,quote as InvestmentQuote);
  const result:FlipIdeas={league,quote,latest,short:rankShortIdeas(series,latest),long:rankLongIdeas(series,latest),days:archiveDays(series,latest)};
  return result;
});
api.get<{Querystring:{league:string;launch:string}}>('/v1/investments',async(req,reply)=>{
  const {league,launch}=req.query;
  const epoch=Number(launch);
  if(typeof league!=='string'||!league.trim()||typeof launch!=='string'||!Number.isSafeInteger(epoch)||epoch<=0||epoch>Date.now()/1000)
    return reply.code(400).send({error:'Provide a league and a past start time.'});
  return store.investments(league,epoch);
});
api.get<{Querystring:{league:string;quote?:string}}>('/v1/investments/timeline',async(req,reply)=>{
  const {league,quote='exalted'}=req.query;
  if(typeof league!=='string'||!league.trim()||!Object.hasOwn(investmentQuotes,quote))
    return reply.code(400).send({error:'Provide a league and comparison currency.'});
  return store.investmentTimeline(league, quote as InvestmentQuote);
});
const flights=new Map<string,Promise<unknown>>();
async function overview(url:string){
  const old=store.db.prepare('SELECT * FROM cache WHERE url=?').get(url);
  if(old && Date.now()-Number(old.fetched)<3600000)return {source:'poe.ninja',received:old.fetched,data:JSON.parse(String(old.json))};
  try{
    const res=await upstream(url,old?.etag as string);const data=res.status===304&&old?JSON.parse(String(old.json)):await res.json();
    const received=Date.now();store.db.prepare('INSERT OR REPLACE INTO cache VALUES(?,?,?,?)').run(url,res.headers.get('etag')??String(old?.etag??''),JSON.stringify(data),received);
    return {source:'poe.ninja',received,data};
  }catch(e){if(old)return {source:'poe.ninja',received:old.fetched,stale:true,data:JSON.parse(String(old.json))};throw e}
}
const exchangeCategories=new Set(['Currency','Essences','Ritual','Runes','SoulCores','Delirium','Breach','Expedition','Fragments','Abyss']);
const itemCategories=new Set(['UniqueWeapons','UniqueArmours','UniqueAccessories','UniqueJewels','UniqueFlasks','UniqueCharms','UniqueTablets']);
api.get<{Querystring:{league:string;type:string}}>('/v1/overview',async(req,reply)=>{
  const {league,type}=req.query;
  if(!isValidLeagueName(league)||(!exchangeCategories.has(type)&&!itemCategories.has(type)))return reply.code(400).send({error:'Unknown league or category'});
  const category=exchangeCategories.has(type)?'exchange/current':'stash/current/item';
  const url='https://poe.ninja/poe2/api/economy/'+category+'/overview?'+new URLSearchParams({league,type});
  if(!flights.has(url))flights.set(url,overview(url).finally(()=>flights.delete(url)));
  try{return await flights.get(url)}catch(e){return reply.code(503).send({error:String(e)})}
});
// Item cards for icon tooltips (name, mods, flavour) from poe2db, kept 30 days. The app window can't read
// poe2db itself (no CORS), so the local server fetches it, one request per name at a time.
const ITEM_INFO_TTL=30*86400000;
async function itemInfo(name:string):Promise<ItemInfo>{
  const url=poe2dbUrl(name);
  const old=store.db.prepare('SELECT * FROM cache WHERE url=?').get(url);
  if(old&&Date.now()-Number(old.fetched)<ITEM_INFO_TTL)return JSON.parse(String(old.json));
  try{
    const res=await fetch(url,{headers:{'User-Agent':USER_AGENT},signal:AbortSignal.timeout(15000)});
    if(res.status===404){const info={...parsePoe2dbItem(name,''),found:false};store.db.prepare('INSERT OR REPLACE INTO cache VALUES(?,?,?,?)').run(url,'',JSON.stringify(info),Date.now());return info;}
    if(!res.ok)throw Error('poe2db: HTTP '+res.status);
    const info=parsePoe2dbItem(name,await res.text());
    store.db.prepare('INSERT OR REPLACE INTO cache VALUES(?,?,?,?)').run(url,'',JSON.stringify(info),Date.now());
    return info;
  }catch(e){if(old)return JSON.parse(String(old.json));throw e}
}
api.get<{Querystring:{name?:string}}>('/v1/item-info',async(req,reply)=>{
  const name=typeof req.query.name==='string'?req.query.name.trim():'';
  if(!name||name.length>80||/[<>{}\\]/.test(name))return reply.code(400).send({error:'Provide an item name.'});
  const key='item-info:'+name.toLowerCase();
  if(!flights.has(key))flights.set(key,itemInfo(name).finally(()=>flights.delete(key)));
  try{return await flights.get(key)}catch(e){return reply.code(503).send({error:String(e)})}
});
await api.listen({host,port:Number(process.env.PORT??4178)});
// First sync waits a little so app start-up (and game launch) isn't competing with the backfill.
refreshHistoryState();
setTimeout(()=>void sync(),Number(process.env.MARKET_FIRST_SYNC_MS??20000)).unref();
setInterval(()=>void sync(),300000).unref();
