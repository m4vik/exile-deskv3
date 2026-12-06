export type RitualReward={name:string;tribute:number;quantity:number;price:number|null};
type Plan={tribute:number;value:number;indices:number[]};

export function bestRitualPlan(rewards:RitualReward[],budget:number):Plan{
 if(!Number.isSafeInteger(budget)||budget<0)throw Error('Enter your available Tribute as a whole number, zero or more.');
 let frontier:Plan[]=[{tribute:0,value:0,indices:[]}];
 rewards.forEach((reward,index)=>{
  if(reward.price===null||reward.price<=0)return;
  const value=reward.price*reward.quantity;
  const candidates=frontier.flatMap(plan=>{
   const tribute=plan.tribute+reward.tribute;
   return tribute<=budget?[{tribute,value:plan.value+value,indices:[...plan.indices,index]}]:[];
  });
  const ordered=[...frontier,...candidates].sort((a,b)=>a.tribute-b.tribute||b.value-a.value);
  let best=-1;
  frontier=ordered.filter(plan=>{
   if(plan.value<=best)return false;
   best=plan.value;return true;
  });
 });
 return frontier.at(-1)!;
}
