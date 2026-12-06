import {compareItems} from './itemComparison.ts';

export type RollListing={id:string;text:string;price:number};

export function uniqueIdentity(text:string){
 const header=text.trim().split(/\r?\n-{4,}/,1)[0].split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
 if(!header.some(line=>/^(?:Rarity:\s*Unique|Редкость:\s*Уникальн(?:ый|ая|ое))$/i.test(line)))return null;
 const names=header.filter(line=>!line.includes(':'));
 if(names.length<2)return null;
 return JSON.stringify(names.slice(0,2).map(name=>name.toLowerCase().replace(/\s+/g,' ')));
}

export function rankUniqueRolls(baseline:string,listings:RollListing[],statKey:string,budget:number,direction:'higher'|'lower'){
 const identity=uniqueIdentity(baseline);
 if(!identity||!Number.isFinite(budget)||budget<0)return [];
 const sign=direction==='higher'?1:-1;
 return listings.flatMap(listing=>{
  if(uniqueIdentity(listing.text)!==identity||!Number.isFinite(listing.price)||listing.price<0||listing.price>budget)return [];
  const stat=compareItems(baseline,listing.text).find(row=>row.key===statKey);
  if(stat?.before===undefined||stat.after===undefined)return [];
  const delta=stat.after-stat.before;
  return [{listing,value:stat.after,delta,improves:delta*sign>0}];
 }).sort((a,b)=>sign*(b.value-a.value)||a.listing.price-b.listing.price);
}
