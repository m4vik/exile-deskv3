# Price check v2 (Ctrl+Shift+E)

## Why
User: "price check UI is garbage, I can't select mods". Root cause: `shared/trade2Stats.json` had 43 stats,
so most lines had no Trade id and their checkbox was disabled. Several of its ids were also wrong
(e.g. `explicit.stat_3639275092` is Attribute Requirements, not "Quantity in your Maps").

## What changed
- `scripts/build-price-stats.mjs` (`npm run build-price-stats`) converts the Exiled Exchange 2 stat db
  (MIT, Kvan7/Exiled-Exchange-2 `renderer/public/data/{en,ru}/stats.ndjson`) into
  `shared/tradeData/priceStats.json` (2239 stats, EN + RU matchers, ~1 MB, 163 KB gzip). Re-run after a
  patch; it downloads from GitHub or takes two local paths.
- `shared/priceCheck.ts`
  - Every mod line is matched by template (numbers → `#`), EN and RU, with mod type from the suffix
    (`(implicit)`, `(rune)`, `(enchant)`, `(fractured)`, `(desecrated)`, `(crafted)`), negate matchers
    (`reduced` → negative), inverted Trade stats, multi-value averaging ("Adds 4 to 9" → 6.5), fixed-value
    and option stats (`id|option`), multi-line mods (2–3 lines), advanced-copy ranges stripped.
  - Waystone/tablet wording variants ("…in your Maps" ↔ "…in Map", "Map has …") are tried as a fallback.
  - The curated `trade2Stats.json` is kept only as (a) auto-select priority by wording and (b) a fallback
    matcher where EE2 confirms the id. It is not replaced (other features import it).
  - Stats with several ids (local + global, e.g. `+# to maximum Energy Shield`) go into a
    `{type: 'count', value: {min: 1}}` group like EE2.
  - Pseudo totals (`pseudoMods`, indices from 1000): total elemental / total / per-element resistance,
    life, mana, ES, attributes — only when ≥2 sources. Total elemental res and total life are
    auto-selected instead of the single lines (APT behaviour).
  - Lower-is-better mods get a default **max** instead of a min. Small integer counts (≤5) stay exact
    under −10/−20% (so "2 additional random Modifiers" searches min 2).
  - Waystone auto-select ranks by the conveyor's value tier from `classifyWaystoneMod` (top > high > medium).
  - New options: `maxs`, `status` (`securable` | `available` | `online` | `any`), `currency`
    (`any` | `exalted` | `chaos` | `divine`) + `priceMax` → `trade_filters.price`, `collapse` →
    `trade_filters.collapse`, `searchBy` (`base` | `category` | `name`) with Trade category ids by item
    class, `mapTierMin`. RU items (non-ASCII base) default to category search, since Trade only knows
    English base names. Old call signatures and fields (`statId`, `selected`, `highlight`…) still work.
- `src/quickPrice.tsx` + `src/priceCheck.css`: whole row toggles a mod (keyboard: Space/Enter); selected
  numeric rows show a slider (0…2× roll; drives max for lower-is-better) + min/max inputs; type tags
  (имплисит / руна / энчант / итог…); presets Точно/−10%/−20% + Все/Сброс; filters: listing type select,
  "1 лот на продавца", price currency (remembered in localStorage) + max price, search by this base / any
  base / this unique, iLvl, quality, sockets, waystone tier, corrupted. Results list shows whisper copy
  whenever the listing has one, otherwise "выкуп".
- `server/main.ts`: price-check returns all 10 fetched listings (was 6). No other server change.

## Verified
- `npx tsc --noEmit`, `npm test` (141/141, 3 new price-check tests), `npm run build`.
- UI in the browser (temporary preview page, removed): rare armour, waystone, RU ring samples; row
  toggle, currency switch, server-down error message.
- Live GGG trade API (curl, 4 requests on Standard): the generated query with pseudo ids, a count group,
  `status: available`, divine price, collapse was accepted (no error); waystone type and
  `explicit.stat_588512487` each return listings.

## Not verified
- In the Tauri overlay window (window fit with the taller panel) and with real in-game Ctrl+C text,
  especially RU client suffixes for implicit/rune lines (guessed: `(неявн…)`, `(руна)` …).
- Pseudo totals ignore Strength→Life; GGG's own pseudo may count more, so our min is on the safe side.
- Default currency is remembered per panel (localStorage), not in the Settings page.
- `priceStats.json` ids are EE2's as of today; refresh with `npm run build-price-stats` after patches.
