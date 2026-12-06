export type PobGem = {
  name: string;
  level: number;
  requiredAct: number;
  enabled: boolean;
  isSupport: boolean;
};

export type PobSkillGroup = {
  slot: string;
  label: string;
  enabled: boolean;
  gems: PobGem[];
};

export type PobBuildProfile = {
  className: string;
  ascendancy: string;
  title: string;
  level: number;
  mainSocketGroup: number;
  activeWeaponSet: number;
  passiveNodeCount: number;
  treeTitle: string;
  skillGroups: PobSkillGroup[];
  gems: PobGem[];
  stats: Record<string, number>;
};

export type RouteStepLike = {
  name: string;
  zone: string;
  hint: string;
  pobActions?:import('./gemProgress.ts').GemAction[];
};

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  return m ? m[1] : null;
}

export function gemActForLevel(level: number, gemName: string): number {
  const lower = gemName.toLowerCase();
  if (lower.includes('cast on') || lower.includes('blasphemy') || lower.includes('blink')) return 3;
  if (level <= 4) return 1;
  if (level <= 8) return 2;
  if (level <= 12) return 3;
  if (level <= 15) return 4;
  return 5; // Interludes / Endgame
}

export function parsePobBuildXml(xml: string): PobBuildProfile {
  const trimmed = xml.trim();
  const buildTagMatch = trimmed.match(/<Build\b[^>]*>/);
  if (!trimmed.includes('<PathOfBuilding') || !buildTagMatch) {
    throw Error('Нужен корректный XML или код экспорта из Path of Building 2.');
  }
  const buildTag = buildTagMatch[0];
  const className = attr(buildTag, 'className') ?? 'Exile';
  const ascendancy = attr(buildTag, 'ascendClassName') ?? '';
  const level = Math.max(1, Number(attr(buildTag, 'level') ?? 1) || 1);
  const mainSocketGroup = Math.max(1, Number(attr(buildTag, 'mainSocketGroup') ?? 1) || 1);
  const activeWeaponSet = Math.max(1, Number(attr(buildTag, 'activeWeaponSet') ?? 1) || 1);
  const title = [className, ascendancy && ascendancy !== 'None' ? ascendancy : ''].filter(Boolean).join(' · ') || 'PoB2';

  const stats: Record<string, number> = {};
  const statRegex = /<(PlayerStat|MinionStat)\b[^>]*>/g;
  let statMatch: RegExpExecArray | null;
  while ((statMatch = statRegex.exec(trimmed)) !== null) {
    const tag = statMatch[0];
    const statName = attr(tag, 'stat');
    const rawVal = attr(tag, 'value');
    if (statName && rawVal !== null && rawVal.trim() !== '' && Number.isFinite(Number(rawVal))) {
      const key = statMatch[1] === 'MinionStat' ? `minion:${statName}` : statName;
      stats[key] = Number(rawVal);
    }
  }

  let passiveNodeCount = 0;
  let treeTitle = 'Основное дерево';
  const specMatch = trimmed.match(/<Spec\b[^>]*>/);
  if (specMatch) {
    const nodesAttr = attr(specMatch[0], 'nodes') ?? '';
    const nodes = nodesAttr.split(',').map(s => s.trim()).filter(Boolean);
    passiveNodeCount = nodes.length;
    treeTitle = attr(specMatch[0], 'title') || treeTitle;
  }

  const skillsBlockMatch = trimmed.match(/<Skills\b[^>]*>([\s\S]*?)<\/Skills>/);
  let activeSkillsChunk = skillsBlockMatch ? skillsBlockMatch[1] : '';
  if (skillsBlockMatch) {
    const activeSkillSet = attr(skillsBlockMatch[0], 'activeSkillSet');
    const setMatches = [...activeSkillsChunk.matchAll(/<SkillSet\b[^>]*>([\s\S]*?)<\/SkillSet>/g)];
    if (setMatches.length > 0) {
      const chosen = setMatches.find(m => attr(m[0], 'id') === activeSkillSet) ?? setMatches[0];
      activeSkillsChunk = chosen[1];
    }
  }

  const skillGroups: PobSkillGroup[] = [];
  const skillRegex = /<Skill\b[^>]*>([\s\S]*?)<\/Skill>/g;
  let skillMatch: RegExpExecArray | null;
  while ((skillMatch = skillRegex.exec(activeSkillsChunk)) !== null) {
    const skillTag = skillMatch[0];
    const enabled = attr(skillTag, 'enabled') !== 'false';
    const slot = attr(skillTag, 'slot') ?? 'Умение';
    const label = attr(skillTag, 'label') ?? '';
    const inner = skillMatch[1];
    const gems: PobGem[] = [];
    const gemRegex = /<Gem\b[^>]*\/?>/g;
    let gemMatch: RegExpExecArray | null;
    while ((gemMatch = gemRegex.exec(inner)) !== null) {
      const gTag = gemMatch[0];
      const name = attr(gTag, 'nameSpec')?.trim();
      if (!name) continue;
      const gEnabled = attr(gTag, 'enabled') !== 'false';
      const gLevel = Math.max(1, Number(attr(gTag, 'level') ?? 1) || 1);
      const isSupport =
        attr(gTag, 'skillId')?.toLowerCase().includes('support') ||
        name.toLowerCase().includes('support') ||
        gems.length > 0;
      gems.push({
        name,
        level: gLevel,
        requiredAct: gemActForLevel(gLevel, name),
        enabled: enabled && gEnabled,
        isSupport,
      });
    }
    if (gems.length > 0) {
      skillGroups.push({
        slot,
        label: label || gems[0].name,
        enabled,
        gems,
      });
    }
  }

  const uniqueGems = new Map<string, PobGem>();
  for (const group of skillGroups) {
    if (!group.enabled) continue;
    for (const gem of group.gems) {
      if (!gem.enabled) continue;
      const existing = uniqueGems.get(gem.name);
      if (!existing || gem.requiredAct < existing.requiredAct) {
        uniqueGems.set(gem.name, gem);
      }
    }
  }

  return {
    className,
    ascendancy: ascendancy === 'None' ? '' : ascendancy,
    title,
    level,
    mainSocketGroup,
    activeWeaponSet,
    passiveNodeCount,
    treeTitle,
    skillGroups,
    gems: [...uniqueGems.values()],
    stats,
  };
}

