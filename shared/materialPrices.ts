export type MaterialQuote = {name:string;price:number};
export type QuoteSource = {league:string;received:number;stale:boolean};
export function materialPrices(payload:unknown):MaterialQuote[] {
 const body=payload as {core?:{primary?:string;rates?:Record<string,number>;items?:{id:string;name:string}[]};items?:{id:string;name:string}[];lines?:{id:string;primaryValue:number}[]}|null;
 const primary=body?.core?.primary;
 const scale=primary==='divine'?1:body?.core?.rates?.divine;
 if(typeof scale!=='number'||!Number.isFinite(scale)||scale<=0||!Array.isArray(body?.lines))return [];
 const items=[...(body.core?.items??[]),...(body.items??[])];
 const names=new Map(items.map(item=>[item.id,item.name]));
 const quotes:MaterialQuote[]=[];
 for(const line of body.lines){
  const name=names.get(line.id);
  const price=line.primaryValue/scale;
  if(name&&typeof line.primaryValue==='number'&&Number.isFinite(price)&&price>0)quotes.push({name,price});
 }
 return quotes;
}
