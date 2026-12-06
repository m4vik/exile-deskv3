#!/usr/bin/env node
/**
 * D3: 1-command PoE 2 league updater (`npm run update-league` or `npm run update-league -- --patch 1.0`).
 * Downloads official `/api/trade2/data/leagues` and `/api/trade2/data/stats`, preserves curated Russian
 * labels & priorities, validates output, and updates `shared/trade2Leagues.json` & `shared/trade2Stats.json`.
 */
import {readFile, writeFile} from 'node:fs/promises';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const statsPath = resolve(root, 'shared', 'trade2Stats.json');
const leaguesPath = resolve(root, 'shared', 'trade2Leagues.json');

const argPatchIndex = process.argv.indexOf('--patch');
const patchArg = argPatchIndex >= 0 ? process.argv[argPatchIndex + 1] : undefined;
const USER_AGENT = process.env.MARKET_AGENT ?? 'ExileDesk/1.0 (league-data-updater)';

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {'User-Agent': USER_AGENT, Accept: 'application/json'},
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.json();
}

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const existingStats = JSON.parse(await readFile(statsPath, 'utf8'));
  const existingLeagues = JSON.parse(await readFile(leaguesPath, 'utf8'));
  const patch = (patchArg && patchArg.trim()) || existingStats.patch || '0.5.5';

  const ruById = new Map();
  const priorityById = new Map();
  for (const row of existingStats.stats ?? []) {
    if (row.ru) ruById.set(row.id, row.ru);
    if (typeof row.priority === 'number') priorityById.set(row.id, row.priority);
  }

  console.log(`[update-league] Fetching GGG trade2 leagues & stats (patch ${patch})...`);
  const [leaguesBody, statsBody] = await Promise.all([
    fetchJson('https://www.pathofexile.com/api/trade2/data/leagues'),
    fetchJson('https://www.pathofexile.com/api/trade2/data/stats'),
  ]);

  const rawLeagues = Array.isArray(leaguesBody?.result) ? leaguesBody.result : [];
  const leagues = [...new Set(
    rawLeagues
      .filter(entry => !entry.realm || entry.realm === 'poe2')
      .map(entry => String(entry.id ?? entry.text ?? '').trim())
      .filter(Boolean),
  )];
  if (!leagues.length) throw new Error('Received empty league list from /api/trade2/data/leagues');

  const groups = Array.isArray(statsBody?.result) ? statsBody.result : [];
  const allowedGroups = new Set(['explicit', 'implicit', 'enchant', 'rune', 'fractured', 'desecrated']);
  const seen = new Set();
  const mergedStats = [];
  for (const group of groups) {
    const groupId = String(group?.id ?? '').toLowerCase();
    if (!allowedGroups.has(groupId)) continue;
    for (const entry of group.entries ?? []) {
      const id = String(entry?.id ?? '').trim();
      const text = String(entry?.text ?? '').trim();
      if (!id || !text || seen.has(id)) continue;
      seen.add(id);
      const priority = priorityById.get(id) ?? (groupId === 'explicit' ? 5 : 4);
      mergedStats.push({
        id,
        text,
        ...(ruById.has(id) ? {ru: ruById.get(id)} : {}),
        priority,
      });
    }
  }
  if (mergedStats.length < 30) {
    throw new Error(`Unexpectedly small stat dictionary (${mergedStats.length}); aborting write.`);
  }

  await writeFile(
    leaguesPath,
    JSON.stringify({
      source: 'https://www.pathofexile.com/api/trade2/data/leagues',
      patch,
      verifiedAt: today,
      leagues,
    }, null, 2) + '\n',
    'utf8',
  );

  await writeFile(
    statsPath,
    JSON.stringify({
      source: 'https://www.pathofexile.com/api/trade2/data/stats',
      patch,
      verifiedAt: today,
      stats: mergedStats,
    }, null, 2) + '\n',
    'utf8',
  );

  console.log(`[update-league] Updated ${leagues.length} leagues and ${mergedStats.length} stats for patch ${patch} (${today}).`);
  console.log(`[update-league] Next step: run "npm test && npm run build" to verify.`);
}

main().catch(err => {
  console.error('[update-league] Failed:', err.message);
  process.exitCode = 1;
});
