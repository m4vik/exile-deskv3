import {classifyWaystoneMod, type ModHighlightKind} from './waystoneMods.ts';

/**
 * Mod report for a Waystone or Precursor Tablet. Two sources feed it: a Waystone/Tablet copied in
 * game (Ctrl+C, `item-copied`) and the mod panel read by OCR on a hotkey (`map-mods-ocr`). Pure.
 * Classification reuses the same rules as the price check (classifyWaystoneMod).
 */
export type MapModLine = {
  line: string;
  kind: ModHighlightKind;
  reason?: string;
};

export type MapModReport = {
  item: 'waystone' | 'tablet';
  mods: MapModLine[];
  dangerCount: number;
  valuableCount: number;
};

export type MapModTotals = {
  rarity: number | null;
  packSize: number | null;
  quantity: number | null;
};

export type OcrMapModReport = {
  mods: MapModLine[];
  dangerCount: number;
  valuableCount: number;
  totals: MapModTotals;
  /** Lines that carried a recognised scaling stat, for display. */
  scaling: string[];
};

// Header and property lines that are not modifiers (EN + RU).
const NOT_MOD_RE = /^(?:Item Class|Класс предмета|Rarity|Редкость|Waystone Tier|Тир путевого|Уровень путевого|Tier|Тир|Item Level|Уровень предмета|Uses Remaining|Использований|Requirements|Требования|Level|Уровень|Sockets|Гнёзда|Corrupted|Оскверн|Unidentified|Неопознан|Place into|Right click|Cannot be used|Note:|Примечание|Stack Size|Размер стопки|--|Map Tier)/i;

const ORDER: Record<ModHighlightKind, number> = {danger: 0, valuable: 1, neutral: 2};

const RARITY_RE = /(\d+)%\s+increased\s+Rarity/i;
const PACK_RE = /(\d+)%\s+increased\s+Pack\s+Size/i;
const QUANTITY_RE = /(\d+)%\s+increased\s+(?:Monster\s+|Item\s+)?Quantity/i;

const classify = (line: string): MapModLine => {
  const verdict = classifyWaystoneMod(line);
  return {line, kind: verdict.kind, reason: verdict.reason};
};

const byKind = (a: MapModLine, b: MapModLine) => ORDER[a.kind] - ORDER[b.kind];

/** Returns a report for a Waystone or Tablet copy, or null for any other item. */
export function analyzeMapMods(text: string): MapModReport | null {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const classLine = lines.find(line => /^(?:Item Class|Класс предмета)\s*:/i.test(line)) ?? '';
  const itemClass = classLine.replace(/^[^:]*:\s*/, '');
  const item: MapModReport['item'] | null = /waystone|путев/i.test(itemClass)
    ? 'waystone'
    : /tablet|таблич/i.test(itemClass)
      ? 'tablet'
      : null;
  if (!item) return null;

  const mods = lines.filter(line => !NOT_MOD_RE.test(line)).map(classify).sort(byKind);
  return {
    item,
    mods,
    dangerCount: mods.filter(mod => mod.kind === 'danger').length,
    valuableCount: mods.filter(mod => mod.kind === 'valuable').length,
  };
}

/**
 * Report for the mod panel read by OCR when a map opens. Lines are whatever the OCR returned; header
 * and noise lines are dropped by the same filter as analyzeMapMods. Scaling stats are summed across
 * lines; a total stays null when no line carried that stat.
 */
export function analyzeMapModLines(lines: string[]): OcrMapModReport {
  const cleaned = lines.map(line => line.trim()).filter(line => line && !NOT_MOD_RE.test(line));
  const mods = cleaned.map(classify).sort(byKind);

  const sum = (re: RegExp): number | null => {
    let total: number | null = null;
    for (const line of cleaned) {
      const match = line.match(re);
      if (match) total = (total ?? 0) + Number(match[1]);
    }
    return total;
  };
  const totals: MapModTotals = {
    rarity: sum(RARITY_RE),
    packSize: sum(PACK_RE),
    quantity: sum(QUANTITY_RE),
  };
  const scaling = cleaned.filter(line => RARITY_RE.test(line) || PACK_RE.test(line) || QUANTITY_RE.test(line));

  return {
    mods,
    dangerCount: mods.filter(mod => mod.kind === 'danger').length,
    valuableCount: mods.filter(mod => mod.kind === 'valuable').length,
    totals,
    scaling,
  };
}
