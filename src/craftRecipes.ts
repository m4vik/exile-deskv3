export const craftCategories = [
  {id: 'weapons', label: 'Weapons', icon: 'Obliterator Bow'},
  {id: 'amulets', label: 'Amulets', icon: 'Solar Amulet'},
  {id: 'rings', label: 'Rings', icon: 'Gold Ring'},
  {id: 'boots', label: 'Boots', icon: 'Daggerfoot Shoes'},
  {id: 'gloves', label: 'Gloves', icon: 'War Wraps'},
  {id: 'helmets', label: 'Helmets', icon: 'Sorcerous Tiara'},
  {id: 'jewels', label: 'Jewels', icon: 'Sapphire'},
  {id: 'tablets', label: 'Tablets', icon: 'Breach Tablet'},
  {id: 'putrefaction', label: 'Putrefaction', icon: 'Omen of Putrefaction'},
] as const;

export type CraftCategory = typeof craftCategories[number]['id'];
export type ReadyStep = {item: string; text: string; mod: string; extra?: string[]};
export type ReadyRecipe = {
  category: CraftCategory;
  title: string;
  base: string;
  requirement: string;
  baseRarity?: 'normal' | 'magic' | 'rare';
  minItemLevel?: number;
  maxItemLevel?: number;
  steps: ReadyStep[];
};

const step = (item: string, mod: string, text: string, ...extra: string[]): ReadyStep => ({item, mod, text, extra});
function recipe(category: CraftCategory, title: string, base: string, requirement: string, steps: ReadyStep[],
  settings: Pick<ReadyRecipe, 'baseRarity' | 'minItemLevel' | 'maxItemLevel'> = {}): ReadyRecipe {
  return {category, title, base, requirement, steps: [step(base, 'Base item', requirement), ...steps], ...settings};
}

const dextral = 'Omen of Dextral Exaltation';
const sinistral = 'Omen of Sinistral Exaltation';
const dextralNecromancy = 'Omen of Dextral Necromancy';
const sinistralNecromancy = 'Omen of Sinistral Necromancy';
const echoes = 'Omen of Abyssal Echoes';
const light = 'Omen of Light';
const exaltation = 'Omen of Greater Exaltation';
const catalysing = 'Omen of Catalysing Exaltation';
const annul = 'Orb of Annulment';

function putrefaction(base: string, title: string, prefixes: string, suffixes: string) {
  return recipe('putrefaction', title, base, 'Rare · not Corrupted, no Desecrated mods. Prepare sockets and quality before corrupting.', [
    step("Armourer's Scrap", '20% quality and the sockets you need', 'Max out quality and add sockets on the clean base. Insert augments only after you have judged the mods.', "Artificer's Orb"),
    step('Preserved Rib', 'Corrupted · Unrevealed Desecrated Modifiers', 'Activate Putrefaction and apply the Rib. The craft replaces the old mods and corrupts the item.', 'Omen of Putrefaction'),
    step(base, prefixes, 'Reveal the modifiers one by one at the Well of Souls. Collect suitable prefixes for this base first.'),
    step(base, suffixes, 'Fill in suffixes for your build and check the final stats before inserting augments.'),
  ], {baseRarity: 'rare', minItemLevel: 82});
}

