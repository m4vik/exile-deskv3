export type TradeExchange={buyCurrency:string;salePerBuy:number;exaltedPerDivine:number;source:'manual'|'ggg'|'demo';hour?:number};
export type TradePlan={league:string;base:string;quote:string;quantity:number;buy:number;sell:number;cost:number;gold:number;goldKnown?:boolean;exchange?:TradeExchange};
export type TradeSale={quantity:number;price:number;cost:number;at:number;gold?:number};
export type TradePosition=TradePlan & {id:string;at:number;sales:TradeSale[]};

export function positionResult(position:TradePosition){
 const sold=position.sales.reduce((sum,sale)=>sum+sale.quantity,0);
 const proceeds=position.sales.reduce((sum,sale)=>sum+sale.quantity*sale.price-sale.cost,0);
 const rate=position.exchange?.salePerBuy??1;
 const unitCost=(position.buy+position.cost/position.quantity)*rate;
 const remaining=position.quantity-sold;
 return {
  remaining,
  invested:remaining*unitCost,
  realized:proceeds-sold*unitCost,
  target:position.quantity*(position.sell-position.buy*rate)-position.cost*rate,
 };
}

export function journalSummary(positions: readonly TradePosition[]) {
 const buckets = new Map<string,{currency:string;realized:number;invested:number}>();
 const exitTimes: number[]=[];
 let open=0;
 for(const position of positions) {
  const result=positionResult(position);
  const bucket=buckets.get(position.quote)??{currency:position.quote,realized:0,invested:0};
  bucket.realized+=result.realized;
  bucket.invested+=result.invested;
  buckets.set(position.quote,bucket);
  if(result.remaining>0)open++;
  else {
   const exit=positionTurnover(position,result).exitMs;
   if(exit!==null)exitTimes.push(exit);
  }
 }
 exitTimes.sort((a,b)=>a-b);
 const middle=Math.floor(exitTimes.length/2);
 const median=exitTimes.length ? (exitTimes[middle]+exitTimes[Math.floor((exitTimes.length-1)/2)])/2 : null;
 return {open,closed:positions.length-open,median,measured:exitTimes.length,buckets:[...buckets.values()]};
}

function validGold(gold:number|undefined):gold is number {
 return gold!==undefined&&Number.isSafeInteger(gold)&&gold>=0;
}

export function positionTurnover(position:TradePosition, result=positionResult(position)){
 const purchaseGoldKnown=validGold(position.gold)&&(position.goldKnown??position.gold>0);
 let gold=purchaseGoldKnown?position.gold:null;
 let firstSale=Infinity;
 let lastSale=-Infinity;
 let knownTimes=Number.isFinite(position.at);
 for(const sale of position.sales) {
  if(Number.isFinite(sale.at)&&sale.at>=position.at) {
   firstSale=Math.min(firstSale,sale.at);
   lastSale=Math.max(lastSale,sale.at);
  } else {
   knownTimes=false;
  }
  gold=gold!==null&&validGold(sale.gold)&&Number.isSafeInteger(gold+sale.gold)?gold+sale.gold:null;
 }
 const closed=result.remaining===0&&position.sales.length>0;
 const firstSaleMs=knownTimes&&Number.isFinite(firstSale)?firstSale-position.at:null;
 const exitMs=closed&&knownTimes?lastSale-position.at:null;
 const per10kGold=closed&&gold!==null&&gold>0?result.realized/gold*10000:null;
 return {firstSaleMs,exitMs,gold,per10kGold:per10kGold!==null&&Number.isFinite(per10kGold)?per10kGold:null};
}

export function addSale(position:TradePosition,sale:TradeSale):TradePosition {
 const {quantity,price,cost}=sale;
 if(!Number.isSafeInteger(quantity)||quantity<=0||quantity>positionResult(position).remaining) {
  throw Error('Quantity must be a whole number no greater than what is left.');
 }
 if(!Number.isFinite(price)||price<=0||!Number.isFinite(cost)||cost<0||!Number.isFinite(price*quantity)) {
  throw Error('Enter a positive price and costs of zero or more.');
 }
 if(sale.gold!==undefined&&!validGold(sale.gold))throw Error('Enter a whole amount of gold from zero, or leave the field empty.');
 if(!Number.isFinite(sale.at)||sale.at<position.at)throw Error('A sale cannot be dated before the position was opened.');
 const updated={...position,sales:[...position.sales,sale]};
 if(!Number.isFinite(positionResult(updated).realized))throw Error('Sales total is too large.');
 return updated;
}

export function replaceSale(position:TradePosition,index:number,sale:TradeSale):TradePosition {
 if(!Number.isSafeInteger(index)||index<0||index>=position.sales.length)throw Error('Sale to correct was not found.');
 const remaining=position.sales.filter((_,saleIndex)=>saleIndex!==index);
 addSale({...position,sales:remaining},sale);
 const sales=[...position.sales];
 sales[index]=sale;
 return {...position,sales};
}
