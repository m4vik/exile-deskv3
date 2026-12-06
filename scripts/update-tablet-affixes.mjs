// Refreshes tablet prefix/suffix data in src/atlasAffixes.json from PoE2DB.
// Usage: node scripts/update-tablet-affixes.mjs
import {readFile, writeFile} from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const tablets = ['Abyss', 'Breach', 'Delirium', 'Expedition', 'Irradiated', 'Overseer', 'Ritual', 'Temple'];
const catalog = JSON.parse(await readFile(new URL('src/poe2Catalog.json', root), 'utf8'));
const affixPath = new URL('src/atlasAffixes.json', root);
const affixes = JSON.parse(await readFile(affixPath, 'utf8'));

const strip = text => text.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ' ').replace(/—/g, '-').replace(/\s+/g, ' ').trim();
// Ignore roll ranges, articles and plurals so older catalog wording still matches PoE2DB.
const shape = text => text.toLowerCase().replace(/[[\]]/g, '').replace(/[+-]?\(?-?\d+(?:-\d+)?\)?/g, '#')
  .replace(/\b(?:a|an|1)\b/g, '#').replace(/mirrorshards/, 'mirror shards').replace(/(\w)(?:es|s)\b/g, '$1')
  .replace(/\s+/g, ' ').trim();

const found = new Map();
for (const tablet of tablets) {
  const response = await fetch(`https://poe2db.tw/us/${tablet}_Tablet`, {headers: {'user-agent': 'ExileDesk affix sync'}});
  if (!response.ok) throw Error(`${tablet}: HTTP ${response.status}`);
  const html = await response.text();
  const start = html.indexOf('"normal":[') + '"normal":'.length;
  let depth = 0, end = start;
  for (; end < html.length; end++) {
    if (html[end] === '[') depth++;
    else if (html[end] === ']' && !--depth) break;
  }
  for (const mod of JSON.parse(html.slice(start, end + 1))) {
    found.set(shape(strip(mod.str)), {side: mod.ModGenerationTypeID === '1' ? 'Prefix' : 'Suffix', name: mod.Name});
  }
}

let matched = 0;
for (const mod of catalog.tablets) {
  const key = mod.text.toLowerCase().replace(/[[\]]/g, '');
  const source = found.get(shape(mod.text));
  if (!source) continue;
  matched++;
  affixes.tablets[key] = {...affixes.tablets[key], side: source.side, name: source.name, bonus: affixes.tablets[key]?.bonus ?? ''};
}
await writeFile(affixPath, JSON.stringify(affixes, null, 2) + '\n');
console.log(`Matched ${matched} / ${catalog.tablets.length} tablet mods.`);
