# Research: sources, patch status, Act-Decoder (2026-12-07)

## 1. Patch verdict

| Evidence | Date | Says |
|---|---|---|
| poe2db.tw home: "Release 1.0" countdown (`data-countdown` 1796972400 / 1797015600) | read 2026-12-07 | Realm down **2026-12-11 07:00 UTC**, 1.0 starts **2026-12-11 19:00 UTC** |
| https://poe2db.tw/us/Version_1.0.0 — "1.0.0 Content Update — Path of Exile 2 Full Release" | published before launch | Acts 5–6 added (24+ areas), **Interludes removed**, league "Conquerors of Wraeclast", Duelist + Shadow, Charm slots max 6 |
| poe2db version list | — | latest live hotfix **0.5.5e** |
| https://poe2db.tw/us/Act_5 | read 2026-12-07 | "Act 5 Area /0" — area list not datamined yet |
| domistae/poe2-leveling README, commit `58eb4c9` 2026-12-06 | — | target patch **0.5.5**, Act V "coming with 1.0" |
| Lailloken/Exile-UI changelog v1.66.4, commit `9fe2da2` 2026-12-03 | — | "initial preparations for 1.0 launch" |
| CobraWeed/POE2LevelingGuides, commit `0bc1f50` 2026-09-03 | — | "Update 0.5" |
| andreins/ExileXP v0.1.2, commit `ddb8255` 2026-05-29 | — | "updated for the 0.5 patch" |

**Verdict:** today the live realm is **0.5.5 (hotfix e), Early Access**. **PoE 2 1.0.0 launches in 4 days (2026-12-11 19:00 UTC)**.
Ship data as `0.5.5` and design for a fast 1.0 swap:
- Acts 1–4: 0.5.5 data is current; re-verify after launch (Act 1 quest change: *Finding the Forge* now from Renly after healing the Hooded One).
- Interludes: keep, flagged `removedIn: "1.0.0"`; hide them once the league is 1.0.
- Acts 5–6: no area names/ids exist publicly yet → keep the current manual template; fill in after launch from poe2db / Exile-UI / domistae.
- `pathofexile.com` (forum, `/api/leagues`) is behind Cloudflare for curl — use poe2db or a browser.

## 2. Lailloken/Exile-UI (MIT, `9fe2da2`, 2026-12-03)

**Zone detection (Client.txt):** `modules/client log.ahk` tails the log and parses `Generating level <n> area "<AREA_ID>" with seed <s>`
→ `areaID` (e.g. `g1_4`), plus level/class lines. Everything (Act-Tracker, Act-Decoder) is keyed on the **area id**, not the display name.
ExileXP adds two more signals worth reusing: `You have entered X.` and `[SCENE] Set Source [Display Name]` (ignore `(null)`/`(unknown)`).

**PoE 2 guide format** (`data/english/[leveltracker] default guide 2.json`, areas in `[leveltracker] areas 2.json` with level
"recommendation" per zone): `[group][step][line]` strings with inline markup — see `shared/guideData/fixtures/SOURCES.md`.

**Act-Decoder** (`modules/act-decoder.ahk`, images in `img/GUI/act-decoder/zones 2/`, 332 JPEGs, all 600×600, ~13 MB; pack updated from
branch `layouts_2`, `version 2.json` = 1, last image commit 2026-05-09):
- File naming: `"<areaid> <n>.jpg"` = **identifier** (minimap clue near the entrance), `"<areaid> <n>_<m>[_k…].jpg"` = layout(s) for that
  identifier (deeper suffix = next identifier level, e.g. Valley of the Titans has a 4-level tree, 28 images), `x` = legend/info box,
  `explanation.jpg` = legend (point of interest, suggested order, alt./shared location, minimap clues, boss/optional boss).
- UX: **hold** the widget key (or an alternative hotkey — README recommends a mouse thumb button for WASD; a short **tap is passed
  through** to the game after 250 ms test) → overlay of identifiers; **1/2** select the matching identifier, **3** discards the set and
  cycles to the next, **Q** resets, **Alt** locks the overlay (then click-through, adjustable opacity, separate zoom), scroll zooms,
  click/right-click **flip/rotate** (layouts are randomly mirrored/rotated; "try mirroring before rotating"). Orange border = inconclusive
  example; white border = exact identifiers. Selections persist per zone until reset.
- Coverage (PoE 2): 80 areas have images. **24 "decoder" zones** (identifier → exact layout tree, e.g. Clearfell, Red Vale, Grim Tangle,
  Mausoleum, Ogham Farmlands/Village/Manor, Manor Ramparts, Traitor's Passage, Buried Shrines, Valley of the Titans, Jungle Ruins,
  Apex of Filth, Heart of the Tribe, Abandoned Prison…). **56 "examples" zones** (1–5 full example layouts only, incl. all Interlude zones).
  Towns, trials, Riverbank, Matlan Waterways, Dreadnought: no images.

**Licence verdict (images):** the repo is **MIT © 2022 Lailloken**; the images are in the repo with no separate licence, so redistribution
is allowed **with the MIT notice + attribution**. They are hand-drawn tracings of in-game minimaps (GGG content), so: don't bundle them in
the installer by default — offer an **optional, user-triggered layout pack download** pinned to a commit (raw.githubusercontent URLs are in
`actDecoder.json`), cache locally, show attribution + MIT text in the pack's About, and allow a user-supplied folder.

## 3. CobraWeed/POE2LevelingGuides (`0bc1f50`, 2026-09-03, "Update 0.5", **no licence**)

