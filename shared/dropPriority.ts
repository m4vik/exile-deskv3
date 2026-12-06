export type DropPick = readonly [tier:number, gem:string, target?:string, note?:string];
export type DropPlan = {Skill:DropPick[];Support:DropPick[]};
/** What to cut from random uncut gems, per starter (campaignStarters id) and act. */
export type BuildDropPlan = {
 plans:Record<string,DropPlan>;
 /** Target links per act: [skill, ...supports]. */
 targets:Record<string,string[][]>;
 /** [skill swap, weapon check] per act. */
 swaps:Record<string,[string,string]>;
};

const iceNova:BuildDropPlan={
 plans:{
 act1:{Skill:[[1,'Frost Bomb',undefined,'If not taken from Renly'],[1,'Contagion',undefined,'If missed in Clearfell'],[3,'Essence Drain'],[3,'Volcano'],[5,'Ember Fusillade',undefined,'Save until level 14']],
 Support:[[1,'Controlled Destruction','Spark','Move to Volcano later'],[1,'Unleash','Contagion'],[1,'Magnified Area I','Contagion'],[1,'Concentrated Area','Volcano','While using Volcano']]},
 act2:{Skill:[[5,'Ember Fusillade',undefined,'From level 14'],[5,'Snap',undefined,'Switch together with Ice Nova'],[1,'Ice Nova',undefined,'Use level 1 if available'],[3,'Orb of Storms'],[7,'Mana Tempest',undefined,'From level 22']],
 Support:[[1,'Overabundance I','Orb of Storms'],[2,'Spell Echo','Frost Bomb'],[1,'Overabundance I','Frost Bomb','Second copy; pair with Spell Echo'],[1,'Ice Bite I','Ice Nova'],[2,'Multishot II','Ember Fusillade'],[2,'Rising Tempest','Ice Nova'],[2,'Considered Casting','Ember Fusillade'],[2,'Rising Tempest','Snap','Second copy']]},
 act3:{Skill:[[9,'Frost Wall',undefined,'After second ascendancy · level 31 · 57 INT'],[7,'Elemental Weakness','Blasphemy','After Ignagduk · 60 Spirit']],
 Support:[[1,'Spell Cascade','Frost Wall'],[1,'Spell Cascade','Frost Bomb','Second copy; after Secrets of the Orb'],[3,'Ice Bite II','Ice Nova'],[3,'Magnified Area II','Snap'],[3,'Cooldown Recovery I','Frost Bomb','Third socket']]},
 act4:{Skill:[[2,'Ice Nova',undefined,'Only if higher than the skill level and INT allows'],[10,'Frost Wall',undefined,'Only if higher than the skill level and INT allows']],
 Support:[[4,'Cooldown Recovery II','Frost Bomb'],[4,'Efficiency II','Mana Tempest'],[3,'Magnified Area II','Ice Nova','Fourth socket'],[3,'Deliberation','Frost Wall','Fourth socket']]},
 interlude:{Skill:[[2,'Ice Nova',undefined,'Only if higher than the skill level and INT allows'],[10,'Frost Wall',undefined,'Only if higher than the skill level and INT allows']],
 Support:[[1,'Clarity I','Siphon Elements','At 100 Spirit'],[3,'Harmonic Remnants II','Siphon Elements','After Clarity I']]}
 },
 targets:{
 act1:[['Contagion','Unleash','Magnified Area I'],['Volcano','Controlled Destruction','Concentrated Area']],
 act2:[['Ice Nova','Ice Bite I','Rising Tempest','Freeze'],['Snap','Magnified Area I','Rising Tempest'],['Ember Fusillade','Multishot II','Considered Casting','Controlled Destruction'],['Orb of Storms','Unleash','Overabundance I'],['Frost Bomb','Spell Echo','Overabundance I']],
 act3:[['Frost Wall','Spell Cascade','Considered Casting','Rising Tempest'],['Frost Bomb','Overabundance I','Spell Cascade','Cooldown Recovery I']],
 act4:[['Ice Nova','Ice Bite II','Rising Tempest','Freeze','Magnified Area II'],['Frost Wall','Spell Cascade','Considered Casting','Rising Tempest','Deliberation']],
 interlude:[['Siphon Elements','Clarity I','Harmonic Remnants II'],['Blasphemy','Elemental Weakness']]
 },
 swaps:{
 act1:['Controlled Destruction: Spark → Volcano → Ember Fusillade (level 14+, Skill Gem 5).','Use a staff with +spell levels and added spell damage. Fire levels help until Frost Wall.'],
 act2:['When Ice Nova + Snap are ready: move Magnified Area I from Contagion to Snap. Move Unleash to Orb of Storms.','Keep the spell staff. Optional set II: Changeling Talisman for Pounce.'],
 act3:['After Trial of Chaos, with Storm’s Recollection, level 31 and 57 INT: move Considered Casting from Ember Fusillade to Frost Wall.','Look for a Gelid Staff with +cold or all spell levels. Item level 36+ for +3–4 cold levels.'],
 act4:['Greater Jeweller’s Orb: open Ice Nova’s fourth slot first, then Frost Wall’s.','Prioritise spell levels on Gelid Staff, then extra damage, spell damage and cast speed.'],
 interlude:['At 100 Spirit: add Siphon Elements with Clarity I.','Before maps, check spell levels on your staff; keep the old one until the replacement is better.']
 }
};

