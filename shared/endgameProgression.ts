import progressionData from './endgameProgression.json' with {type: 'json'};
import {actOfZone} from './characterHelp.ts';

export type EndgameChecklistItem = {
  id: string;
  labelRu: string;
  enTerm: string;
};

export type EndgameStage = {
  id: string;
  stage: number;
  tierRange: string;
  name: string;
  titleRu: string;
  goalRu: string;
  actionsRu: string[];
  atlasFocus: string[];
  recommendedStrategies: string[];
  checklist: EndgameChecklistItem[];
  source: string;
  patch: string;
  verifiedAt: string;
};

export type BandMode = 'campaign' | 'endgame' | 'uber';

export const ENDGAME_STAGES: readonly EndgameStage[] = progressionData as EndgameStage[];

const HIDEOUT_RE = /\b(hideout|ziggurat refuge|monolith|refuge)\b/i;
const ENDGAME_ZONE_RE = /\b(hideout|ziggurat refuge|burning monolith|simulacrum|twisted domain|crux of nothingness|citadel|abyssal|grand expedition|map|waystone|atlas)\b/i;

/** True when a Client.txt zone name represents a Hideout or Endgame hub rather than a combat map. */
export function isHideoutZone(zone: string): boolean {
  const clean = zone.trim();
  if (!clean) return false;
  return HIDEOUT_RE.test(clean);
}

/** True when a Client.txt zone looks like endgame (Hideout, Atlas map, or non-campaign zone). */
export function isEndgameZone(zone: string): boolean {
  const clean = zone.trim();
  if (!clean) return false;
  if (ENDGAME_ZONE_RE.test(clean)) return true;
  return actOfZone(clean) === 'custom';
}

/** Resolves active helper-band mode; explicit user choice always wins (ADR-007). */
export function resolveBandMode(savedMode: BandMode | null | undefined): BandMode {
  return savedMode === 'endgame' || savedMode === 'uber' ? savedMode : 'campaign';
}

/** Picks the selected stage, or the first stage that still has unchecked items. */
export function activeEndgameStage(completedIds: readonly string[], selectedStage?: number | null): EndgameStage {
  if (selectedStage && selectedStage >= 1 && selectedStage <= ENDGAME_STAGES.length) {
    return ENDGAME_STAGES[selectedStage - 1];
  }
  const done = new Set(completedIds);
  return ENDGAME_STAGES.find(stage => stage.checklist.some(item => !done.has(item.id))) ?? ENDGAME_STAGES[ENDGAME_STAGES.length - 1];
}

export function stageProgress(stage: EndgameStage, completedIds: readonly string[]): {done: number; total: number} {
  const done = new Set(completedIds);
  return {
    done: stage.checklist.filter(item => done.has(item.id)).length,
    total: stage.checklist.length,
  };
}

export type MapSession = {
  startedAt: number;
  currentZone: string;
  enteredAt: number;
  mapsCompleted: number;
  totalMapMs: number;
  totalHideoutMs: number;
  lastMapMs: number | null;
  activeMapStartedAt: number | null;
};

export type MapSessionStats = {
  mapsCompleted: number;
  mapsPerHour: number;
  avgMapMs: number;
  hideoutSharePct: number;
  currentMapMs: number;
  totalElapsedMs: number;
};

/** Minimum duration (ms) in a non-hideout zone before leaving counts as a completed map. */
const MIN_COMPLETED_MAP_MS = 10_000;

export function createMapSession(nowMs = Date.now()): MapSession {
  return {
    startedAt: nowMs,
    currentZone: '',
    enteredAt: nowMs,
    mapsCompleted: 0,
    totalMapMs: 0,
    totalHideoutMs: 0,
    lastMapMs: null,
    activeMapStartedAt: null,
  };
}

/** Records a Client.txt zone transition for the endgame map session counter (QOL-1). */
export function recordMapZone(session: MapSession, rawZone: string, nowMs: number): MapSession {
  const zone = rawZone.trim();
  if (!zone) return session;
  if (session.currentZone.toLowerCase() === zone.toLowerCase()) return session;

  const delta = Math.max(0, nowMs - session.enteredAt);
  let totalMapMs = session.totalMapMs;
  let totalHideoutMs = session.totalHideoutMs;
  let mapsCompleted = session.mapsCompleted;
  let lastMapMs = session.lastMapMs;

  if (session.currentZone) {
    if (session.activeMapStartedAt !== null) {
      totalMapMs += delta;
      const mapDuration = Math.max(0, nowMs - session.activeMapStartedAt);
      if (mapDuration >= MIN_COMPLETED_MAP_MS) {
        mapsCompleted += 1;
        lastMapMs = mapDuration;
      }
    } else if (isHideoutZone(session.currentZone)) {
      totalHideoutMs += delta;
    }
  }

  const nextIsMap = !isHideoutZone(zone);
  return {
    startedAt: session.currentZone ? session.startedAt : nowMs,
    currentZone: zone,
    enteredAt: nowMs,
    mapsCompleted,
    totalMapMs,
    totalHideoutMs,
    lastMapMs,
    activeMapStartedAt: nextIsMap ? nowMs : null,
  };
}

export function computeMapSessionStats(session: MapSession, nowMs: number): MapSessionStats {
  const activeDelta = session.currentZone ? Math.max(0, nowMs - session.enteredAt) : 0;
  const currentMapMs = session.activeMapStartedAt !== null ? Math.max(0, nowMs - session.activeMapStartedAt) : 0;
  const totalMapMs = session.totalMapMs + (session.activeMapStartedAt !== null ? activeDelta : 0);
  const totalHideoutMs = session.totalHideoutMs + (session.currentZone && isHideoutZone(session.currentZone) ? activeDelta : 0);
  const totalElapsedMs = totalMapMs + totalHideoutMs;
  const avgMapMs = session.mapsCompleted > 0 ? Math.round(session.totalMapMs / session.mapsCompleted) : 0;
  const mapsPerHour = totalElapsedMs >= 60_000 && session.mapsCompleted > 0
    ? Math.round((session.mapsCompleted / (totalElapsedMs / 3_600_000)) * 10) / 10
    : 0;
  const hideoutSharePct = totalElapsedMs > 0 ? Math.round((totalHideoutMs / totalElapsedMs) * 100) : 0;

  return {
    mapsCompleted: session.mapsCompleted,
    mapsPerHour,
    avgMapMs,
    hideoutSharePct,
    currentMapMs,
    totalElapsedMs,
  };
}

export function formatShortDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
