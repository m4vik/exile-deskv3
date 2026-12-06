import type {MaterialQuote} from './materialPrices';
import type {Holding} from './stash';

export const emotionName=(id:string)=>id.replace(/([a-z])([A-Z])/g,'$1 $2');
const key=(name:string)=>name.trim().toLowerCase();

export function instillingShopping(recipe:string[],stash:Holding[],quotes:MaterialQuote[]){
 const counts=new Map<string,number>();
 for(const id of recipe)counts.set(id,(counts.get(id)??0)+1);
 const prices=new Map(quotes.map(quote=>[key(quote.name),quote.price]));
 const rows=[...counts].map(([id,required])=>{
  const name=emotionName(id);
  const owned=stash.filter(row=>key(row.name)===key(name)).reduce((sum,row)=>sum+row.quantity,0);
  const missing=Math.max(0,required-owned);
  const unitPrice=prices.get(key(name));
  return {name,required,owned,missing,unitPrice,subtotal:missing*(unitPrice??0)};
 });
 return {
  rows,
  total:rows.reduce((sum,row)=>sum+row.subtotal,0),
  unpriced:rows.filter(row=>row.missing>0&&row.unitPrice===undefined).length,
 };
}
