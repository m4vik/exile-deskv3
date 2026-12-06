import {campaignStarters, splitCampaignHint} from './campaignStarters.ts';
import {zoneMatches} from './campaignZoneMatch.ts';
import {dropPlans} from './dropPriority.ts';

export type GemAction = {source:string; gem:string; target?:string; level?:number; kind?:'Support'|'Skill'|'Spirit'; replace?:string; from?:string};
type Point = [string, GemAction[]];
const skill = (source:string, gem:string, level?:number, replace?:string):GemAction => ({source,gem,level,replace,kind:'Skill'});
const support = (source:string, gem:string,target:string,level?:number,from?:string):GemAction => ({source,gem,target,level,from,kind:'Support'});
const points:Point[] = [
 ['Clearfell Encampment',[skill('Riverbank','Spark')]],
 ['Clearfell',[skill('Ренли','Frost Bomb',1)]],
 ['The Grelwood',[skill('Clearfell · лагерь','Contagion',1)]],
 ['The Red Vale',[support('Первый саппорт','Controlled Destruction','Spark',1)]],
 ['Cemetery of the Eternals',[skill('Первый ур. 3','Essence Drain',3)]],
 ['Hunting Grounds',[skill('Следующий ур. 3','Volcano',3,'Spark'),support('Перенести','Controlled Destruction','Volcano',undefined,'Spark'),support('При выпадении','Concentrated Area','Volcano')]],
 ['Freythorn',[support('При выпадении','Unleash','Contagion'),support('При выпадении','Magnified Area I','Contagion')]],
 ['Ogham Farmlands',[{source:'После King in the Mists · 30 Spirit',gem:'Arctic Armour',kind:'Spirit',level:4}]],
 ['Ogham Manor',[skill('Палач · персонаж ур. 14','Ember Fusillade',5,'Volcano'),support('Перенести','Controlled Destruction','Ember Fusillade',undefined,'Volcano')]],
 ['Vastiri Outskirts',[skill('Отдельный камень','Orb of Storms',3)]],
 ['The Ardura Caravan',[skill('Когда готовы оба','Ice Nova',1,'Contagion'),skill('В паре с Nova','Snap',5,'Essence Drain'),support('Из Contagion','Unleash','Orb of Storms'),support('Из Contagion','Magnified Area I','Snap')]],
 ["Traitor's Passage",[support('При выпадении','Overabundance I','Orb of Storms'),support('Второй экземпляр','Overabundance I','Frost Bomb'),support('В пару к Overabundance','Spell Echo','Frost Bomb',2)]],
 ['The Halani Gates',[support('Первые слоты','Ice Bite I','Ice Nova'),support('Второй слот','Rising Tempest','Ice Nova')]],
 ['Mawdun Quarry',[support('Свободный слот','Rising Tempest','Snap')]],
 ['Dreadnought',[support('При выпадении','Multishot II','Ember Fusillade',2),support('При выпадении','Considered Casting','Ember Fusillade'),skill('Персонаж ур. 22','Mana Tempest',7)]],
 ['Chimeral Wetlands',[skill('После Trial of Chaos · ур. 31 · 57 INT','Frost Wall',9,'Ember Fusillade'),support('Перенести','Considered Casting','Frost Wall',undefined,'Ember Fusillade'),support('При выпадении','Spell Cascade','Frost Wall')]],
 ['Kingsmarch',[support('Апгрейд','Cooldown Recovery II','Frost Bomb',4),support('Апгрейд','Efficiency II','Mana Tempest',4)]],
 ['Glacial Tarn',[{source:'После Lythara · 100 Spirit',kind:'Spirit',level:8,gem:'Siphon Elements'},support('При выпадении','Clarity I','Siphon Elements')]],
];
// GuyThatDies, Glacial Cascade Monk Levelling 0.5.5 (mobalytics): where each gem comes from.
const monkPoints:Point[] = [
 ['Clearfell',[skill('Ренли','Glacial Cascade',1)]],
 ['The Grelwood',[skill('Clearfell','Frost Bomb',1),skill('Mud Burrow','Frozen Locus',2),support('The Devourer · Mud Burrow','Concentrated Area','Glacial Cascade',1)]],
 ['The Red Vale',[support('Areagne · Grelwood','Cold Attunement','Glacial Cascade',1)]],
 ['Hunting Grounds',[support('Tomb of the Consort','Ice Bite I','Frozen Locus',1),skill('Crowbell','Pounce',3)]],
 ['Ogham Farmlands',[{source:'После King in the Mists · 30 Spirit · ур. 10',gem:'Herald of Ice',kind:'Spirit'},support('При выпадении','Cold Attunement','Herald of Ice')]],
 ['Ogham Manor',[support('The Executioner','Cold Attunement','Frozen Locus',1),skill('Manor Ramparts · лиговая механика','Tempest Flurry',5),support('При выпадении','Lightning Attunement','Tempest Flurry'),support('Виселица · с ур. 14','Shock','Tempest Flurry',1)]],
 ['The Ardura Caravan',[support('Vastiri Outskirts · Raided Camp','Elemental Armament II','Herald of Ice',2)]],
 ['The Bone Pits',[support('Mastodon Badlands','Elemental Armament II','Glacial Cascade',2),skill('Для боссов · с ур. 22','Freezing Mark',7)]],
 ['Valley of the Titans',[support('Buried Shrines','Potent Exposure','Frost Bomb',2)]],
];
export type GemStep={zone:string;hint:string; pobActions?:GemAction[]};
export function gemProgress(steps:GemStep[],index:number) {
 const selected=campaignStarters.find(starter=>steps.some(s=>starter.checkpoints.some(c=>c.tip===splitCampaignHint(s.hint).starter)));
 const iceNova=selected?.id==='ice-nova-stormweaver';
 const starterPoints:Record<string,Point[]>={
 'ice-nova-stormweaver':points,
 'glacial-cascade-monk':monkPoints,
 'grenades':[['Clearfell',[skill('Ренли','Explosive Grenade',1)]],['The Grelwood',[skill('Clearfell','Frost Bomb',1)]],['The Red Vale',[support('Areagne','Multishot I','Explosive Grenade',1)]]],
 'ice-shot':[['Clearfell',[skill('Старт','Lightning Arrow'),skill('Старт','Lightning Rod')]],['Jungle Ruins',[skill('Персонаж ур. 31','Ice Shot',undefined,'Lightning Arrow')]]],
 'witch-minions':[['Clearfell',[skill('Ренли','Contagion')]],['The Grelwood',[skill('Clearfell','Flame Wall'),skill('Mud Burrow','Skeletal Sniper'),support('Mud Burrow','Multishot I','Skeletal Sniper')]]],
 };
 const actions=new Map<number,GemAction[]>();
 if(iceNova){
 const azak=steps.findIndex(s=>zoneMatches(s.zone,'The Azak Bog'));
 if(azak>=0 && steps[azak+1])actions.set(azak+1,[{source:'После Ignagduk · 60 Spirit',gem:'Blasphemy',kind:'Spirit',level:8,replace:'Arctic Armour'},{source:'Вставить',gem:'Elemental Weakness',target:'Blasphemy',kind:'Skill'}]);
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