const TOWN_ACTS: Record<string, number> = {
  'clearfell encampment': 1, g1_town: 1,
  'the ardura caravan': 2, g2_town: 2,
  'ziggurat encampment': 3, g3_town: 3,
  kingsmarch: 4, g4_town: 4,
  'the glade': 5, p3_town: 5,
  'the refuge': 5, p1_town: 5,
  'the khari bazaar': 5, p2_town: 5,
};

const HINT_MARKER = ' · [PoB2] ';

export function splitStepHint(hint: string) {
  const [route, ...build] = hint.split(/ · (?:\[PoB2\] |Камни билда: ?)/);
  return {route: route.trim(), build: build.join(' · ').trim()};
}

export function stripPobHints<T extends RouteStepLike>(steps: T[]): T[] {
  return steps.map(s => {
    const clean = {...s, hint: splitStepHint(s.hint).route};
    delete clean.pobActions;
    return clean;
  });
}

export function distributeBuildHints<T extends RouteStepLike>(steps: T[], profile: PobBuildProfile): {
  steps: T[];
  assignedByAct: Record<number, string[]>;
  unassignedGems: string[];
} {
  const cleaned: T[] = stripPobHints(steps);
  const assignedIndices = new Map<number, number>();
  const townAct = (step: T) => step.zone.toLowerCase().split('|').map(zone => TOWN_ACTS[zone.trim()]).find(Number.isInteger);
  cleaned.forEach((step, index) => {
    const act = townAct(step);
    if (!act || assignedIndices.has(act)) return;
    const next = cleaned[index + 1];
    // HUD shows the upcoming split, so use the next step once the town entry is recorded.
    assignedIndices.set(act, next && !townAct(next) ? index + 1 : index);
  });

  const assignedByAct: Record<number, string[]> = {};
  const unassignedGems = [];
  for (const gem of profile.gems) {
    if (!assignedIndices.has(gem.requiredAct)) {
      unassignedGems.push(gem.name);
      continue;
    }
    (assignedByAct[gem.requiredAct] ??= []).push(gem.name);
  }

  for (const [act, index] of assignedIndices) {
    const gems = assignedByAct[act];
    for(const group of profile.skillGroups.filter(g=>g.enabled)){
      const main=group.gems.find(g=>g.enabled&&!g.isSupport);
      if(!main)continue;
      for(const g of group.gems.filter(g=>g.enabled&&Math.max(main.requiredAct,g.requiredAct)===act)){
        (cleaned[index].pobActions??=[]).push({source:'???? PoB2',kind:g.isSupport?'Support':'Skill',gem:g.name,target:g.isSupport?main.name:undefined});
      }
    }
    if (gems?.length) cleaned[index].hint += HINT_MARKER + gems.join(', ');
  }

  return {steps: cleaned, assignedByAct, unassignedGems};
}

function parseWeaponDps(raw: string): number | null {
  const apsMatch = raw.match(/(?:Attacks per Second|Атак в секунду):\s*(\d+(?:[.,]\d+)?)/i);
  if (!apsMatch) return null;
  const aps = Number(apsMatch[1].replace(',', '.'));
  if (!Number.isFinite(aps) || aps <= 0) return null;

  let avgHit = 0;
  const dmgLines = [
    /(?:Physical Damage|Физический урон):\s*(\d+)-(\d+)/i,
    /(?:Elemental Damage|Урон от стихий):\s*([^\r\n]+)/i,
    /(?:Chaos Damage|Урон хаосом):\s*(\d+)-(\d+)/i,
  ];

  const phys = raw.match(dmgLines[0]);
  if (phys) avgHit += (Number(phys[1]) + Number(phys[2])) / 2;

  const elem = raw.match(dmgLines[1]);
  if (elem) {
    for (const pair of elem[1].matchAll(/(\d+)-(\d+)/g)) {
      avgHit += (Number(pair[1]) + Number(pair[2])) / 2;
    }
  }

  const chaos = raw.match(dmgLines[2]);
  if (chaos) avgHit += (Number(chaos[1]) + Number(chaos[2])) / 2;

  if (avgHit <= 0) return null;
  return Number((avgHit * aps).toFixed(1));
}

export function compareWeaponDps(baselineItem: string, candidateItem: string) {
  const before = parseWeaponDps(baselineItem);
  const after = parseWeaponDps(candidateItem);
  return before === null || after === null ? null : {before, after, delta: Number((after - before).toFixed(1))};
}
