import {combineSearchPatterns, type SearchCondition} from './searchQuery.ts';

export const regexLibraryKey = 'regex-library-v1';
export const unfiledRegex = 'Uncategorized';
export const regexCategoryCommands = ['regex-category-1', 'regex-category-2', 'regex-category-3'] as const;
export type RegexCategoryCommand = typeof regexCategoryCommands[number];
export const vendorRegexCategory = 'Vendors';
export const mapsRegexCategory = 'Maps';
export const tabletsRegexCategory = 'Tablets';
export const relicsRegexCategory = 'Relics';
const legacyPresetCategory = 'Готовые пресеты';
export const standardRegexCategories = [vendorRegexCategory, mapsRegexCategory, tabletsRegexCategory, relicsRegexCategory];

/** Folder names saved by the Russian-language versions of the app, renamed to their English names. */
const LEGACY_CATEGORY_NAMES: Record<string, string> = {
  'Без категории': unfiledRegex,
  'Вендоры': vendorRegexCategory,
  'Карты': mapsRegexCategory,
  'Таблетки': tabletsRegexCategory,
  'Реликвии': relicsRegexCategory,
};

/** Maps a legacy (Russian) built-in folder name to its current English name; other names are kept. */
export function canonicalRegexCategory(name: string): string {
  return LEGACY_CATEGORY_NAMES[name] ?? name;
}

function migrateLegacyCategories(library: RegexLibrary): RegexLibrary {
  const rename = canonicalRegexCategory;
  const renameKeys = (record?: Record<string, string>) => record && Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key === legacyPresetCategory ? key : rename(key), value]));
  return {
    ...library,
    entries: library.entries.map(entry => ({...entry, category: rename(entry.category)})),
    ...(library.customCategories ? {customCategories: [...new Set(library.customCategories.map(rename))]} : {}),
    ...(library.categoryKeys ? {categoryKeys: renameKeys(library.categoryKeys)} : {}),
    menuCategory: rename(library.menuCategory),
    categoriesByShortcut: Object.fromEntries(Object.entries(library.categoriesByShortcut).map(([command, value]) => [command, rename(value ?? '')])),
  };
}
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
  if (!parts.length && key === 'F2') throw Error('F2 toggles widescreen mode.');
  if (new Set(parts).size !== parts.length || parts.some(part => !modifiers.includes(part)) ||
      !(functionKey || (parts.length ? /^(?:[A-Z0-9]|SPACE)$/ : /^\d$/).test(key))) {
    throw Error('Pick a digit, an F-key, or a combination with Ctrl, Alt, Shift.');
  }
  const labels = ['Ctrl','Alt','Shift'];
  return [...labels.filter((_,index) => parts.includes(modifiers[index])),key === 'SPACE' ? 'Space' : key].join('+');
}

export function assignRegexShortcut(library: RegexLibrary, kind: 'main' | 'favorite' | 'category', target: string, shortcut: string): RegexLibrary {
  const key = normalizeRegexShortcut(shortcut);
  const favorites = {...library.favoriteKeys};
  const categories = {...library.categoryKeys};
  if (kind === 'category') target = canonicalRegexCategory(target);
  if (kind === 'favorite') delete favorites[target];
  if (kind === 'category') delete categories[target];
  if (key && ((kind !== 'main' && library.quickKey === key) ||
      Object.values(favorites).includes(key) || Object.values(categories).includes(key))) {
    throw Error('This key is already assigned.');
  }
  if (kind === 'favorite' && key) favorites[target] = key;
  if (kind === 'category' && key) categories[target] = key;
  return {...library, quickKey:kind === 'main' ? key : library.quickKey, favoriteKeys:favorites, categoryKeys:categories};
}

export function organizeRegexLibrary(saved: RegexLibrary, vendorPresets: Record<string, string>): RegexLibrary {
  const library = migrateLegacyCategories(saved);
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
  return [...new Set([...(library.customCategories ?? []), ...library.entries.map(entry => entry.category)])].sort((a,b) => a.localeCompare(b, 'en'));
}

export function saveRegexEntry(library: RegexLibrary, entry: RegexEntry): RegexLibrary {
  const title = entry.title.trim();
  const category = canonicalRegexCategory(entry.category.trim()) || unfiledRegex;
  if (!title || !entry.query.trim()) throw Error('Enter a name and a regex.');
  if (/[\r\n\0]/.test(entry.query)) throw Error('In-game search needs a single line.');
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
    const category = canonicalRegexCategory(command.slice('regex-custom:'.length));
    if (category === legacyPresetCategory && library.categoryKeys?.[vendorRegexCategory] &&
        !library.categoryKeys?.[legacyPresetCategory] && !regexCategories(library).includes(legacyPresetCategory)) {
      return vendorRegexCategory;
    }
    return category;
  }
  if (command === 'regex-menu') return library.menuCategory;
  return library.categoriesByShortcut[command as RegexCategoryCommand] ?? '';
}
