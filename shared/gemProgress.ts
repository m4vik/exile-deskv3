import {campaignStarters, splitCampaignHint} from './campaignStarters.ts';
import {zoneMatches} from './campaignZoneMatch.ts';
import {dropPlans} from './dropPriority.ts';

export type GemAction = {source:string; gem:string; target?:string; level?:number; kind?:'Support'|'Skill'|'Spirit'; replace?:string; from?:string};
type Point = [string, GemAction[]];
const skill = (source:string, gem:string, level?:number, replace?:string):GemAction => ({source,gem,level,replace,kind:'Skill'});
const support = (source:string, gem:string,target:string,level?:number,from?:string):GemAction => ({source,gem,target,level,from,kind:'Support'});
const points:Point[] = [
 ['Clearfell Encampment',[skill('Riverbank','Spark')]],
 ['Clearfell',[skill('Renly','Frost Bomb',1)]],
 ['The Grelwood',[skill('Clearfell · camp','Contagion',1)]],
 ['The Red Vale',[support('First support','Controlled Destruction','Spark',1)]],
 ['Cemetery of the Eternals',[skill('First lvl 3','Essence Drain',3)]],
 ['Hunting Grounds',[skill('Next lvl 3','Volcano',3,'Spark'),support('Move','Controlled Destruction','Volcano',undefined,'Spark'),support('When it drops','Concentrated Area','Volcano')]],
 ['Freythorn',[support('When it drops','Unleash','Contagion'),support('When it drops','Magnified Area I','Contagion')]],
 ['Ogham Farmlands',[{source:'After King in the Mists · 30 Spirit',gem:'Arctic Armour',kind:'Spirit',level:4}]],
 ['Ogham Manor',[skill('Executioner · character lvl 14','Ember Fusillade',5,'Volcano'),support('Move','Controlled Destruction','Ember Fusillade',undefined,'Volcano')]],
 ['Vastiri Outskirts',[skill('Separate gem','Orb of Storms',3)]],
 ['The Ardura Caravan',[skill('When both are ready','Ice Nova',1,'Contagion'),skill('Paired with Nova','Snap',5,'Essence Drain'),support('From Contagion','Unleash','Orb of Storms'),support('From Contagion','Magnified Area I','Snap')]],
 ["Traitor's Passage",[support('When it drops','Overabundance I','Orb of Storms'),support('Second copy','Overabundance I','Frost Bomb'),support('Paired with Overabundance','Spell Echo','Frost Bomb',2)]],
 ['The Halani Gates',[support('First sockets','Ice Bite I','Ice Nova'),support('Second socket','Rising Tempest','Ice Nova')]],
 ['Mawdun Quarry',[support('Free socket','Rising Tempest','Snap')]],
 ['Dreadnought',[support('When it drops','Multishot II','Ember Fusillade',2),support('When it drops','Considered Casting','Ember Fusillade'),skill('Character lvl 22','Mana Tempest',7)]],
 ['Chimeral Wetlands',[skill('After Trial of Chaos · lvl 31 · 57 INT','Frost Wall',9,'Ember Fusillade'),support('Move','Considered Casting','Frost Wall',undefined,'Ember Fusillade'),support('When it drops','Spell Cascade','Frost Wall')]],
 ['Kingsmarch',[support('Upgrade','Cooldown Recovery II','Frost Bomb',4),support('Upgrade','Efficiency II','Mana Tempest',4)]],
 ['Glacial Tarn',[{source:'After Lythara · 100 Spirit',kind:'Spirit',level:8,gem:'Siphon Elements'},support('When it drops','Clarity I','Siphon Elements')]],
];
// GuyThatDies, Glacial Cascade Monk Levelling 0.5.5 (mobalytics): where each gem comes from.
const monkPoints:Point[] = [
 ['Clearfell',[skill('Renly','Glacial Cascade',1)]],
 ['The Grelwood',[skill('Clearfell','Frost Bomb',1),skill('Mud Burrow','Frozen Locus',2),support('The Devourer · Mud Burrow','Concentrated Area','Glacial Cascade',1)]],
 ['The Red Vale',[support('Areagne · Grelwood','Cold Attunement','Glacial Cascade',1)]],
 ['Hunting Grounds',[support('Tomb of the Consort','Ice Bite I','Frozen Locus',1),skill('Crowbell','Pounce',3)]],
 ['Ogham Farmlands',[{source:'After King in the Mists · 30 Spirit · lvl 10',gem:'Herald of Ice',kind:'Spirit'},support('When it drops','Cold Attunement','Herald of Ice')]],
 ['Ogham Manor',[support('The Executioner','Cold Attunement','Frozen Locus',1),skill('Manor Ramparts · league mechanic','Tempest Flurry',5),support('When it drops','Lightning Attunement','Tempest Flurry'),support('Gallows · from lvl 14','Shock','Tempest Flurry',1)]],
 ['The Ardura Caravan',[support('Vastiri Outskirts · Raided Camp','Elemental Armament II','Herald of Ice',2)]],
 ['The Bone Pits',[support('Mastodon Badlands','Elemental Armament II','Glacial Cascade',2),skill('For bosses · from lvl 22','Freezing Mark',7)]],
 ['Valley of the Titans',[support('Buried Shrines','Potent Exposure','Frost Bomb',2)]],
];
export type GemStep={zone:string;hint:string; pobActions?:GemAction[]};
export function gemProgress(steps:GemStep[],index:number) {
 const selected=campaignStarters.find(starter=>steps.some(s=>starter.checkpoints.some(c=>c.tip===splitCampaignHint(s.hint).starter)));
 const iceNova=selected?.id==='ice-nova-stormweaver';
 const starterPoints:Record<string,Point[]>={
 'ice-nova-stormweaver':points,
 'glacial-cascade-monk':monkPoints,
 'grenades':[['Clearfell',[skill('Renly','Explosive Grenade',1)]],['The Grelwood',[skill('Clearfell','Frost Bomb',1)]],['The Red Vale',[support('Areagne','Multishot I','Explosive Grenade',1)]]],
 'ice-shot':[['Clearfell',[skill('Start','Lightning Arrow'),skill('Start','Lightning Rod')]],['Jungle Ruins',[skill('Character lvl 31','Ice Shot',undefined,'Lightning Arrow')]]],
 'witch-minions':[['Clearfell',[skill('Renly','Contagion')]],['The Grelwood',[skill('Clearfell','Flame Wall'),skill('Mud Burrow','Skeletal Sniper'),support('Mud Burrow','Multishot I','Skeletal Sniper')]]],
 };
 const actions=new Map<number,GemAction[]>();
 if(iceNova){
 const azak=steps.findIndex(s=>zoneMatches(s.zone,'The Azak Bog'));
 if(azak>=0 && steps[azak+1])actions.set(azak+1,[{source:'After Ignagduk · 60 Spirit',gem:'Blasphemy',kind:'Spirit',level:8,replace:'Arctic Armour'},{source:'Socket',gem:'Elemental Weakness',target:'Blasphemy',kind:'Skill'}]);
 }
 for(const [zone,list] of starterPoints[selected?.id??'']??[]){const i=steps.findIndex(s=>zoneMatches(s.zone,zone));if(i>=0) actions.set(i,list);}
 steps.forEach((s,i)=>{if(s.pobActions?.length)actions.set(i,[...(actions.get(i)??[]),...s.pobActions]);});
 const links=new Map<string,Set<string>>();
 for(const [i,list] of [...actions].sort((a,b)=>a[0]-b[0])){if(i>index)break;for(const a of list){
 if(a.replace)links.delete(a.replace);
 if(a.from)links.get(a.from)?.delete(a.gem);
 const name=a.target??a.gem;if(!links.has(name))links.set(name,new Set());
 if(a.target)links.get(name)!.add(a.gem);
 }}
 const starter=selected?.id??'';
 return {active:starter in dropPlans,starter,links,now:actions.get(index)??[]};
}
