import {zoneMatches} from './campaignZoneMatch.ts';

/** Route steps describe work in the previous destination, not in their own destination. */
export function guideSources(steps:readonly {zone:string}[],start:string){
  let here=start;
  return steps.map(step=>{const source=here;if(step.zone)here=step.zone;return source});
}

/** Read-only cursor: never manufactures timer splits or assumes a boss died. */
export function locateGuide(sources:readonly string[],observed:string,anchor:number){
  if(!observed)return null;
  let best:number|null=null;
  for(let i=0;i<sources.length;i++){
    if(!zoneMatches(sources[i],observed))continue;
    if(best===null || Math.abs(i-anchor)<Math.abs(best-anchor) ||
       (Math.abs(i-anchor)===Math.abs(best-anchor) && i>=anchor))best=i;
  }
  return best;
}
