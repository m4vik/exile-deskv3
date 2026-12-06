import type {Step} from './native';

// Patch 1.0 editable campaign template for Acts 5–6.
// Exact Client.txt zone IDs can be filled in directly in the route editor once PoE 2 1.0 releases.
export const actFiveSixTemplate: Step[] = [
  {name: 'Act 5 · Reach the Act 5 town', zone: '', hint: '1.0 template: check resistances after the Act 4 penalty, refresh flasks and check vendors for a weapon base. Set the zone code in the editor after 1.0 releases.'},
  {name: 'Act 5 · Opening zones and first quest', zone: '', hint: 'Grab early waypoints and check the side boss for a permanent bonus (skill points / resistances). Split manually.'},
  {name: 'Act 5 · Return to town and upgrade gems', zone: '', hint: 'Turn in quests in one visit, check 4–5 link supports and Spirit gems.'},
  {name: 'Act 5 · Act 5 final boss', zone: '', hint: 'Check the relevant resistance cap and refresh your life flask before the arena. Split after the kill.'},
  {name: 'Act 6 · Reach the Act 6 town', zone: '', hint: 'Check the new resistance penalty, look at vendors for level 60+ bases and runes.'},
  {name: 'Act 6 · Key bonuses and ascendancy', zone: '', hint: 'Finish the required passive point quests and get ready for the 3rd ascendancy if your build needs it.'},
  {name: 'Act 6 · Final assault and campaign boss', zone: '', hint: 'Before the final arena check 75% elemental resistances and single-target damage.'},
  {name: 'Enter the Atlas (1.0)', zone: '', hint: 'Talk to the epilogue NPC and unlock the Map Device. Split to finish the run.'},
];
