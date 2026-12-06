# Handoff: Map conveyor — mod values, manual fixes, fast removal (2026-12-06)

## What changed
- **`shared/waystoneMods.ts`** is now the rule engine for Waystone/Tablet mods: tiers `top` (45), `high` (22), `medium` (10), EN + RU wording, numeric thresholds (`strongAt`: smaller rolls drop a tier; small rolls of a danger mod are not flagged), per-unit weights (`2 additional random Modifiers` = 2 × 45).
  - `classifyWaystoneMod(line, settings?)` keeps its old shape for the price check (`{kind, reason}`) and adds `tier`, `weight`, `ruleId`, `label`.
  - `parseWaystoneProperties` reads the waystone property block (`Item Rarity: +62% (augmented)`, `Pack Size`, `Rare Monsters`, `Waystone Drop Chance`… EN + RU), scored by `scoreWaystoneProperties`.
  - `extractWaystoneModLines` — own mod-line extraction (RU mods with a colon such as `…случайных свойств: 2` stay mods).
  - User settings (`tierOverrides`, `custom` rules) live in a module-level "active settings" set by the conveyor, so the price check's highlighting follows them too once the conveyor has loaded them.
- **`shared/tabletRoller.ts`** `scoreRolledItem(raw, profile, {settings, overrides})`: score = rule weights + property weights + 6 per profile target − 20 per danger. Any top mod ⇒ score ≥ 70 ⇒ «Продавать». Returns `mods: RolledMod[]` (per line: kind, tier, weight, manual).
- **`shared/stashConveyor.ts`**: `item.overrides` (per-mod manual fix), `setConveyorModOverride`, `removeConveyorItems` / `restoreConveyorItems` (undo), `rescoreConveyor(state, profile, settings)`. Two demo items added (2 additional modifiers waystone with properties; tablet of Undertaking).
- **`src/stashConveyor.tsx`** + new **`src/conveyor.css`**:
  - Inspector mods are clickable: LMB = valuable/unset, RMB = danger/unset; manual lines are dashed and say «вручную». Tier badge shows weight («Топ +90»).
  - «Ценные моды» panel: tier per built-in rule (Топ/Ценно/Плюс/Выкл), danger rules on/off, own rules by text (`#` = number) or `/regex/`, reset. Saved in `conveyor-mod-rules-v1`; saved items are rescored on load.
  - ★ on grid cells with a top mod.
  - RMB on a grid cell deletes it; Delete — selected item; Shift+Delete or «Очистить · Shift+Del» — whole batch; Ctrl+Z or «Вернуть» — undo the last removal. Window-local keys only (ignored in inputs), no global hotkey added.

## Ranking (sources)
Wording: Exiled Exchange 2 stat DB (MIT) EN/RU, poe2db.tw Waystones & Precursor Tablet mod tables (0.5.x). Tiers are judgement:
- **Top**: Map has N additional random Modifiers; Rare Monsters have N additional Modifiers; increased Quantity of Items found; N≥2 additional Abysses / overrun / Abyss pits always or twice as likely to have rewards; Delirium fog never dissipates.
- **High**: Item Rarity (<30% → medium), Pack Size (<10% → medium), more Rare Monsters / Monster Rarity / surpassing extra modifier / extra abyssal modifier (<20% → medium), Waystone quantity (<20% → medium), Map Bosses have extra modifier, Abyssal Depths, single extra Breach/Abyss/Ritual.
- **Medium**: magic monsters, extra strongboxes/essences/shrines/exiles/spirits/rare chests, boss loot, splinters, desecrated currency, gold, experience, irradiation, other Delirium.
- **Danger**: less recovery / no regen, −max res, elemental penetration, "deal no damage 3 of 10 s", reflect, Temporal Chains, extra damage ≥20%, ground patches, ES on monsters, less defences.

## Verified
`npx tsc --noEmit`, `npm test` (138/138, new `server/waystoneMods.test.ts`), `npm run build`. In the browser dev build: demo batch, ★ markers, tier badges, manual toggle («Ценно · вручную»), RMB delete + Ctrl+Z undo, «Очистить» + undo message, rules panel render.

## Not verified
- Real 0.5 waystone/tablet copies from the game (EN and RU) — property names and RU wording are from EE2 data, not a live copy.
- Shift+Delete in the browser tool (it blocks that chord); the handler is the same code path as the button.
- Whether "Map has N additional random Modifiers" appears on waystones themselves (poe2db lists it as a tablet suffix «of Undertaking»); it is scored top wherever it appears.
- Note for price check owners: `extractModLines` in `shared/priceCheck.ts` drops any `Key: value` line, which also drops RU mods with a colon (`Карта имеет дополнительных случайных свойств: 2`).
