# Expedition / reward prices — research and design (2026-12-07, patch 0.5.5 "Runes of Aldur")

## What the reward choice looks like in 0.5.5
Sources: poe2db.tw/us/Runes_of_Aldur, /us/Expedition, /us/Verisium (fetched 2026-12-07).
- Runes of Aldur merged Expedition into **Remnants**: every area has a Remnant; you inscribe Runic Recipes into its 2–10
  slots and **choose the item it crafts** ("Runeshape Combination"), then fight waves and claim it. Some Remnants add a
  guaranteed Bonus Reward. In the endgame the Expedition mechanic uses the same Remnants.
- Craftable outputs: 13 Ancient Runes, 13 Mythical early runes, 15 meta-crafting runes, 15+ Runic Ward runes,
  3 Fluxes (Blazing / Chilling / Void, plus Perfect Flux), 13 Alloys (Runic, Adaptive, … Sovereign), 8 Kalguuran supports.
  Expedition currency also includes Logbooks and Sagas (Olroth's, Uhtred's, Vorana's). Verisium is the league metal.
- Other "pick a reward" windows with item names: vendors (Rog, Gwennen, Tujen, Dannig in Kingsmarch), Ritual altar,
  reward chests.

## Price coverage (poe.ninja PoE 2 exchange, via the local market server /v1/overview)
- `Runes` 55 items (incl. Ancient runes), `Expedition` 8 (Fluxes, Logbook, Sagas), `Currency` 41, plus SoulCores,
  Essences, Fragments, Abyss, Ritual, Delirium, Breach. The server now also allows `Expedition`, `Fragments`, `Abyss`.
- **Not priced:** Alloys and Kalguuran supports (no poe.ninja category). They are still recognised and tagged "no price".

## Design
- Hotkey **Ctrl+Shift+E** (configurable): capture the whole game client (GDI, pixels already on screen, no memory
  reading) → invert to dark-on-light grey → ×2 upscale when ≤1200 px tall → Windows OCR (en-US) → lines with boxes.
  Whole client, not "panel under cursor", because Remnant / vendor / Ritual panels open in different places.
- `shared/rewardPrices.ts`: stack sizes (`3x`, `x3`, `(3)`), UI-chrome filter, OCR look-alike folding (0→o, l/1→i, rn→m),
  edit distance ≤18 % of length, substring search for joined lines; price × quantity; sort by value.
- Overlay window `rewards`: transparent, click-through, never activates; tag right of each name, best pick starred,
  summary top-right; hides after 12 s or on the next press. Ctrl+D on an item remains the full price check.

## Caveats
- OCR quality depends on font size and backgrounds; small 1080p text and items shown only as icons (no name) are missed.
- Remnant recipe names may differ from the crafted item name; matching works on the item names shown.
- 1.0 (2026-12-11) may rename/move these items; prices follow poe.ninja automatically.
