export interface TradeWhisper {
  id: string;
  timestamp: string;
  player: string;
  item: string;
  price: string;
  league: string;
  stashTab?: string;
  left?: number;
  top?: number;
  rawLine: string;
}

export interface WhisperQuickReply {
  id: string;
  label: string;
  command: string;
}

/**
 * Strips any control characters / newlines from a player name before building chat commands.
 */
export function sanitizePlayerName(raw: string): string {
  return raw.replace(/[\r\n\t\x00-\x1f\x7f]/g, '').trim().slice(0, 64);
}

/**
 * Parses a PoE 2 Client.txt `@From` incoming trade whisper line (EN or RU).
 * Returns null for non-trade lines or outgoing `@To` whispers.
 */
export function parseTradeWhisper(line: string): TradeWhisper | null {
  if (!line || !line.includes('@From')) return null;

  const tsMatch = line.match(/^(\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}:\d{2})/);
  const timestamp = tsMatch ? tsMatch[1].slice(11) : '';

  const fromMatch = line.match(/@From\s+(?:<[^>]+>\s+)?([^:\r\n]+):\s*(.+)$/);
  if (!fromMatch) return null;

  const player = sanitizePlayerName(fromMatch[1]);
  const body = fromMatch[2].trim();
  if (!player || !body) return null;

  // Standard EN PoE 2 trade whisper:
  // Hi, I would like to buy your <item> listed for <price> in <league> (stash tab "<tab>"; position: left X, top Y)
  const enFull = body.match(
    /Hi,\s+I\s+(?:would\s+like|'d\s+like)\s+to\s+buy\s+your\s+(.+?)\s+listed\s+for\s+(.+?)\s+in\s+([^(\r\n]+?)(?:\s*\(stash\s+tab\s+"([^"]+)";\s*position:\s*left\s+(\d+),\s*top\s+(\d+)\))?$/i,
  );
  if (enFull) {
    return {
      id: `${timestamp}_${player}_${enFull[1].slice(0, 24)}`,
      timestamp,
      player,
      item: enFull[1].trim(),
      price: enFull[2].trim(),
      league: enFull[3].trim(),
      stashTab: enFull[4]?.trim(),
      left: enFull[5] ? Number(enFull[5]) : undefined,
      top: enFull[6] ? Number(enFull[6]) : undefined,
      rawLine: line,
    };
  }

  // Standard RU PoE 2 trade whisper:
  // Здравствуйте, хочу купить у вас <item> за <price> в лиге <league> (секция "<tab>"; позиция: X слева, Y сверху)
  const ruFull = body.match(
    /хочу\s+купить\s+у\s+вас\s+(.+?)\s+за\s+(.+?)\s+в\s+лиге\s+([^(\r\n]+?)(?:\s*\(секция\s+"([^"]+)";\s*позиция:\s*(\d+)\s+слева,\s*(\d+)\s+сверху\))?$/i,
  );
  if (ruFull) {
    return {
      id: `${timestamp}_${player}_${ruFull[1].slice(0, 24)}`,
      timestamp,
      player,
      item: ruFull[1].trim(),
      price: ruFull[2].trim(),
      league: ruFull[3].trim(),
      stashTab: ruFull[4]?.trim(),
      left: ruFull[5] ? Number(ruFull[5]) : undefined,
      top: ruFull[6] ? Number(ruFull[6]) : undefined,
      rawLine: line,
    };
  }

  // Direct currency / bulk whisper fallback ("Hi, I'd like to buy your 10 Divine Orb for my ...")
  const enBulk = body.match(/Hi,\s+I(?:'d|\s+would)\s+like\s+to\s+buy\s+your\s+(.+?)\s+for\s+my\s+(.+?)\s+in\s+(.+)$/i);
  if (enBulk) {
    return {
      id: `${timestamp}_${player}_${enBulk[1].slice(0, 24)}`,
      timestamp,
      player,
      item: enBulk[1].trim(),
      price: enBulk[2].trim(),
      league: enBulk[3].trim(),
      rawLine: line,
    };
  }

  return null;
}

export function buildWhisperReplies(whisper: TradeWhisper): WhisperQuickReply[] {
  const player = sanitizePlayerName(whisper.player);
  if (!player) return [];
  return [
    {id: 'invite', label: 'Invite', command: `/invite ${player}`},
    {id: 'wait', label: '1 min', command: `@${player} 1 min, in map`},
    {id: 'trade', label: 'Trade', command: `/tradewith ${player}`},
    {id: 'ty', label: 'Ty', command: `@${player} ty, gl!`},
    {id: 'sold', label: 'Sold', command: `@${player} sold, sry`},
  ];
}

export const DEMO_TRADE_WHISPER_LINE =
  '2026/12/06 14:22:18 123456 abc [INFO Client 42] @From <GUILD> FrostBuyer: Hi, I would like to buy your Gilded Sanctum Waystone (Tier 15) listed for 35 exalted in Runes of Aldur (stash tab "Tablets & Waystones"; position: left 1, top 1)';
