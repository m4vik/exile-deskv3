/** Item cards for tooltips: name, base, mod lines and flavour text from poe2db.tw (English site). */

export type ItemInfo = {
  /** Name the card was asked for. */
  name: string;
  /** Page title: unique name followed by its base ("Kaom's Heart Conqueror Plate"), or the item name. */
  title: string;
  /** Description or mod lines, one per entry, as shown on the item. */
  lines: string[];
  flavour?: string;
  image?: string;
  url: string;
  found: boolean;
};

/** poe2db page slug: apostrophes dropped, spaces as underscores ("Artificer's Orb" → "Artificers_Orb"). */
export function poe2dbSlug(name: string): string {
  return name.trim().replace(/['’]/g, '').replace(/\s+/g, '_');
}

export function poe2dbUrl(name: string): string {
  return 'https://poe2db.tw/us/' + encodeURIComponent(poe2dbSlug(name)).replace(/%2C/g, ',');
}

/** poe2db image for a catalog art path ("2DItems/Currency/CurrencyModValues"). */
export function poe2dbImage(artPath: string): string {
  return 'https://cdn.poe2db.tw/image/Art/' + artPath.replace(/^\/+/, '') + '.webp';
}

const ENTITIES: Record<string, string> = {amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', '#39': "'", '#x27': "'"};
function decode(text: string): string {
  return text.replace(/&(#?\w+);/g, (match, code: string) => ENTITIES[code] ?? (
    code.startsWith('#x') ? String.fromCodePoint(parseInt(code.slice(2), 16))
      : code.startsWith('#') ? String.fromCodePoint(Number(code.slice(1))) : match));
}

function meta(html: string, property: string): string | undefined {
  const match = html.match(new RegExp(`<meta[^>]+property="${property}"[^>]+content="([^"]*)"`))
    ?? html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+property="${property}"`));
  return match ? decode(match[1]) : undefined;
}

/** Reads the Open Graph tags and the flavour block of a poe2db item page. */
export function parsePoe2dbItem(name: string, html: string): ItemInfo {
  const url = poe2dbUrl(name);
  const title = meta(html, 'og:title')?.trim();
  if (!title) return {name, title: name, lines: [], url, found: false};
  const lines = (meta(html, 'og:description') ?? '')
    .split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 16);
  const flavourHtml = html.match(/class="FlavourText"[^>]*>([\s\S]*?)<\/div>/)?.[1];
  const flavour = flavourHtml ? decode(flavourHtml.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : undefined;
  const image = meta(html, 'og:image');
  return {name, title, lines, url, found: true, ...(flavour ? {flavour} : {}), ...(image?.startsWith('https://cdn.poe2db.tw/') ? {image} : {})};
}
