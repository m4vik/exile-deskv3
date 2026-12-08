/**
 * One data model for Campaign + Builds + Hints.
 *
 * - The Generic layer is the campaign route itself (`GenericRoute`): what to do in each zone, on any build.
 * - A Build layer (`BuildGuide`) only adds to it: gems, supports, weapon/resist breakpoints, vendor regex,
 *   boss notes. It never replaces the route, so a build with notes for three zones still gets the
 *   full generic guide everywhere else.
 * - Hint text may carry entity markup (`[[item:lesser-jewel|Lesser Jewel]]`, see tokens.ts). Entities are
 *   described once in an `EntityCatalog` and every UI gets tooltips/previews from there.
 * - Zone keys are whatever Client.txt reports: the English area name ("The Grelwood") or the generated
 *   area id ("G1_5"). `zoneMatches` treats both as the same place.
 */

/** Campaign part. Open-ended so a new act or interlude needs no code change. */
export type GuideActId = 'act1' | 'act2' | 'act3' | 'act4' | 'act5' | 'act6' | 'interlude1' | 'interlude2' | 'interlude3' | (string & {});

export type RewardKind = 'skill' | 'spirit' | 'resist' | 'ascendancy' | 'life' | 'charm' | 'weapon-set' | 'other';

export type ZoneReward = {kind: RewardKind; text: string};

export type ZoneGuide = {
  /** Client.txt area name or id; `a|b` lists aliases. */
  zone: string;
  /** Generated area id from Client.txt ("G1_2"), language-independent; preferred for matching. */
  areaId?: string;
  /** A number or a range like "2–3". */
  areaLevel?: number | string;
  town?: boolean;
  /** Visual layout cues: how to read the map in this zone. Markup allowed. */
  cues?: string[];
  /** Ordered objectives in this zone. Markup allowed. */
  steps: string[];
  /** Permanent rewards earned here (skill points, spirit, resists, ascendancy…). */
  rewards?: ZoneReward[];
  /** Where the route goes next (area name). */
  next?: string;
};

export type GuideAct = {id: GuideActId; name: string; zones: ZoneGuide[]};

export type GenericRoute = {patch: string; sources?: string[]; acts: GuideAct[]};

export type GuideEntity = {
  id: string;
  kind: string;
  name: string;
  /** One-line answer: what it is and why you care. */
  summary: string;
  /** Where to find it / what drops it (a sentence or a list of places). */
  where?: string | string[];
  /** What it gives. */
  gives?: string;
  /** In-game look (icon or screenshot). Local path under /public or an https URL. */
  image?: string | null;
  /** Where it sits on the zone map, when known. */
  mapImage?: string | null;
  source?: string;
  /** False when the facts could not be checked against the current patch. */
  verified?: boolean;
};

export type EntityCatalog = Record<string, GuideEntity>;

export type RegexEntry = {label: string; regex: string; act?: GuideActId; minLevel?: number; maxLevel?: number};

export type BuildZoneNotes = {
  /** Gem to take or socket here, e.g. "Uncut Skill Gem (Lv 3) → Ice Nova". */
  gems?: string[];
  notes?: string[];
  regex?: RegexEntry[];
};

export type BuildActNotes = {summary?: string; notes?: string[]; tree?: string};

export type Breakpoint = {text: string; act?: GuideActId; minLevel?: number; maxLevel?: number};

export type BossNote = {boss: string; zone?: string; text: string};

/** One skill group: the main gem and the supports linked to it, as the planner exports them. */
export type BuildSkill = {
  gem: string;
  supports: string[];
  /** Weapon set the group sits on; omitted when it does not matter. */
  weaponSet?: 1 | 2 | 'both';
  /** Level from which the group is in the bar. */
  level?: number;
};

/** One equipment slot with its base item and the mods the build wants on it. */
export type BuildGear = {slot: string; item: string; level?: number; mods: string[]};

/**
 * One variant of the build (per act, or endgame). The Builds tab shows them as tabs. `act` ties the
 * variant to a campaign act so the bars can pick it; without it the label ("Act 2", "Interlude") decides.
 */
export type BuildLoadout = {label: string; act?: GuideActId; skills: BuildSkill[]; gear: BuildGear[]};

/**
 * One thing to do with a gem at a route point: cut a skill (`gem`), socket a support (`gem` into `target`),
 * move a support (`from` → `target`) or replace a skill (`replace`). `source` says where the gem comes from.
 */
export type BuildGemAction = {
  source: string;
  gem: string;
  target?: string;
  level?: number;
  kind?: 'Skill' | 'Support' | 'Spirit';
  replace?: string;
  from?: string;
  /**
   * Character level from which the action makes sense ("level 14" in the guide). Without it, a Skill or
   * Spirit action with an uncut `level` needs that gem level's requirement (see `gemLevelRequirement`).
   * Only marks readiness; it never moves the action along the route.
   */
  minLevel?: number;
};

/** [uncut gem level (0 = level-up only), gem, target skill, note]: one random-drop pick. */
export type BuildDropPick = readonly [tier: number, gem: string, target?: string, note?: string];

/** Random-drop priorities, target links and swap notes per act (keys act1…act4, interlude). */
export type BuildDropPlan = {
  plans: Record<string, {Skill: BuildDropPick[]; Support: BuildDropPick[]}>;
  targets: Record<string, string[][]>;
  swaps: Record<string, [string, string]>;
};

/**
 * The build's gem pipeline through the campaign: what to take and socket at each zone (`points`, in route
 * order) and what to cut from random drops per act (`drops`). Drives the gem icons, CURRENT LINKS and the
 * drop priority column for any build, the same way the built-in starters do.
 */
export type BuildGemPlan = {points: BuildGemPoint[]; drops?: BuildDropPlan};

/**
 * One route point of a gem plan. `zone` is the zone the player is IN when the action happens (where the
 * gem drops or is handed over, or where it is socketed). `step` is a route step name (`src/act*Route.ts`)
 * that picks the visit when the zone is visited several times; without it the next visit in plan order wins.
 */
export type BuildGemPoint = {zone: string; step?: string; actions: BuildGemAction[]};

export const BUILD_FORMAT = 'exile-desk-build/1';

export type BuildGuide = {
  format: typeof BUILD_FORMAT;
  id: string;
  name: string;
  className?: string;
  ascendancy?: string;
  author?: string;
  /** Where the build came from (guide page, repository file). */
  source?: string;
  patch?: string;
  /** ISO date of the source data. */
  updated?: string;
  summary?: string;
  /** Built-in builds ship with the app; imported ones live in user storage and can be removed. */
  origin?: 'builtin' | 'imported';
  zones?: Record<string, BuildZoneNotes>;
  acts?: Record<string, BuildActNotes>;
  breakpoints?: Breakpoint[];
  vendorRegex?: RegexEntry[];
  bosses?: BossNote[];
  /** Exile-UI / CobraWeed gem lists, kept for the Builds tab: level → gems. */
  gemsByLevel?: {level: number; gems: string[]}[];
  /** Skill links and gear per variant (planner export). Shown as a loadout section on the Builds tab. */
  loadouts?: BuildLoadout[];
  /** Where each gem is taken, socketed, moved or upgraded, and the random-drop priorities per act. */
  gemPlan?: BuildGemPlan;
};

export type HintLayer = 'generic' | 'build';
export type HintKind = 'step' | 'gem' | 'note' | 'regex' | 'breakpoint' | 'boss' | 'reward';

export type Hint = {
  layer: HintLayer;
  kind: HintKind;
  /** Markup allowed. */
  text: string;
  /** For regex hints: the string copied to the clipboard. */
  regex?: string;
};