Seven files, identical structure (7 acts; 25/19/21/20/9/7/8 steps): Generic, Grenade (Mercenary, GuyThatDies), Ice Shot (Deadeye, FubGun),
Glacial Cascade Monk, Mercenary Twisters, Huntress Twisters, Disciple of Varashta. Same markup as Exile-UI. Each step mixes sections via
header lines `(color:aqua)GENERAL` and `(color:<hex>)<BUILD NAME>` → an adapter can split every step into a **generic layer** and a
**build layer** for the same zone. Samples (generic, monk, ice shot) + Exile-UI default guide saved under `shared/guideData/fixtures/`.
No licence ⇒ use only as local test fixtures; users import their own files at runtime (as with Exile-UI's clipboard import).

## 4. domistae/poe2-leveling (MIT, `58eb4c9`, 2026-12-06, 0.5.5)

Static HTML with clean semantic markup (`zone-header`, `step-content`, spans `npc|boss|item|loc`, `reward-tag perm|gem|asc|craft|optional`,
`note tip|warning|cue|change`). Parsed into **`shared/guideData/genericRoute.0.5.5.json`**: 5 groups (act1–4 + interludes), 91 zone visits,
steps with `[[kind:slug|Display]]` tokens, permanent rewards (13 skill-point, 4 resist, 3 spirit, 2 life, 1 charm, 3 ascendancy, 7 other),
`areaId` (from `shared/campaignZones.json` / Exile-UI areas), `areaLevel`, `waypoint`/`town`, `visit: return|end-of-act`, `cues` (visual layout
cues, 12 zones). **`shared/guideData/entities.json`**: 311 entities (73 bosses, 38 NPCs, 109 areas, 27 objects such as chests/altars/caches,
62 items) with summary = the source sentence, `where`, `source`, `verified: true`; `image: null` everywhere (no licensed images found).
Note: there is **no "Lesser Jewel"** item in PoE 2 — added `item:lesser-jewel` as an alias to `item:lesser-jewellers-orb`
("Sets a Skill Gem to have 3 Support Gem Sockets", poe2db).

## 5. andreins/ExileXP (MIT, v0.1.2, 2026-05-29, 0.5) — patterns worth copying

- Campaign schema (`src/types/guide.ts`): `ActGuide → ZoneGuide{tasks, notes, tags}`, `GuideTask{text, optional, boss, rewards[]}`;
  **profiles override zones** (`ZoneOverride` replaces tasks/notes per zone id) — simple "build layer" merge, memoised per profile.
- Inline markup `{npc:X} {boss:X} {loc:X} {item:X}` rendered by one regex → spans (same idea as our `[[kind:slug|X]]`).
- Client.txt: `fs.watchFile` **1 s** polling on size, reads only the appended delta, handles rotation (size < offset → 0), and on start
  scans the **last 64 KB** to recover the current zone. Side zones map to their parent zone so the guide doesn't jump. Unknown area ids are
  learned at runtime from one manual click.
- Per-act **vendor regex** strings (`src/data/shopRegex.ts`, quoted to switch PoE 2 search into regex mode) with a Copy button.
- Per-act gem panel: skills + supports + sections (`warning/order/mapping/bossing/priority`).
- Focus-aware hide + click-through toggle with the toggle itself always clickable.

## 6. Act-Decoder feasibility for PoE 2 → `shared/guideData/actDecoder.json`

PoE 2 campaign zones are procedurally assembled, but most use a **small set of macro layouts that are mirrored/rotated** (that's why
Exile-UI needs flip/rotate). Recommendations:

1. **`layouts` / variantKind `decoder` (24 zones):** show the zone's identifier thumbnails on the hotkey; user picks 1/2/3 (or clicks);
   show the exact layout. Automatic matching is *possible* only against the **large map overlay (Tab)** near the entrance, but must search 8
   orientations × N identifiers and the overlay is translucent over gameplay → high false-match risk and CPU cost. **Recommendation: manual
   pick first**; optional assisted match later (one screenshot on hotkey press only, downscaled edge map vs identifier edge maps, never
   continuous capture).
2. **`layouts` / variantKind `examples` (56 zones):** show 1–5 example layouts with an "inconclusive" badge plus the text **rule** where one
   exists; no matching.
3. **`rule` (1 extra zone, plus rules embedded in 30+ `layouts` zones):** one-line reading rule ("follow the river upstream", "exit opposite
   the waypoint", "follow the railroad turnouts", "parchment branch → Balbala, other branch → exit") from domistae cues + Exile-UI guide
   hints. Rule attribution from the Exile-UI guide is inferred from guide order — treat as good-but-unverified.
4. **`none` (6 zones):** Riverbank, trials, Matlan Waterways, Dreadnought, Plunder's Point — nothing to show; don't open the overlay.

Key by **area id** (Client.txt `Generating level … area "<ID>"`), fall back to the display name. Interlude (P1–P3) entries carry
`removedIn: "1.0.0"`. Hotkey: hold-to-show, tap passes through, rebindable (mouse XButton default suggestion), numbers only while held
(don't steal 1–3 from the skill bar otherwise), overlay click-through when locked.

## Files written

- `shared/guideData/genericRoute.0.5.5.json` — generic route layer (domistae, MIT)
- `shared/guideData/entities.json` — tooltip entity catalogue
- `shared/guideData/actDecoder.json` — per-zone decoder mode, rules, image URLs (pinned to Exile-UI `9fe2da2`), pack metadata, UX notes
- `shared/guideData/fixtures/` — CobraWeed generic/monk/ice-shot + Exile-UI default guide 2 (verbatim) + `SOURCES.md`

(`shared/guideData/genericRoute.json` = `{"patch":"pending","acts":[]}` was not written by this research pass.)
