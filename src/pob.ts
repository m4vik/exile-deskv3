import {parsePobBuildXml, type PobBuildProfile} from '../shared/pobBuild';

export async function decodePobXml(text: string): Promise<string> {
  let xml = text.trim();
  if (!xml.startsWith('<')) {
    const bytes = Uint8Array.from(atob(xml.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    xml = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
  }
  return xml;
}

export async function openPob(text: string) {
  const xml = await decodePobXml(text);
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const build = doc.querySelector('PathOfBuilding > Build');
  if (!build || doc.querySelector('parsererror')) throw Error('Expected an export code or XML from PoB2');
  const title = [build.getAttribute('className'), build.getAttribute('ascendClassName')].filter(Boolean).join(' · ') || 'PoB2';
  return {doc, title, xml};
}

export async function readPobProfile(input: string): Promise<PobBuildProfile> {
  const xml = await decodePobXml(input);
  return parsePobBuildXml(xml);
}

export type GearSet = {id: string; title: string; weaponSet?: 1 | 2; slots: {name: string; text: string}[]};
export type PobGear = {title: string; active: string; sets: GearSet[]; sourceXml?: string};

export async function readPobGear(input: string): Promise<PobGear> {
  const {doc, title, xml} = await openPob(input);
  const {active, sets} = getPobGearSets(doc);
  if (!sets.some(set => set.slots.length)) throw Error('The build has no items assigned to slots.');
  return {title, active, sets, sourceXml: xml};
}

export function getPobGearSets(doc: Document): {active: string; sets: GearSet[]} {
  const items = doc.querySelector('PathOfBuilding > Items');
  if (!items) return {active: '', sets: []};
  const weaponFallback = doc.querySelector('PathOfBuilding > Build')?.getAttribute('activeWeaponSet') === '2' ? 2 : 1;
  const texts = new Map([...items.querySelectorAll(':scope > Item')].map(item => [item.getAttribute('id'), item.textContent?.trim() ?? '']));
  const groups = [...items.querySelectorAll(':scope > ItemSet')];
  const sets = (groups.length ? groups : [items]).map((group, i): GearSet => ({
      id: group.getAttribute('id') ?? String(i + 1),
      title: group.getAttribute('title') || 'Set ' + (i + 1),
      weaponSet: group.hasAttribute('useSecondWeaponSet')
        ? group.getAttribute('useSecondWeaponSet') === 'true' ? 2 : 1
        : weaponFallback,
      slots: [...group.querySelectorAll(':scope > Slot')].flatMap(slot => {
        const name = slot.getAttribute('name'),
          id = slot.getAttribute('itemId');
        const text = id && id !== '0' ? texts.get(id) : undefined;
        return name && text ? [{name, text}] : [];
      }),
    }));
  const active = items.getAttribute('activeItemSet');
  return {active: sets.some(set => set.id === active) ? active! : sets[0].id, sets};
}

export const SAMPLE_POB_DEMO_XML = `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding>
  <Build level="72" className="Ranger" ascendClassName="Deadeye" mainSocketGroup="1" activeWeaponSet="1">
    <PlayerStat stat="FullDPS" value="48200" />
    <PlayerStat stat="TotalEHP" value="11400" />
    <PlayerStat stat="Life" value="1940" />
    <PlayerStat stat="EnergyShield" value="410" />
    <PlayerStat stat="Evasion" value="6200" />
    <PlayerStat stat="FireResist" value="75" />
    <PlayerStat stat="ColdResist" value="75" />
    <PlayerStat stat="LightningResist" value="72" />
    <PlayerStat stat="ChaosResist" value="18" />
  </Build>
  <Tree activeSpec="1">
    <Spec title="Deadeye Lightning Arrow · Campaign → Atlas" nodes="1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74" />
  </Tree>
  <Skills activeSkillSet="1">
    <SkillSet id="1">
      <Skill enabled="true" slot="Weapon 1" label="Clear">
        <Gem nameSpec="Lightning Arrow" level="1" enabled="true" />
        <Gem nameSpec="Martial Tempo" level="2" enabled="true" skillId="SupportMartialTempo" />
        <Gem nameSpec="Scattershot" level="3" enabled="true" skillId="SupportScattershot" />
        <Gem nameSpec="Primal Armament" level="6" enabled="true" skillId="SupportPrimalArmament" />
      </Skill>
      <Skill enabled="true" slot="Body Armour" label="Single target">
        <Gem nameSpec="Lightning Rod" level="2" enabled="true" />
        <Gem nameSpec="Orb of Storms" level="5" enabled="true" />
        <Gem nameSpec="Herald of Thunder" level="8" enabled="true" />
        <Gem nameSpec="Cast on Shock" level="11" enabled="true" />
      </Skill>
      <Skill enabled="true" slot="Boots" label="Mobility and defence">
        <Gem nameSpec="Wind Dancer" level="6" enabled="true" />
        <Gem nameSpec="Voltaic Mark" level="13" enabled="true" />
        <Gem nameSpec="Grim Feast" level="15" enabled="true" />
      </Skill>
    </SkillSet>
  </Skills>
  <Items activeItemSet="1">
    <Item id="1">
Rarity: Rare
Storm Song
Expert Dualstring Bow
--------
Physical Damage: 85-165
Elemental Damage: 40-110
Attacks per Second: 1.38
Critical Hit Chance: 6.5%
--------
+2 to Level of all Projectile Skills
+55 to maximum Life
+28% to Lightning Resistance
    </Item>
    <Item id="2">
Rarity: Rare
Gale Stride
Expert Boots
--------
Evasion Rating: 245
Energy Shield: 62
--------
30% increased Movement Speed
+74 to maximum Life
+34% to Cold Resistance
+29% to Fire Resistance
    </Item>
    <ItemSet id="1" title="Atlas · Start">
      <Slot name="Weapon 1" itemId="1" />
      <Slot name="Boots" itemId="2" />
    </ItemSet>
  </Items>
</PathOfBuilding>`;
