import {combineSearchPatterns, type SearchCondition} from './searchQuery.ts';

export const regexLibraryKey = 'regex-library-v1';
export const unfiledRegex = 'Без категории';
export const regexCategoryCommands = ['regex-category-1', 'regex-category-2', 'regex-category-3'] as const;
export type RegexCategoryCommand = typeof regexCategoryCommands[number];
export const vendorRegexCategory = 'Вендоры';
const legacyPresetCategory = 'Готовые пресеты';
export const standardRegexCategories = [vendorRegexCategory, 'Карты', 'Таблетки', 'Реликвии'];
export type RegexRule = {label: string; pattern: string; mode: SearchCondition};
export type RegexEntry = {id: string; title: string; category: string; query: string; description?: string; favorite?: boolean; baseQuery?: string; rules?: RegexRule[]};

export function withRegexRules(entry: RegexEntry, rules: RegexRule[]) {
  const baseQuery = entry.baseQuery ?? entry.query;
  const patterns = (mode: SearchCondition) => rules.filter(rule => rule.mode === mode).map(rule => rule.pattern);
  const conditions = combineSearchPatterns(patterns('required'), patterns('any'), patterns('exclude'));
  return {...entry, baseQuery, rules, query: conditions ? [baseQuery.trim(),conditions].filter(Boolean).join(' ') : baseQuery};
}
export type RegexLibrary = {
  entries: RegexEntry[];
  quickId: string;
  quickKey?: string;
  favoriteKeys?: Record<string,string>;
  categoryKeys?: Record<string,string>;
  customCategories?: string[];
  menuCategory: string;
  categoriesByShortcut: Partial<Record<RegexCategoryCommand, string>>;
};

export function normalizeRegexShortcut(shortcut: string) {
  const parts = shortcut.trim().toUpperCase().split('+');
  const key = parts.pop() ?? '';
  const modifiers = ['CTRL','ALT','SHIFT'];
  if (!key && !parts.length) return '';
  const functionKey = /^F(?:[1-9]|1\d|2[0-4])$/.test(key);
  if (!parts.length && key === 'F2') throw Error('F2 переключает широкий экран.');
  if (new Set(parts).size !== parts.length || parts.some(part => !modifiers.includes(part)) ||
      !(functionKey || (parts.length ? /^(?:[A-Z0-9]|SPACE)$/ : /^\d$/).test(key))) {
    throw Error('Выбери цифру, F-клавишу или сочетание с Ctrl, Alt, Shift.');
  }
  const labels = ['Ctrl','Alt','Shift'];
  return [...labels.filter((_,index) => parts.includes(modifiers[index])),key === 'SPACE' ? 'Space' : key].join('+');
}

export function assignRegexShortcut(library: RegexLibrary, kind: 'main' | 'favorite' | 'category', target: string, shortcut: string): RegexLibrary {
  const key = normalizeRegexShortcut(shortcut);
  const favorites = {...library.favoriteKeys};
  const categories = {...library.categoryKeys};
  if (kind === 'favorite') delete favorites[target];
  if (kind === 'category') delete categories[target];
  if (key && ((kind !== 'main' && library.quickKey === key) ||
      Object.values(favorites).includes(key) || Object.values(categories).includes(key))) {
    throw Error('Эта клавиша уже назначена.');
  }
  if (kind === 'favorite' && key) favorites[target] = key;
  if (kind === 'category' && key) categories[target] = key;
  return {...library, quickKey:kind === 'main' ? key : library.quickKey, favoriteKeys:favorites, categoryKeys:categories};
}

export function organizeRegexLibrary(library: RegexLibrary, vendorPresets: Record<string, string>): RegexLibrary {
  const entries = library.entries.map(entry => entry.category === legacyPresetCategory &&
    entry.id === 'preset:' + entry.title && Object.hasOwn(vendorPresets, entry.title)
    ? {...entry,category:vendorRegexCategory} : entry);
  if (entries.some(entry => entry.category === legacyPresetCategory)) return {...library,entries};
  const category = (value:string) => value === legacyPresetCategory ? vendorRegexCategory : value;
  const categoryKeys = {...library.categoryKeys};
  const previousKey = categoryKeys[legacyPresetCategory];
  if (previousKey && !categoryKeys[vendorRegexCategory]) categoryKeys[vendorRegexCategory] = previousKey;
  delete categoryKeys[legacyPresetCategory];
  return {...library, entries, categoryKeys, menuCategory:category(library.menuCategory),
    categoriesByShortcut:Object.fromEntries(Object.entries(library.categoriesByShortcut).map(([command,value]) => [command,category(value)]))};
}

export function initialRegexLibrary(builtIn: Record<string, string>, saved: Record<string, string>): RegexLibrary {
  return {
    entries: Object.entries({...builtIn, ...saved}).flatMap(([title, query]) => typeof query === 'string' && query.trim()
      ? [{id: 'preset:' + title, title, query, category: Object.hasOwn(saved, title) ? unfiledRegex : legacyPresetCategory}]
      : []),
    quickId: '',
    menuCategory: '',
    categoriesByShortcut: {},
  };
}

export function regexCategories(library: RegexLibrary) {
  return [...new Set([...(library.customCategories ?? []), ...library.entries.map(entry => entry.category)])].sort((a,b) => a.localeCompare(b, 'ru'));
}

export function saveRegexEntry(library: RegexLibrary, entry: RegexEntry): RegexLibrary {
  const title = entry.title.trim();
  const category = entry.category.trim() || unfiledRegex;
  if (!title || !entry.query.trim()) throw Error('Укажи название и regex.');
  if (/[\r\n\0]/.test(entry.query)) throw Error('Для поиска в игре нужна одна строка.');
  const existing = library.entries.some(item => item.id === entry.id);
  const cleaned = {...entry, title, category};
  return {...library, entries: existing ? library.entries.map(item => item.id === entry.id ? cleaned : item) : [...library.entries, cleaned]};
}

export function removeRegexEntry(library: RegexLibrary, id: string): RegexLibrary {
  const withoutBinding = assignRegexShortcut(library,'favorite',id,'');
  return {...withoutBinding, entries: library.entries.filter(entry => entry.id !== id), quickId: library.quickId === id ? '' : library.quickId};
}

export function regexCategoryForShortcut(library: RegexLibrary, command: string) {
  if (command.startsWith('regex-custom:')) {
    const category = command.slice('regex-custom:'.length);
    if (category === legacyPresetCategory && library.categoryKeys?.[vendorRegexCategory] &&
        !library.categoryKeys?.[legacyPresetCategory] && !regexCategories(library).includes(legacyPresetCategory)) {
      return vendorRegexCategory;
    }
    return category;
  }
  if (command === 'regex-menu') return library.menuCategory;
  return library.categoriesByShortcut[command as RegexCategoryCommand] ?? '';
}
