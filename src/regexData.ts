import affixes from './atlasAffixes.json';

export type ModGroup = 'tablets' | 'waystones' | 'relics';
export type Affix = {side: 'Prefix' | 'Suffix'; name?: string; perks: string[]};

const perkNames: [RegExp, string][] = [
  [/^(\d+)% more Pack size$/i, '+$1% размер групп'],
  [/^(\d+)% more Waystones found in Area$/i, '+$1% вейстоунов'],
  [/^(\d+)% more Rarity of Items found in this Area$/i, '+$1% редкость предметов'],
  [/^Monsters have (\d+)% more Effectiveness$/i, '+$1% сила монстров'],
  [/^(\d+)% more Magic and Rare Monsters$/i, '+$1% магических и редких'],
];

function perk(text: string) {
  for (const [pattern, label] of perkNames) if (pattern.test(text)) return text.replace(pattern, label);
  return text;
}

export function affixFor(group: ModGroup, text: string): Affix | undefined {
  if (group === 'relics') return;
  const rows = affixes[group] as Record<string, {side: string; bonus: string; name?: string}>;
  const row = rows[text.toLowerCase().replace(/[[\]]/g, '')];
  if (!row || (row.side !== 'Prefix' && row.side !== 'Suffix')) return;
  return {side: row.side, name: row.name, perks: row.bonus ? row.bonus.split(' · ').map(perk) : []};
}

const lootPattern = /rarity of items|quantity|gold|chests?|waystone|logbook|artifact|verisium|hiveblood|crystal|strongbox|essence|shrine|currency|simulacrum|splinter/i;

/** Groups mods by what a player is looking for, so a long list reads as a few short sections. */
export function modTheme(group: ModGroup, text: string, tags: string[]): string {
  if (group === 'tablets') {
    if (!tags.includes('default')) return 'mechanic';
    return lootPattern.test(text) ? 'Лут и награды' : 'Монстры и опыт';
  }
  if (group === 'waystones') {
    if (/^players|player resist|flask|recovery rate|cooldown/i.test(text)) return 'Ослабляют игрока';
    if (/cursed|patches of/i.test(text)) return 'Проклятия и земля';
    if (/life|resistances$|armoured|evasive|energy shield|threshold|effect of curses|reduced extra damage|stun buildup/i.test(text)) return 'Живучесть монстров';
    return 'Урон монстров';
  }
  return 'Моды реликвий';
}

export const themeOrder = ['Лут и награды', 'Монстры и опыт', 'mechanic', 'Урон монстров', 'Живучесть монстров',
  'Проклятия и земля', 'Ослабляют игрока', 'Моды реликвий'];

export const modeLabels = {
  required: {short: 'Нужен', long: 'Обязательный — должен быть на предмете'},
  any: {short: 'Любой', long: 'Один из группы — хватит любого отмеченного'},
  exclude: {short: 'Без', long: 'Исключить — предметы с этим модом не подсветятся'},
} as const;
