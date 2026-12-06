import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ENDGAME_STAGES,
  activeEndgameStage,
  computeMapSessionStats,
  createMapSession,
  formatShortDuration,
  isEndgameZone,
  isHideoutZone,
  recordMapZone,
  resolveBandMode,
  stageProgress,
} from '../shared/endgameProgression.ts';

test('endgameProgression.json obeys STANDARDS.md metadata and covers 4 stages for 0.5.5', () => {
  assert.equal(ENDGAME_STAGES.length, 4);
  for (let i = 0; i < ENDGAME_STAGES.length; i++) {
    const s = ENDGAME_STAGES[i];
    assert.equal(s.stage, i + 1);
    assert.ok(s.id && s.name && s.titleRu && s.goalRu);
    assert.ok(s.actionsRu.length >= 1 && s.actionsRu.length <= 3, `stage ${s.stage} should have 1-3 actions`);
    assert.ok(s.checklist.length >= 3, `stage ${s.stage} should have checklist items`);
    assert.match(s.source, /^https:\/\//);
    assert.equal(s.patch, '0.5.5');
    assert.match(s.verifiedAt, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test('farmStrategies.json has no Polish broken entry and includes 0.5.5 metadata for all strategies', () => {
  const strategies = JSON.parse(fs.readFileSync(new URL('../src/farmStrategies.json', import.meta.url), 'utf8')) as Array<{
    name: string;
    patch?: string;
    verifiedAt?: string;
    source?: string;
    atlas?: string | null;
    video?: string | null;
  }>;
  assert.ok(strategies.length >= 10);
  assert.equal(strategies.some(s => /Farma City Biomu/i.test(s.name)), false);
  const names = new Set(strategies.map(s => s.name));
  for (const s of strategies) {
    assert.equal(s.patch, '0.5.5', `missing patch on ${s.name}`);
    assert.match(s.verifiedAt ?? '', /^\d{4}-\d{2}-\d{2}$/, `missing verifiedAt on ${s.name}`);
    assert.match(s.source ?? '', /^https:\/\//, `missing source on ${s.name}`);
  }
  for (const stage of ENDGAME_STAGES) {
    for (const rec of stage.recommendedStrategies) {
      assert.ok(names.has(rec), `recommended strategy "${rec}" in stage ${stage.stage} must exist in farmStrategies.json`);
    }
  }
});

test('zone classification separates hideouts, campaign zones, and endgame maps', () => {
  assert.equal(isHideoutZone('Limestone Hideout'), true);
  assert.equal(isHideoutZone('The Ziggurat Refuge'), true);
  assert.equal(isHideoutZone('Clearfell'), false);
  assert.equal(isEndgameZone('Limestone Hideout'), true);
  assert.equal(isEndgameZone('Rustbowl'), true);
  assert.equal(isEndgameZone('Clearfell'), false);
  assert.equal(resolveBandMode('endgame'), 'endgame');
  assert.equal(resolveBandMode('campaign'), 'campaign');
  assert.equal(resolveBandMode(null), 'campaign');
});

test('activeEndgameStage advances automatically when all checklist items in stage 1 are ticked', () => {
  assert.equal(activeEndgameStage([]).stage, 1);
  const stage1Ids = ENDGAME_STAGES[0].checklist.map(item => item.id);
  assert.equal(activeEndgameStage(stage1Ids).stage, 2);
  assert.equal(activeEndgameStage(stage1Ids, 4).stage, 4);
  assert.deepEqual(stageProgress(ENDGAME_STAGES[0], stage1Ids.slice(0, 2)), {done: 2, total: stage1Ids.length});
});

test('map session tracks maps completed, maps/hr, average map duration, and hideout share', () => {
  let session = createMapSession(0);
  // Enter hideout at t=0, stay 60s
  session = recordMapZone(session, 'Canal Hideout', 0);
  // Enter Map 1 at t=60s, clear in 180s (3 min)
  session = recordMapZone(session, 'Savannah', 60_000);
  // Back to hideout at t=240s, stay 60s
  session = recordMapZone(session, 'Canal Hideout', 240_000);
  // Enter Map 2 at t=300s, clear in 120s (2 min)
  session = recordMapZone(session, 'Blooming Field', 300_000);
  // Back to hideout at t=420s
  session = recordMapZone(session, 'Canal Hideout', 420_000);
  // Short misclick into map for 5s should NOT count as a completed map
  session = recordMapZone(session, 'Steppe', 420_000);
  session = recordMapZone(session, 'Canal Hideout', 425_000);

  const stats = computeMapSessionStats(session, 425_000);
  assert.equal(stats.mapsCompleted, 2);
  assert.equal(stats.avgMapMs, 152_500); // (180s + 120s + 5s) / 2
  assert.ok(stats.mapsPerHour > 16 && stats.mapsPerHour < 18);
  assert.ok(stats.hideoutSharePct >= 25 && stats.hideoutSharePct <= 30);
  assert.equal(formatShortDuration(152_500), '2:32');
  assert.equal(formatShortDuration(0), '—');
});