// Adapted from the MultiTool guide library. Presets describe goals and decision points for 0.5.5.
export const extraCraftRecipes: ReadyRecipe[] = [
  recipe('weapons', 'Physical grenade crossbow', 'Siege Crossbow', 'Rare · ilvl 82+ · fractured % Physical Damage', [
    step('Chaos Orb', 'Adds # to # Physical Damage', 'Hit a high flat physical prefix next to the fractured mod.'),
    step('Perfect Exalted Orb', 'Third physical prefix', 'Restrict the addition to a prefix. Judge whether continuing is worth it with the third mod you hit.', sinistral),
    step('Greater Exalted Orb', 'Prepared suffixes', 'Leave room for Desecration. Prepare replaceable suffixes and a socket for Astrid if you are going for two crafted mods.', exaltation, "Astrid's Creativity"),
    step('Perfect Essence of Battle', 'Attack Skill and Ballista levels', 'Before the Essence and Alloy, check which suffixes may be removed. Use the matching Alloy for the target skills.', "The Runebinder's Alloy", 'Omen of Dextral Crystallisation'),
    step('Preserved Jawbone', 'Grenades Explode a second time', 'Aim the Desecration at the open suffix and look for the grenade mod in the Amanamu pool.', 'Omen of the Liege', dextralNecromancy),
  ], {baseRarity: 'rare', minItemLevel: 82}),
  recipe('weapons', 'Physical DPS Quarterstaff', 'Razor Quarterstaff', 'Rare · ilvl 82+ · fractured Physical Damage', [
    step(annul, 'Free up room for physical prefixes', 'Remove the extras by side. Check quality and sockets before using expensive orbs.'),
    step('Perfect Exalted Orb', 'Flat Physical / Hybrid Physical', 'Add physical mods on the free prefix. Judge the final pDPS before investing in suffixes.', sinistral),
    step('Exalted Orb', 'Attack Speed / Critical Hit Chance', 'Add suffixes, keeping one slot free if you plan a Desecration.', dextral),
    step('Preserved Jawbone', 'Useful Desecrated suffix', 'Reveal the options at the Well of Souls. For another attempt, remove only the Desecrated mod if the price is justified.', dextralNecromancy, echoes, light, annul),
  ], {baseRarity: 'rare', minItemLevel: 82}),
  recipe('weapons', 'Attack speed spear', 'Soaring Spear', 'Rare · ilvl 80+ · a base to fracture Attack Speed or the Speed multiplier', [
    step('Fracturing Orb', 'T1 Attack Speed or Speed Modifier Magnitudes', 'Prepare a suitable mod and weigh the fracture risk. You can start with a ready fractured base.', 'Chaos Orb', 'Divine Orb'),
    step("Astrid's Creativity", 'Prepare several crafted mods', 'Check the crafted mod limit and sockets before replacing a suffix. The original guide uses the Creativity modifier.'),
    step('Preserved Jawbone', 'T1 increased Attack Speed', 'Look for Speed in the open suffix. If the target Speed is already fractured, pick another compatible suffix.', dextralNecromancy, echoes),
    step('Sovereign Alloy', 'Augment effect and Speed', 'Check the preview of each Alloy and the side of the removed mod. Finish with a speed augment and the values you need.', 'Celestial Alloy', 'Divine Orb'),
  ], {baseRarity: 'rare', minItemLevel: 80}),
  recipe('weapons', 'Speed and crit Talisman', 'Alpha Talisman', 'Magic · a useful starting physical mod', [
    step('Greater Essence of Seeking', 'Critical Hit Chance', 'Make the talisman rare with the essence. Leave room for a suffix if you are going for Attack Speed.'),
    step('Preserved Jawbone', 'Attack Speed', 'Desecrate into a suffix. Pick only a compatible mod from those offered at the Well of Souls.', dextralNecromancy, echoes),
    step('Perfect Exalted Orb', 'Physical damage / crit', 'Fill the remaining affixes. With two free slots you can use Omen of Greater Exaltation.', exaltation),
    step("Blacksmith's Whetstone", 'Quality and final rolls', 'Check DPS and speed before an expensive finish.', 'Divine Orb'),
  ], {baseRarity: 'magic'}),
  recipe('weapons', 'Budget +5 Lightning wand', 'Attuned Wand', 'Magic · look for +5 Lightning Spell Skills and a free suffix', [
    step('Greater Essence of Seeking', 'Critical Hit Chance', 'Upgrade to Rare and add crit. Keep the key skill-level suffix.'),
    step("Astrid's Creativity", 'Prepare crafted mods', 'Use a compatible socket if you plan more than one crafted mod.'),
    step('Transcendent Alloy', 'A suitable mod from the preview', 'If you have a replaceable prefix, check Crystallisation and the Alloy effects on this base.', 'Omen of Sinistral Crystallisation'),
    step('Preserved Jawbone', 'Extra damage or a useful prefix', 'Reveal the Desecration. Compare the cost of improving it with the current version.', sinistralNecromancy, echoes),
  ], {baseRarity: 'magic'}),
  recipe('weapons', 'Fractured wand with Gain as Extra', 'Attuned Wand', 'Rare · the fractured skill levels or another key modifier you need', [
    step('Chaos Orb', 'T1/T2 Critical Hit Chance for Spells', 'Roll crit next to the locked fractured mod. First check which damage types the base can roll.'),
    step('Transcendent Alloy', 'Useful crafted prefix', 'Work through a replaceable prefix. Before applying, check the Alloy effect and the crafted mod limit.', 'Omen of Sinistral Crystallisation'),
    step('Celestial Alloy', 'Gain Damage as Extra', 'Pick the boost from this base\'s available pool without exceeding the free slots.'),
    step('Preserved Jawbone', 'Last suitable prefix', 'Aim the last Desecration, reveal it at the Well of Souls and stop on a useful mod.', sinistralNecromancy, echoes),
  ], {baseRarity: 'rare'}),
  recipe('amulets', 'Starter +2 with Spirit or Rarity', 'Solar Amulet', 'Magic · +2 to the skill group you need', [
    step('Greater Essence of Opulence', 'Suffix · (15–18)% increased Rarity of Items found', 'Upgrade the base to Rare. If you need to fill a free slot on the magic base, do it before the essence.'),
    step('Preserved Collarbone', 'Spirit / Life / Energy Shield', 'Use the free prefix for the Desecration.', sinistralNecromancy),
    step('Greater Exalted Orb', 'Resistances and useful suffixes', 'Add the missing affixes, leaving a Desecrated slot available; reveal the result at the Well of Souls.', exaltation),
  ], {baseRarity: 'magic'}),
  recipe('amulets', 'Fractured +3 to skills', 'Gold Amulet', 'Magic · +3 to the skill group you need', [
    step('Greater Essence of Opulence', 'Rare and high-tier Rarity', 'Make the item rare. Before fracturing, check how valuable the original +3 is.'),
    step('Preserved Collarbone', 'Desecration prefix', 'Add a Desecrated prefix. That mod cannot be the fracture target.', sinistralNecromancy),
    step('Fracturing Orb', 'Fracture the +3 to skills', 'Check the orb requirements and the number of regular mods. Continue this path only if the right +3 is fractured.'),
  ], {baseRarity: 'magic'}),
  recipe('amulets', 'Absent Amulet · Cast on Crit', 'Absent Amulet', 'Rare · ilvl 75–78 · look for fractured Spirit and the right Cast on Critical variant', [
    step('Chaos Orb', '+3 to Level of all Spell Skills', 'Buy a Spirit fracture or prepare one separately. Roll +3 to spells; other groups suit specific builds.'),
    step('Exalted Orb', 'Cast Speed', 'Apply Speed quality. Use the suffix Omen and Catalysing Exaltation when a slot is available.', dextral, catalysing),
    step('Preserved Collarbone', 'Energy Shield / Rarity', 'Use the free prefix. If the result is wrong, compare the cost of another attempt with Omen of Light.', sinistralNecromancy, echoes, light, annul),
    step('Perfect Flux', 'Level of the built-in Cast on Critical', 'Check Flux compatibility and the available level of the built-in skill. Finish with rolls and Instilling.', 'Divine Orb'),
  ], {baseRarity: 'rare', minItemLevel: 75, maxItemLevel: 78}),
  recipe('amulets', 'Melee amulet +4 / +5 · finish', 'Solar Amulet', 'Rare · a base with high Melee Skill levels and useful starting mods', [
    step('Exalted Orb', 'Prepared prefix', 'If needed, add a replaceable prefix while keeping the Melee Skill levels.', sinistral),
    step('Perfect Essence of Enhancement', 'Global Defences', 'Check the side of the replaceable affix. Raise the matching quality to scale the Attack mod.'),
    step('Preserved Collarbone', 'Body armour defences or another mod you need', 'Reveal the Desecration after preparing the other affixes.', echoes),
    step('Divine Orb', 'Final rolls and Instilling', 'Check the final level on the item after quality. Then pick the passive in the Instilling tab.'),
  ], {baseRarity: 'rare'}),
  recipe('amulets', 'Spirit and high resistances', 'Solar Amulet', 'Rare · high Spirit or another valuable prefix', [
    step('Exalted Orb', 'Replaceable suffix', 'Add a suffix you can replace in the next step.', dextral),
    step('Perfect Essence of Enhancement', 'Increased Global Defences', 'Check the removal side before applying.', 'Omen of Dextral Crystallisation'),
    step('Perfect Exalted Orb', 'High Resistances', 'Apply Fire or Lightning quality and add suffixes into the free slots.', dextral, catalysing),
    step('Preserved Collarbone', 'Useful last affix', 'Use a Desecration with a free slot and weigh the options at the Well of Souls.', echoes),
  ], {baseRarity: 'rare'}),
  recipe('rings', 'Breach Ring · flat cold', 'Breach Ring', 'Magic · flat fire or lightning damage to attacks and a free prefix after Rare', [
    step('Greater Essence of Opulence', 'Rarity next to the original damage', 'Upgrade the ring and check there is room to add a cold prefix.'),
    step("Tul's Catalyst", 'Cold quality', 'Apply Cold quality. Catalysing Exaltation spends the quality on one addition.', catalysing),
    step('Exalted Orb', 'Adds # to # Cold Damage to Attacks', 'Exalt while a prefix is free. On a bad hit, compare against the price of a new base.'),
    step('Preserved Collarbone', 'Useful third prefix', 'Consider a Desecration only after a successful cold hit and with a free prefix.', sinistralNecromancy),
  ], {baseRarity: 'magic'}),
  recipe('rings', 'Mana Stacking ring', 'Gold Ring', 'Rare · high flat Mana and a replaceable prefix', [
    step('Chaos Orb', '+# to maximum Mana', 'Start with strong flat Mana and the resistances you want. A base with Mana already can be bought on Trade.'),
    step('Perfect Essence of the Mind', '4–6% increased maximum Mana', 'The essence replaces a mod. Check the list of possible removals before applying.', 'Omen of Sinistral Crystallisation'),
    step('Exalted Orb', 'Intelligence / resistances', 'Add the stats you need into free suffixes. An already good ring can be finished at this step.', dextral),
  ], {baseRarity: 'rare'}),
  recipe('boots', 'Boots with 35% Movement Speed', 'Daggerfoot Shoes', 'Rare · ilvl 82+ · ideally with fractured 35% Movement Speed', [
    step('Chaos Orb', 'Deflection or resistances', 'Roll a second useful line on the fractured base.'),
    step('Greater Exalted Orb', 'High resistance', 'Add a suffix with a directional Omen if a slot is free.', dextral),
    step('Preserved Rib', 'High Evasion / Energy Shield', 'Reveal a prefix via Desecration after preparing the other rolls.', sinistralNecromancy, echoes),
    step("Armourer's Scrap", 'Quality and sockets', 'Max out defences and sockets. Don\'t invest in expensive augments before judging the finished item.', "Artificer's Orb"),
  ], {baseRarity: 'rare', minItemLevel: 82}),
  recipe('boots', 'Energy Shield boots with Spirit', 'Daggerfoot Shoes', 'Rare · ilvl 82+ · fractured flat ES or high starting ES to fracture', [
    step('Fracturing Orb', 'High flat Energy Shield', 'If there is no fracture yet, roll high ES and weigh the risk. After a failed fracture, check whether the base is still usable.'),
    step('Chaos Orb', 'High resistances', 'On a good fracture, collect useful suffixes. Leave room for speed.'),
    step('Mystic Alloy', '10–15 Spirit', 'Apply the Alloy through a replaceable suffix. Study the preview and check the Omen so you don\'t lose a useful prefix.', 'Omen of Dextral Crystallisation'),
    step('Perfect Exalted Orb', 'Movement Speed and a second ES prefix', 'Work with the remaining prefixes. Check the final ES and speed.', sinistral),
    step("Armourer's Scrap", 'Quality and sockets', 'Judge the final ES and speed, then add augments.'),
  ], {baseRarity: 'rare', minItemLevel: 82}),
  recipe('gloves', 'Deadeye · +2 Projectile Skills', 'War Wraps', 'Normal · ilvl 82+ · suitable Evasion/ES gloves and a socket for Kolr’s Hunt', [
    step("Kolr's Hunt", 'Projectile mods on gloves', 'Check the augment effect on the chosen base and insert it before rolling.'),
    step('Orb of Transmutation', '+2 to Level of all Projectile Skills', 'Roll the normal and magic base with the right operations. Confirm the line you need is in the pool.', 'Orb of Augmentation'),
    step('Regal Orb', 'Rare while keeping Projectile Skills', 'Upgrade a good Magic base to Rare. Add useful suffixes or move on to Desecration with a free slot.', dextral, 'Exalted Orb'),
    step('Preserved Rib', 'Speed, crit or another Desecrated suffix you need', 'Use the armour material, aim the Desecration and reveal the options at the Well of Souls.', dextralNecromancy, echoes),
  ], {baseRarity: 'normal', minItemLevel: 82}),
  recipe('gloves', 'Gloves · critical damage', 'Baroque Gloves', 'Rare · ilvl 82+ · a defensive base with a useful starting mod', [
    step('Chaos Orb', 'Defensive prefix and resistances', 'Prepare gloves with good base mods and one replaceable affix.'),
    step('Essence of Hysteria', '25–29% increased Critical Damage Bonus', 'Hysteria replaces a mod. Before applying, check the removal side and don\'t sacrifice a valuable line.', 'Omen of Sinistral Crystallisation'),
    step('Exalted Orb', 'Resistance or an offensive mod', 'If slots remain, add stats and compare with other gloves for your build.'),
    step("Armourer's Scrap", 'Quality and sockets', 'Add quality and suitable augments after judging the finished mods.', "Artificer's Orb"),
  ], {baseRarity: 'rare', minItemLevel: 82}),
  recipe('helmets', 'ES and rarity helmet', 'Ancestral Tiara', 'Magic · ilvl 82+ · one strong Energy Shield prefix', [
    step('Greater Essence of Opulence', 'Suffix · (15–18)% increased Rarity of Items found', 'Make the base Rare while keeping the starting Energy Shield.'),
    step('Perfect Exalted Orb', 'Energy Shield / Mana', 'Check the remaining prefix before applying the directional Omen.', sinistral),
    step('Preserved Rib', 'Second strong defensive prefix', 'Use it only with a prefix left. If none is left, stop at the current result or look at another base.', sinistralNecromancy, echoes),
    step("Armourer's Scrap", 'Quality and defences', 'Compare the final ES values with helmets on Trade.'),
  ], {baseRarity: 'magic', minItemLevel: 82}),
  recipe('jewels', 'Sapphire · 5 Energy Shield mods', 'Sapphire', 'Rare · two ES prefixes you need, 4 mods, not Corrupted', [
    step('Potent Liquid Contempt', '+1 Prefix Modifier allowed', 'You need the extra prefix. If the liquid gave the suffix limit instead, stop and check the state.'),
    step('Preserved Cranium', 'Third ES prefix', 'Aim the Desecration at a prefix and reveal the options. A good third prefix must be kept before removing the expansion.', sinistralNecromancy, echoes, light, annul),
    step(annul, 'Keep the three target prefixes', 'Remove extra suffixes one by one. Before repeating Exalt/Chaos, check the mod count and limits.', 'Omen of Dextral Annulment', 'Exalted Orb'),
    step('Potent Liquid Ferocity', 'Increased Effect of Prefix Modifiers', 'Verify the result text on the Sapphire. After the replacement, check which suffix remains.'),
  ], {baseRarity: 'rare'}),
  recipe('jewels', 'Diamond · ES and offensive stats', 'Diamond', 'Rare · two useful prefixes, ideally a fractured key ES mod', [
    step('Fracturing Orb', 'Key Energy Shield', 'Choose the mod the jewel is built around in advance. Diamond has a wider pool; a good fracture can be bought.'),
    step('Potent Liquid Contempt', '+1 Prefix Modifier allowed', 'Prepare a full jewel and continue only with the prefix expansion.'),
    step('Preserved Cranium', 'ES + a suitable hybrid prefix', 'Use a directional Desecration and weigh the options at the Well of Souls.', sinistralNecromancy, echoes),
    step('Potent Liquid Ferocity', 'Prefix boost', 'Before applying, check the effect specifically on Diamond and which modifiers risk being replaced.'),
  ], {baseRarity: 'rare'}),
  recipe('jewels', 'Emerald · three crit suffixes', 'Emerald', 'Rare · fractured Critical Damage Bonus and a useful second suffix', [
    step('Chaos Orb', 'Critical Hit Chance or Attack Speed', 'Roll a second suffix on the fractured base. Fill the remaining regular slots before the liquid.', 'Exalted Orb'),
    step('Potent Liquid Contempt', '+1 Suffix Modifier allowed', 'Continue after the suffix expansion. If you got the prefix limit, check whether the original good mod survived.'),
    step('Preserved Cranium', 'Third strong suffix', 'Reveal a Desecration on the right side. Repeat only if the cost is justified and a bad Desecrated mod can be safely removed.', dextralNecromancy, echoes, light, annul),
    step(annul, 'Remove the helper expansion', 'With three target suffixes in place, remove the replaceable prefix with a directional Annul; check all possible targets.', 'Omen of Sinistral Annulment'),
  ], {baseRarity: 'rare'}),
  recipe('jewels', 'Time-Lost · third suffix and radius', 'Time-Lost Sapphire', 'Rare · 4 mods, two suffixes you need, not Corrupted or Desecrated', [
    step('Ancient Potent Liquid Contempt', '+1 Suffix Modifier allowed', 'Use the Ancient version for Time-Lost. If you get the prefix expansion, check the new base.'),
    step('Preserved Cranium', 'Cast Speed / Critical Damage Bonus', 'Reveal the third suffix. On a bad outcome, remove the Desecrated mod and repeat the cycle if the budget allows.', dextralNecromancy, echoes, light, annul),
    step(annul, 'Keep the good suffixes', 'Remove the extra prefix with a directional Annulment. Check the mod count before each next operation.', 'Omen of Sinistral Annulment'),
    step('Ancient Potent Liquid Melancholy', 'Upgrades Radius to Very Large', 'Check whether the final radius suits the chosen tree socket, and read the possible mod replacement.'),
  ], {baseRarity: 'rare'}),
  recipe('tablets', 'Breach · additional rare monsters', 'Breach Tablet', 'Rare · 10 uses, not Corrupted', [
    step('Chaos Orb', 'Unstable Breaches spawn additional Rare Monsters when Stabilised', 'Roll the suffix you need on cheap bases. Set a Chaos limit per tablet in advance.'),
    step('Chaos Orb', 'Tablet Effectiveness / Monster Rarity / Pack Size', 'Keep good combinations. Each further replacement can remove a key mod you already have.'),
    step('Divine Orb', 'Top value of the extra monster count', 'Only on a finished pair of useful mods, compare the price of a top roll with the current one.'),
  ], {baseRarity: 'rare'}),
  recipe('tablets', 'Abyss · Rare Monsters and Effectiveness', 'Abyss Tablet', 'Rare · 10 uses, not Corrupted', [
    step('Chaos Orb', 'Additional Rare Monsters are spawned from Abysses in Map', 'Look for the rare monster suffix on an affordable tablet.'),
    step('Chaos Orb', 'Abyssal Effectiveness / additional Abyss', 'Check the combination with a useful second line. If the main mod hit and the second is good enough, keep the tablet or roll another.'),
    step('Divine Orb', 'High numeric roll', 'Check the range of that mod and the price. You can build an exact Trade query in “Atlas / Trade”.'),
  ], {baseRarity: 'rare'}),
  putrefaction('Daggerfoot Shoes', 'Putrefaction · boots', 'Movement Speed and defensive prefixes', 'Deflection, resistances or the attributes you need'),
  putrefaction('Silk Robe', 'Putrefaction · body armour', 'High ES and Spirit for your build', 'Resistances or attributes'),
  putrefaction('War Wraps', 'Putrefaction · gloves', 'Evasion and Energy Shield combo', 'Resistances, attributes or an offensive mod'),
  putrefaction('Ancestral Tiara', 'Putrefaction · helmet', 'Flat Energy Shield + % ES', 'Resistances and useful suffixes'),
];

