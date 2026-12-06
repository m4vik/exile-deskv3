import type {MaterialQuote,QuoteSource} from './materialPrices';

export type Holding={id:string;name:string;quantity:number;price:number|null;quote?:QuoteSource};
export function stashValue(rows:Holding[]){
 return {total:rows.reduce((sum,row)=>sum+row.quantity*(row.price??0),0),
   missing:rows.filter(row=>row.price===null)};
}

export function parseHoldings(text:string):Omit<Holding,'id'>[]{
 return text.split(/\r?\n/).flatMap((line,index)=>{
  if(!line.trim())return [];
  const [name,count,cost,...extras]=line.split('|').map(part=>part.trim());
  const quantity=Number(count),price=cost?Number(cost.replace(',','.')):null;
  if(!name||extras.length||!Number.isSafeInteger(quantity)||quantity<=0||
    (price!==null&&(!Number.isFinite(price*quantity)||price<0))){
   throw Error('Проверь название, количество и цену в строке '+(index+1)+'.');
  }
  return [{name,quantity,price}];
 });
}

export function fillUnpricedHoldings(holdings:Holding[],quotes:MaterialQuote[],source:QuoteSource):Holding[]{
 const normalize=(name:string)=>name.trim().toLowerCase();
 const rates=new Map<string,number|null>();
 for(const {name,price} of quotes){
  if(!Number.isFinite(price)||price<=0)continue;
  const key=normalize(name),prior=rates.get(key);
  rates.set(key,prior===undefined||prior===price?price:null);
 }
 return holdings.map(holding=>{
  const price=rates.get(normalize(holding.name));
  return holding.price===null&&price!=null&&Number.isFinite(price*holding.quantity)?{...holding,price,quote:source}:holding;
 });
}
