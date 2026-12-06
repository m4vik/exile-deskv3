import {compareItems} from './itemComparison.ts';

const rarities = new Map([
  ['normal', 'Обычный'], ['magic', 'Магический'], ['rare', 'Редкий'], ['unique', 'Уникальный'],
  ['currency', 'Валюта'], ['gem', 'Камень'], ['обычный', 'Обычный'], ['магический', 'Магический'],
  ['редкий', 'Редкий'], ['уникальный', 'Уникальный'], ['валюта', 'Валюта'], ['камень', 'Камень'],
]);

function category(itemClass: string) {
  if (/jewel|самоцвет/i.test(itemClass)) return 'UniqueJewels';
  if (/flask|фласк/i.test(itemClass)) return 'UniqueFlasks';
  if (/charm|оберег/i.test(itemClass)) return 'UniqueCharms';
  if (/tablet|таблич/i.test(itemClass)) return 'UniqueTablets';
  if (/bow|staff|staves|wand|spear|mace|sceptre|axe|sword|скипетр|лук|арбалет|посох|жезл|булав|копь|топор|меч/i.test(itemClass)) return 'UniqueWeapons';
  if (/armou?r|helmet|boots|gloves|shield|buckler|брон|доспех|шлем|перчат|сапог|щит/i.test(itemClass)) return 'UniqueArmours';
  return 'UniqueAccessories';
}

export function parseItemPreview(input: string) {
  const raw = input.replace(/^\uFEFF/, '').trim();
  if (!raw || raw.length > 32_768) return null;
  const [first] = raw.split(/^[-]{4,}[ \t]*\r?$/m);
  const header = first.split(/\r?\n/).map(line => line.trim());
  const rarityIndex = header.findIndex(line => /^(?:Rarity|Редкость):\s*\S/i.test(line));
  if (rarityIndex < 0) return null;
  const rarity = rarities.get(header[rarityIndex].split(':')[1].trim().toLowerCase());
  const itemClass = header.find(line => /^(?:Item Class|Класс предмета|Класс предметов):/i.test(line))?.split(':')[1].trim() ?? '';
  const titles = header.slice(rarityIndex + 1).filter(line => line && !line.includes(':'));
  if (!rarity || !titles[0]) return null;
  const itemLevel = raw.match(/^(?:Item Level|Уровень предмета):\s*(\d+)\s*$/im)?.[1];
  const lines = raw.split(/\r?\n/).map(line => line.trim());
  const flags = [];
  if (lines.some(line => /^(?:Corrupted|Оскверн[её]н(?:о|а)?)$/i.test(line))) flags.push('Осквернён');
  if (lines.some(line => /^(?:Unidentified|Неопознан(?:о|а)?)$/i.test(line))) flags.push('Не опознан');
  return {
    raw, rarity, itemClass, category: category(itemClass), name: titles[0], base: titles[1] ?? '',
    itemLevel, flags, stats: compareItems(raw, raw),
  };
}
