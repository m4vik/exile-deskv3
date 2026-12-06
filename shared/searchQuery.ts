export const searchLimit = 50;

export type SearchCondition = 'required' | 'any' | 'exclude';

export type StashRuleResult = {pattern: string; excluded: boolean; passed: boolean; matchedLine?: string};

export function testStashSearch(query: string, item: string) {
 const terms: string[] = [];
 let current = '';
 let quoted = false;
 let closed = false;
 for (let index = 0; index < query.length; index++) {
  const char = query[index];
  if (closed && !/\s/.test(char)) throw Error('Разделяй условия в кавычках пробелом. Для ИЛИ используй | внутри кавычек.');
  if (char === '\\' && index + 1 < query.length) {
   current += char + query[++index];
  } else if (char === '"') {
   if (!quoted && current) throw Error('Кавычки должны охватывать условие целиком.');
   if (quoted && !current) throw Error('Условие в кавычках пустое.');
   quoted = !quoted;
   closed = !quoted;
  } else if (!quoted && /\s/.test(char)) {
   if (current) terms.push(current);
   current = '';
   closed = false;
  } else {
   current += char;
  }
 }
 if (quoted) throw Error('Закрой двойные кавычки.');
 if (current) terms.push(current);
 if (!terms.length) throw Error('Добавь условие поиска.');

 const lines = item.split(/\r?\n/).map(line => line.trim()).filter(line => line && !/^-{4,}$/.test(line));
 const rules: StashRuleResult[] = terms.map(term => {
  const excluded = term.startsWith('!');
  const pattern = excluded ? term.slice(1) : term;
  if (!pattern) throw Error('Добавь выражение после !.');
  let regex: RegExp;
  try {regex = new RegExp(pattern, 'i');}
  catch {throw Error(`Ошибка в шаблоне «${pattern}».`);}
  const matchedLine = lines.find(line => regex.test(line));
  return {pattern, excluded, passed: excluded ? matchedLine === undefined : matchedLine !== undefined, matchedLine};
 });
 return {matches: rules.every(rule => rule.passed), rules};
}

export function combineSearchPatterns(required: string[], any: string[], exclude: string[]) {
 const patterns = [...required, ...[any.join('|')].filter(Boolean), ...exclude.map(pattern => '!' + pattern)];
 return patterns.map(pattern => '"' + pattern + '"').join(' ');
}

type AtlasCondition = {mode: SearchCondition; regex: string; tradeId?: string};

export function buildAtlasSearch(conditions: AtlasCondition[], basePattern?: string) {
 const required = conditions.filter(condition => condition.mode === 'required');
 const any = conditions.filter(condition => condition.mode === 'any');
 const exclude = conditions.filter(condition => condition.mode === 'exclude');
 const patterns = (group: AtlasCondition[]) => group.map(condition => condition.regex);
 const query = combineSearchPatterns([...(basePattern ? [basePattern] : []), ...patterns(required)], patterns(any), patterns(exclude));

 const tradeReady = conditions.every(condition => condition.tradeId);
 const filters = (group: AtlasCondition[]) => group.map(condition => ({id: condition.tradeId}));
 const stats = tradeReady ? [
  ...(required.length ? [{type: 'and', filters: filters(required)}] : []),
  ...(any.length ? [{type: 'count', value: {min: 1}, filters: filters(any)}] : []),
  ...exclude.map(condition => ({type: 'not', filters: [{id: condition.tradeId}]})),
 ] : [];
 return {query, tradeReady, stats};
}

function phrases(text: string) {
 return [...new Set(text.split(/\r?\n/).map(line => line.trim()).filter(Boolean))];
}

export function buildSearchQuery(wanted: string, avoided: string, mode: 'any' | 'all') {
 const include = phrases(wanted);
 const exclude = phrases(avoided);
 if ([...include, ...exclude].some(phrase => phrase.includes('"'))) {
  throw Error('Убери двойные кавычки из фраз.');
 }
 const escape = (phrase: string) => phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
 const positive = include.map(escape).map(phrase => phrase.startsWith('!') ? '[!]'+phrase.slice(1) : phrase);
 const output = combineSearchPatterns(mode === 'all' ? positive : [], mode === 'any' ? positive : [], exclude.map(escape));
 return {
  output,
  matches(sample: string) {
   const lines = sample.split(/\r?\n/).map(line => line.toLowerCase());
   const has = (phrase: string) => lines.some(line => line.includes(phrase.toLowerCase()));
   return (include.length === 0 || (mode === 'any' ? include.some(has) : include.every(has))) && !exclude.some(has);
  }
 };
}
