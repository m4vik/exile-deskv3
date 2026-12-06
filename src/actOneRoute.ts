import type {Step} from './native';
import zones from '../shared/campaignZones.json' with {type:'json'};

export function displayZone(code:string){
 const name=zones[code as keyof typeof zones];
 return name?name+' ('+code+')':code;
}

// Route and timing of town stops adapted from GuyThatDies' Act 1 guide.
export const actOneRoute:Step[]=[
 {name:'Reach the encampment',zone:'Clearfell Encampment',mini:"Kill the Bloated Miller → Skill Gem",hint:'On the Riverbank grab a weapon and gem, defeat The Bloated Miller and enter the encampment.'},
 {name:'Leave for Clearfell',zone:'Clearfell',mini:"Talk to Renly → Skill Gem",hint:'Collect the starting reward and check vendors for a weapon, flask and boots before leaving.'},
 {name:'Reach the Grelwood',zone:'The Grelwood',mini:"Kill Beira → +10% Cold Resistance",hint:'Defeat Beira, take the reward and look for the way into the Grelwood.'},
 {name:'Enter the Red Vale',zone:'The Red Vale',mini:"Activate waypoint • Follow the river",hint:'Take the Grelwood waypoint. The river helps you find the exit to the Red Vale.'},
 {name:'Return to Renly',zone:'Clearfell Encampment',mini:"Activate 3 obelisks • Kill the Rust King",hint:'In the Red Vale activate three obelisks, defeat the Rust King and return to town with the quest items.'},
 {name:'Return to the Grelwood',zone:'The Grelwood',mini:"Give quest items to Renly → Runed Spikes",hint:'Hand the items to Renly and get the spikes. If you need an upgrade, check the vendor on the same visit.'},
 {name:'Enter the Grim Tangle',zone:'The Grim Tangle',mini:"Use spikes at the Tree of Souls",hint:'Follow the glowing roots to the Tree of Souls and use the spikes. Orange mushrooms help find the path.'},
 {name:'Enter the cemetery',zone:'Cemetery of the Eternals',mini:"Find the cemetery exit",hint:'In the Grim Tangle look for the exit in the direction the zone opens up.'},
 {name:'Collect a key from both tombs',zone:'',mini:"Collect both tomb keys",hint:'Find the Tomb of the Consort and the Mausoleum of the Praetor, in any order. Split manually after both keys.'},
 {name:'Enter the Hunting Grounds',zone:'Hunting Grounds',mini:"Open the gate • Kill Lachlann",hint:'Open the gate, defeat Lachlann and continue through the cemetery exit.'},
 {name:'Enter Freythorn',zone:'Freythorn',mini:"Activate waypoint",hint:'Take the waypoint and find the way to Freythorn. You need the waypoint to come back after the reward.'},
 {name:'Return to the Hunting Grounds',zone:'Hunting Grounds',mini:"Complete rituals • Kill the King in the Mists → +30 Spirit",hint:'Complete the rituals and defeat the King in the Mists, then go back to the waypoint.'},
 {name:'Enter the Ogham Farmlands',zone:'Ogham Farmlands',mini:"Find the farm exit",hint:'Find the exit from the Hunting Grounds to the farmlands.'},
 {name:'Enter Ogham Village',zone:'Ogham Village',mini:"Pick up Una’s Lute",hint:'Pick up Una’s Lute and continue to the village.'},
 {name:'Turn in quests and upgrade gear',zone:'Clearfell Encampment',mini:"Collect Renly’s tools • Turn in lute and tools",hint:'Collect Renly’s tools and portal back. Turn in the lute and tools, check your weapon and flask before the Executioner.'},
 {name:'Return to Ogham Village',zone:'Ogham Village',mini:"Take your return portal",hint:'Use the portal back to the village.'},
 {name:'Enter the Manor Ramparts',zone:'The Manor Ramparts',mini:"Kill the Executioner • Free Leitis",hint:'Defeat the Executioner, free Leitis and talk to her before leaving.'},
 {name:'Enter Ogham Manor',zone:'Ogham Manor',mini:"Optional: Loot the gallows → Support Gem",hint:'On the ramparts, grab the support gem from the gallows if you need it.'},
 {name:'Defeat Geonor',zone:'',mini:"Optional: Kill Candlemass (floor 1) → +20 Maximum Life • Kill Count Geonor (floor 3) • Return to town · Speak to the Hooded One",hint:'Take the Candlemass bonus if it is part of your route. Go down to Geonor and split on the kill.'},
];