// GuyThatDies, Glacial Cascade Monk Levelling 0.5.5 (mobalytics). Tiers are only given where the guide or
// our Ice Nova data states them; the remaining final supports are listed as target links.
const monkLate:DropPlan={Skill:[[0,'Glacial Cascade',undefined,'Upgrade first'],[0,'Frozen Locus',undefined,'Second upgrade']],
 Support:[[3,'Ice Bite II','Frozen Locus','Replaces Ice Bite I'],[3,'Magnified Area II','Herald of Ice','Third socket']]};
const monkFinal=[['Glacial Cascade','Concentrated Area','Cold Attunement','Elemental Armament II','Elemental Focus'],['Frozen Locus','Ice Bite II','Elemental Armament II','Freeze'],['Tempest Flurry','Shock','Lightning Attunement','Rapid Attacks II'],['Herald of Ice','Cold Attunement','Elemental Armament II','Magnified Area II'],['Frost Bomb','Potent Exposure']];
const monkLateSwap:[string,string]=['Fill new sockets toward the final links. Frozen Locus: Cold Attunement → Elemental Armament II. Hand of Chayula with Freezing Mark + Elemental Weakness by hand.','Gloves and amulet: +skill levels. Rings: flat damage. Boots: movement speed. Keep resistances and life up — the build is very squishy.'];
const monk:BuildDropPlan={
 plans:{
 act1:{Skill:[[1,'Glacial Cascade',undefined,'Renly'],[1,'Frost Bomb',undefined,'Clearfell'],[2,'Frozen Locus',undefined,'Mud Burrow'],[3,'Glacial Cascade',undefined,'Upgrade · Red Vale / Rust King'],[3,'Pounce',undefined,'Crowbell · movement'],[5,'Glacial Cascade',undefined,'Upgrade · Leitis'],[5,'Tempest Flurry',undefined,'Manor Ramparts league mechanic']],
 Support:[[1,'Concentrated Area','Glacial Cascade','The Devourer, Mud Burrow'],[1,'Cold Attunement','Glacial Cascade','Areagne, Grelwood'],[1,'Ice Bite I','Frozen Locus','Tomb of the Consort'],[1,'Cold Attunement','Frozen Locus','The Executioner'],[1,'Cold Attunement','Herald of Ice','From level 10'],[1,'Lightning Attunement','Tempest Flurry'],[1,'Shock','Tempest Flurry','Gallows · from level 14']]},
 act2:{Skill:[[0,'Glacial Cascade',undefined,'Upgrade first'],[7,'Freezing Mark',undefined,'Boss setup']],
 Support:[[2,'Elemental Armament II','Herald of Ice','Vastiri Outskirts, Raided Camp'],[2,'Elemental Armament II','Glacial Cascade','Mastodon Badlands · socket with Lesser Jeweller’s Orb'],[2,'Potent Exposure','Frost Bomb','Buried Shrines']]},
 act3:monkLate,act4:monkLate,interlude:monkLate
 },
 targets:{
 act1:[['Glacial Cascade','Concentrated Area','Cold Attunement'],['Frozen Locus','Ice Bite I','Cold Attunement'],['Tempest Flurry','Shock','Lightning Attunement'],['Herald of Ice','Cold Attunement'],['Frost Bomb'],['Pounce']],
 act2:[['Glacial Cascade','Concentrated Area','Cold Attunement','Elemental Armament II'],['Frozen Locus','Ice Bite I','Cold Attunement'],['Tempest Flurry','Shock','Lightning Attunement'],['Herald of Ice','Cold Attunement','Elemental Armament II'],['Freezing Mark'],['Frost Bomb','Potent Exposure']],
 act3:monkFinal,act4:monkFinal,interlude:monkFinal
 },
 swaps:{
 act1:['From level 3: cast Frozen Locus, then detonate it with Glacial Cascade. Herald of Ice from level 10 (30 Spirit after Freythorn).','Weapon or focus: % physical or flat damage > +skill levels. Drop the weapon once you take Hollow Palm Technique.'],
 act2:['Tempest Flurry goes to weapon set II. Boss: Freezing Mark → shock with Tempest Flurry → freeze with Frozen Locus → Glacial Cascade consumes the freeze.','Gloves and amulet: +skill levels. Rings: flat damage. Boots: movement speed. Rawhide Belt.'],
 act3:monkLateSwap,act4:monkLateSwap,interlude:monkLateSwap
 }
};

export const dropPlans:Record<string,BuildDropPlan>={'ice-nova-stormweaver':iceNova,'glacial-cascade-monk':monk};
export const pickKey=(p:DropPick)=>JSON.stringify(p.slice(0,3));
export function nextDrops(rows:DropPick[],tier:number,done:string[]){
 return rows.filter(p=>(!tier||p[0]<=tier)&&!done.includes(pickKey(p)));
}
