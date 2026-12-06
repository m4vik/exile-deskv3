type Stat={label:string;value:number;percent:boolean};
export type ItemDifference={key:string;label:string;percent:boolean;before?:number;after?:number};

const properties=new Map([
 ['Armour','Броня'],['Броня','Броня'],['Evasion Rating','Уклонение'],['Уклонение','Уклонение'],
 ['Energy Shield','Энергетический щит'],['Энергетический щит','Энергетический щит'],
 ['Attacks per Second','Атак в секунду'],['Атак в секунду','Атак в секунду'],
 ['Critical Hit Chance','Шанс критического удара'],['Шанс критического удара','Шанс критического удара'],
 ['Block Chance','Шанс блока'],['Шанс блока','Шанс блока'],
]);
const number='([+-]?\\d+(?:[.,]\\d+)?)';

function itemStats(raw:string){
 const stats=new Map<string,Stat>();
 for(const line of raw.trim().split(/\r?\n/)){
  const property=line.match(new RegExp('^([^:]+):\\s*'+number+'(%)?(?:\\s+\\(augmented\\))?$','i'));
  if(property){
   const label=properties.get(property[1]);
   if(label)stats.set('property:'+label,{label,value:Number(property[2].replace(',','.')),percent:!!property[3]});
   continue;
  }
  const text=line.replace(/\((?:[+-]?\d+(?:[.,]\d+)?)[–-](?:[+-]?\d+(?:[.,]\d+)?)\)/g,'').trim();
  const mod=text.match(new RegExp('^'+number+'(%)?\\s+(.+)$'));
  if(!mod||/\d|:/.test(mod[3])||mod[3].startsWith('-'))continue;
  const label=mod[3];
  const key='mod:'+label.toLowerCase()+':'+Boolean(mod[2]);
  const value=Number(mod[1].replace(',','.'))+(stats.get(key)?.value??0);
  if(Number.isFinite(value))stats.set(key,{label,value,percent:!!mod[2]});
 }
 return stats;
}

export function compareItems(baseline:string,candidate:string):ItemDifference[]{
 if(!baseline.trim()||!candidate.trim())return [];
 const before=itemStats(baseline),after=itemStats(candidate);
 return [...new Set([...before.keys(),...after.keys()])].map(key=>{
  const a=before.get(key),b=after.get(key),stat=(b??a)!;
  return {key,label:stat.label,percent:stat.percent,before:a?.value,after:b?.value};
 });
}
