import {materialPrices,type QuoteSource} from '../shared/materialPrices';
import {read} from './native';

export const materialCategories={Currency:'Currency',Essences:'Essences',Ritual:'Ritual',Runes:'Runes',SoulCores:'Soul Cores',Delirium:'Liquid Emotions',Breach:'Catalysts'};
export type MaterialCategory=keyof typeof materialCategories;

export async function loadMaterialMarket(host:string,token:string,category:MaterialCategory,signal:AbortSignal){
 const league=await read('league','Standard');
 const query=new URLSearchParams({league,type:category});
 const response=await fetch(host+'/v1/overview?'+query,{signal,headers:token?{Authorization:'Bearer '+token}:{}});
 if(!response.ok)throw Error('HTTP '+response.status);
 const body=await response.json();
 const quotes=materialPrices(body.data);
 if(!quotes.length||!Number.isFinite(body.received))throw Error('The snapshot has no Divine prices.');
 const source:QuoteSource={league,received:body.received,stale:body.stale===true};
 return {quotes,source};
}
