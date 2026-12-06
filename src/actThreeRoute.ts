import type {Step} from './native';

// Main progression for 0.5.5, adapted from Domistae's Sandswept to Ziggurat.
export const actThreeRoute:Step[]=[
 {name:'Enter the Sandswept Marsh',zone:'Sandswept Marsh',mini:"Return to caravan • Speak to Asala",hint:'After Jamanra return to the caravan and pick the Sandswept Marsh with Asala.'},
 {name:'Enter the Ziggurat Encampment',zone:'Ziggurat Encampment',mini:"Speak to the Hooded One",hint:'Talk to the Hooded One and reach the encampment. Rootdredge can be skipped if you don’t need the gem.'},
 {name:'Enter the Jungle Ruins',zone:'Jungle Ruins',mini:"Talk to Alva and Oswald",hint:'Talk to Alva, Oswald and the Hooded One. Check Servi for a flask before leaving.'},
 {name:'Enter the Infested Barrens',zone:'Infested Barrens',mini:"Optional: Kill Silverfist for skill points",hint:'In the Jungle Ruins talk to the explorers at the camps for directions. If needed, take the Silverfist points and the poison from the Venom Crypts.'},
 {name:'Enter the Chimeral Wetlands',zone:'Chimeral Wetlands',mini:"Find Alva • Activate waypoint",hint:'Find Alva and the nearby waypoint, then head to the Wetlands.'},
 {name:'Enter Jiquani’s Machinarium',zone:"Jiquani's Machinarium",mini:"Kill Xyclucian → Trial of Chaos token",hint:'Defeat Xyclucian and find the way past the boss. If you plan to do the Trial of Chaos, take the Ultimatum and unlock the waypoint.'},
 {name:'Enter Jiquani’s Sanctum',zone:"Jiquani's Sanctum",mini:"Place small cores • Optional: Kill Blackjaw",hint:'Use a small core on the altar near Alva. Look for the next cores at opposite ends of the zone. Blackjaw can be killed on the way for fire resistance.'},
 {name:'Return to the Jungle Ruins',zone:'Jungle Ruins',mini:"Activate both generators • Kill Zicoatl → Large Soul Core",hint:'In the Sanctum activate both generators, return to the large core, defeat Zicoatl and take the core.'},
 {name:'Enter the Matlan Waterways',zone:'The Matlan Waterways',mini:"Place the Large Soul Core",hint:'Place the large core in the altar in the Jungle Ruins to open the waterways.'},
 {name:'Enter the Azak Bog',zone:'The Azak Bog | Azak Bog',mini:"Step on pressure plates • Take the bog exit",hint:'Step on the pressure plates along the way. Look for the side entrance to the bog from the Waterways.'},
 {name:'Return to town with the Ignagduk reward',zone:'Ziggurat Encampment',mini:"Kill Ignagduk → Spirit",hint:'Defeat Ignagduk, take the Spirit bonus and return to the encampment.'},
 {name:'Enter the Drowned City',zone:'The Drowned City',mini:"Speak to Servi and Alva • Take the lower exit",hint:'In one visit turn in rewards to Servi, talk to Alva below and leave through the lower passage.'},
 {name:'Enter the Apex of Filth',zone:'Apex of Filth',mini:"Optional: Unlock Molten Vault waypoint",hint:'Unlock the Molten Vault waypoint if you need the workbench. Mektul can wait until your build is stronger.'},
 {name:'Return with the Temple Door Idol',zone:'Ziggurat Encampment',mini:"Kill the Queen of Filth → Temple Door Idol",hint:'In the Apex take the narrow passage with the checkpoint. Defeat the Queen of Filth, take the idol and return to Alva.'},
 {name:'Enter the Temple of Kopec',zone:'Temple of Kopec',mini:"Speak to Alva • Open temple door",hint:'Talk to Alva and go through the door behind her.'},
 {name:'Enter Utzaal',zone:'Utzaal',mini:"Kill Ketzuli • Take the time portal",hint:'Defeat Ketzuli. After the dialogue and returning to town, use the portal to the past, then go down to Utzaal.'},
 {name:'Enter Aggorat',zone:'Aggorat',mini:"Follow the road • Kill Viper Napuatzi",hint:'Stay on the paved road to Viper Napuatzi. If you want the skill point bonus, watch for the Sacrificial Heart.'},
 {name:'Enter the Black Chambers',zone:'The Black Chambers',mini:"Optional: Offer the Sacrificial Heart",hint:'If you have the heart, use the sacrificial altar. Then look for the Black Chambers exit at the edge of the pyramid.'},
 {name:'Defeat Doryani',zone:'',mini:"Kill Doryani",hint:'Go through the Black Chambers and split on the Doryani kill.'},
];
