/**
 * The route's steps grouped by location for the Steps view. Display only: the steps keep their order and
 * indices in the route, the log and the editor are untouched. A location the route visits several times
 * (the Clearfell Encampment at steps 1, 5 and 15) is one block, with its steps in route order.
 */
export type LocationBlock = {
  /** Stable key within the act: the location, or the first step's name when no step names one. */
  key: string;
  /** What the header says. */
  title: string;
  /** Indices into the route's steps, in route order. */
  steps: number[];
};

/**
 * The blocks of steps `from`..`to` (inclusive) in order of first appearance. A step without a zone (e.g.
 * "Collect a key from both tombs") joins the location of the nearest step that names one, so it is never a
 * block of its own; a run of steps before any zone joins the first zone that appears after them.
 */
export function groupByLocation(steps: readonly {name: string; zone: string}[], from: number, to: number): LocationBlock[] {
  const indices: number[] = [];
  for (let i = from; i <= to && i < steps.length; i++) indices.push(i);
  const zones = indices.map(i => steps[i].zone?.trim() ?? '');
  // Forward fill from the previous zone; the leading gap takes the first zone after it.
  zones.forEach((zone, k) => {
    if (zone) return;
    zones[k] = zones.slice(0, k).reverse().find(Boolean) ?? zones.slice(k + 1).find(Boolean) ?? '';
  });
  const blocks = new Map<string, LocationBlock>();
  indices.forEach((index, k) => {
    const zone = zones[k];
    const key = zone || steps[index].name || `step ${index + 1}`;
    const block = blocks.get(key);
    if (block) block.steps.push(index);
    else blocks.set(key, {key, title: zone || steps[index].name, steps: [index]});
  });
  return [...blocks.values()];
}
