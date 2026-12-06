import type {Entry} from './craftSimulation';

export type CraftPool={base:string;patch:string;source:string;entries:Entry[];weightsVerified?:boolean};

function record(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Ожидается объект JSON.');
 return value as Record<string,unknown>;
}
function field(value:unknown,label:string):string{
 if(typeof value!=='string'||!value.trim())throw Error('Заполни поле '+label+'.');
 return value.trim();
}

export function readCraftPool(text:string):CraftPool{
 const data=record(JSON.parse(text.replace(/^\uFEFF/,'')));
 if(data.format!=='exile-desk-craft-pool-v1'||!Array.isArray(data.entries)||!data.entries.length)throw Error('Нужен формат exile-desk-craft-pool-v1 и непустой список entries.');
 const base=field(data.base,'base'),patch=field(data.patch,'patch'),source=field(data.source,'source');
 const entries:Entry[]=data.entries.map((value,index)=>{
  const row=record(value);
  const {side,weight,minLevel,weightUnknown}=row;
  if((side!=='prefix'&&side!=='suffix')||typeof weight!=='number'||!Number.isFinite(weight)||weight<=0||
    (weightUnknown!==undefined&&typeof weightUnknown!=='boolean')||
    (minLevel!==undefined&&(typeof minLevel!=='number'||!Number.isSafeInteger(minLevel)||minLevel<1||minLevel>100))){
   throw Error('Проверь side, weight и minLevel в модификаторе '+(index+1)+'.');
  }
  return {side,weight,minLevel,weightUnknown,name:field(row.name,'name'),group:field(row.group,'group')};
 });
 if(data.weightsVerified!==undefined&&typeof data.weightsVerified!=='boolean')throw Error('weightsVerified должно быть true или false.');
 return {base,patch,source,entries,weightsVerified:data.weightsVerified===true};
}