export const craftRecipes: ReadyRecipe[] = [
  {
    category: 'weapons',
    base: 'Obliterator Bow', title: 'Physical bow', requirement: 'Magic · a free prefix and suffix for the next steps',
    steps: [
      {item: 'Obliterator Bow', text: 'Pick a magic base with a useful starting mod. Check the free affixes.', mod: 'The starting mod is kept when upgrading to Rare'},
      {item: 'Greater Essence of Abrasion', text: 'Upgrade Magic to Rare with the essence.', mod: 'Adds # to # Physical Damage'},
      {item: 'Preserved Jawbone', extra: ['Omen of the Sovereign', 'Omen of Dextral Necromancy'], text: 'With a free suffix, activate both Omens, apply the Jawbone and check the options at the Well of Souls.', mod: 'Target · (8–13)% increased Attack Speed · Ulaman suffix'},
      {item: 'Perfect Exalted Orb', extra: ['Omen of Greater Exaltation'], text: 'If two suitable affixes are free, use the Omen and Exalt. With one free slot, Exalt on its own.', mod: 'Targets · Physical Damage, Attack Speed, Critical Hit Chance'},
    ],
  },
  {
    category: 'weapons',
    base: 'Obliterator Bow', title: 'Crit bow', requirement: 'Magic · room for an essence and Desecration',
    steps: [
      {item: 'Obliterator Bow', text: 'Pick a magic base with a useful physical prefix and a free suffix.', mod: 'Adds # to # Physical Damage'},
      {item: 'Greater Essence of Seeking', text: 'Apply the essence to the magic bow. If there is no room for a suffix afterwards, stop and check the current mods.', mod: '#% increased Critical Hit Chance'},
      {item: 'Preserved Jawbone', extra: ['Omen of the Sovereign', 'Omen of Dextral Necromancy'], text: 'Aim the Desecration at a suffix and check the options at the Well of Souls.', mod: 'Target · (8–13)% increased Attack Speed · Ulaman suffix'},
      {item: 'Perfect Exalted Orb', text: 'With a free affix, finish the bow with an Exalt. Compare the final physical DPS with bows available on Trade.', mod: 'Random mod'},
    ],
  },
  {
    category: 'rings',
    base: 'Gold Ring', title: 'Flat damage ring', requirement: 'Magic · high starting damage to attacks',
    steps: [
      {item: 'Gold Ring', text: 'Pick a magic ring with high flat fire or lightning damage to attacks and a free suffix.', mod: 'Adds # to # Fire or Lightning Damage to Attacks'},
      {item: 'Greater Essence of Opulence', text: 'Upgrade the ring to Rare with the rarity essence. Check that a prefix is still free for the next target.', mod: '#% increased Rarity of Items found'},
      {item: "Tul's Catalyst", extra: ['Omen of Catalysing Exaltation'], text: 'Apply quality with the cold catalyst. Then activate the Omen and use an Exalted Orb to boost the weight of cold mods.', mod: 'Target · Adds # to # Cold Damage to Attacks'},
      {item: 'Exalted Orb', text: 'Judge the result and add the remaining mods only if a random outcome is acceptable.', mod: 'Targets · maximum Life, elemental Resistances'},
    ],
  },
  {
    category: 'helmets',
    base: 'Sorcerous Tiara', title: 'Energy Shield helmet', requirement: 'Normal · item level 82+',
    baseRarity: 'normal', minItemLevel: 82,
    steps: [
      {item: 'Sorcerous Tiara', text: 'Pick an uncorrupted white base, ilvl 82+. This base has 70 Energy Shield before mods and quality.', mod: 'Energy Shield: 70'},
      {item: 'Perfect Orb of Transmutation', text: 'Make the helmet magic. Keep the base with a useful early mod, otherwise start over with another base.', mod: 'Targets · +# to maximum Energy Shield, #% increased Energy Shield'},
      {item: 'Perfect Regal Orb', text: 'Upgrade a suitable magic base to Rare and judge the added mod. With weak early rolls, stop before expensive orbs.', mod: 'Targets · Energy Shield, Mana, Intelligence or Resistances'},
      {item: 'Perfect Exalted Orb', extra: ['Omen of Greater Exaltation'], text: 'Check the free affixes. With two free slots you can use the Omen together with an Exalt.', mod: 'Random additional mods'},
    ],
  },
  ...extraCraftRecipes,
];
