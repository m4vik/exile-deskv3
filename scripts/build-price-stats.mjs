#!/usr/bin/env node
/**
 * Builds shared/tradeData/priceStats.json — the full PoE 2 stat → Trade id database used by the price check.
 *
 * Source: Exiled Exchange 2 (https://github.com/Kvan7/Exiled-Exchange-2), MIT License,
 * renderer/public/data/{en,ru}/stats.ndjson. Only what matching needs is kept.
 *
 * Usage:
 *   node scripts/build-price-stats.mjs                 # downloads both files from GitHub
 *   node scripts/build-price-stats.mjs en.ndjson ru.ndjson
 */
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const RAW = 'https://raw.githubusercontent.com/Kvan7/Exiled-Exchange-2/master/renderer/public/data';
const KEEP_TYPES = ['explicit', 'implicit', 'enchant', 'rune', 'fractured', 'desecrated', 'crafted', 'pseudo'];
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'shared/tradeData/priceStats.json');

async function load(lang, path) {
  const text = path
    ? await readFile(path, 'utf8')
    : await fetch(`${RAW}/${lang}/stats.ndjson`, {headers: {'User-Agent': 'exile-desk-build'}}).then(res => {
      if (!res.ok) throw Error(`${lang}: HTTP ${res.status}`);
      return res.text();
    });
  return text.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line));
}

/** [string, negate?, value?] with trailing defaults dropped. */
function matchers(list) {
  return (list ?? [])
    .filter(m => typeof m.string === 'string' && m.string.trim())
    .map(m => {
      const row = [m.string];
      if (m.negate || typeof m.value === 'number') row.push(m.negate ? 1 : 0);
      if (typeof m.value === 'number') row.push(m.value);
      return row;
    });
}

const [enPath, ruPath] = process.argv.slice(2);
const [en, ru] = await Promise.all([load('en', enPath), load('ru', ruPath)]);
const ruByKey = new Map(ru.map(entry => [entry.ref + '|' + entry.id, entry]));

const stats = [];
for (const entry of en) {
  const ids = {};
  for (const type of KEEP_TYPES) {
    const list = entry.trade?.ids?.[type];
    // "explicit.stat_1" is stored as "stat_1" under "explicit"; the loader adds the prefix back.
    if (Array.isArray(list) && list.length) ids[type] = list.map(id => id.startsWith(type + '.') ? id.slice(type.length + 1) : id);
  }
  if (!Object.keys(ids).length) continue;
  const row = {r: entry.ref, ids, en: matchers(entry.matchers)};
  const ruEntry = ruByKey.get(entry.ref + '|' + entry.id);
  if (ruEntry) row.ru = matchers(ruEntry.matchers);
  if (typeof entry.better === 'number' && entry.better !== 1) row.b = entry.better;
  if (entry.trade?.inverted) row.inv = 1;
  if (entry.trade?.option) row.opt = 1;
  if (entry.id?.startsWith('local_')) row.local = 1;
  stats.push(row);
}

await mkdir(dirname(out), {recursive: true});
await writeFile(out, JSON.stringify({
  source: 'https://github.com/Kvan7/Exiled-Exchange-2 renderer/public/data/{en,ru}/stats.ndjson',
  license: 'MIT License, Copyright (c) Exiled Exchange 2 contributors (fork of Awakened PoE Trade by SnosMe). Converted by scripts/build-price-stats.mjs.',
  generatedAt: new Date().toISOString().slice(0, 10),
  stats,
}) + '\n');
console.log(`priceStats.json: ${stats.length} stats → ${out}`);
