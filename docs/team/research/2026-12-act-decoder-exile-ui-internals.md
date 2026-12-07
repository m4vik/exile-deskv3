# How Exile-UI's Act-Decoder actually works (PoE 2) — and what to copy

Source: Lailloken/Exile-UI `9fe2da26020e78b037664b89aa0c32963ebaa95a` (2026-12-03, v1.66.4 — latest `main`).
Main file: `modules/act-decoder.ahk` (523 lines). Hotkeys: `modules/hotkeys.ahk`. Help texts: `data/english/help tooltips.json` → `actdecoder`.

## 1. Verdict on "automatic detection"

**Exile-UI does NOT analyse the screen for the Act-Decoder.** There is no `Gdip_BitmapFromScreen`, `ImageSearch`, `PixelGetColor` or OCR anywhere in `act-decoder.ahk`.
The only screen-reading code (`modules/screen-checks.ahk`) checks small fixed UI regions (skill tree, atlas, exchange, sanctum, async trade, runeshaping headers) to know which *panel* is open. It never looks at the minimap or the Tab map overlay.

What drives it:
- **Zone:** the area id from `Client.txt` (`vars.log.areaID`, e.g. `g1_13_1`). Images are looked up by file-name prefix.
- **Layout:** the *player* compares the identifier images with their own minimap and picks one (number key or click).

"Choosing/rating" a layout = selecting the identifier that matches, or discarding (excluding) the ones that don't. There is no star rating.

## 2. Images and naming (`img/GUI/act-decoder/zones 2/`, 331 JPEG 600×600)

| Name | Meaning | Code |
|---|---|---|
| `<areaid> 1`, `<areaid> 2`, … | Identifiers: what the minimap looks like near the entrance (white border) | `act-decoder.ahk:360` regex `\s(\d\|x)` |
| `<areaid> 1_1`, `1_2`, `2_1_3`… | Exact layouts for identifier 1 / 2; deeper suffix = next identifier level (another clue further in) | `:110` `Actdecoder_ImageSelect`, `:350` depth = count of `_` |
| `<areaid> x`, `x_x` | Legend / info box for that level (shown smaller, ×0.66) | `:359`, `:404` |
| `<areaid> y…` | Inconclusive *example* layouts (orange border baked into the image), shown only when the zone has no identifiers | `:360`, `:444-454` |
| `explanation.jpg` / `explanation_y.jpg` | General legend, shown while middle mouse is held | `:468-476` |

Display rule (`:353-443`): with no pick, show every identifier of the current level plus legends. After a pick (`subzone`), show the picked identifier's children. When a set has >2 candidates with further levels, the 3rd+ are drawn as tiny fuchsia-bordered thumbnails labelled "3" = "not these two, next set".

## 3. Every interaction

Showing the overlay
- **Hold Tab** (Exile-UI's global "tab" hotkey) for ≥200 ms in a zone that has images (`hotkeys.ahk:278-285`). Release hides it.
- Or an **alternative hotkey** (`act-decoder.ini → alternative hotkey`, `act-decoder.ahk:53-61`). It is only active when PoE is focused *and* the zone has images (`#If vars.actdecoder.zones[areaID]`). A tap shorter than 250 ms is passed through to the game (`:68-73`); holding shows the overlay.

While the overlay is up (`hotkeys.ahk:420-427, 603-606, 645-654`)
- **1 / 2** (also 4–6): select that identifier → its layouts appear. On a legend, the number hides it.
- **3**: discard the shown identifiers and cycle to the next set.
- **Q**: reset all picks, discards, rotations and flips for this zone.
- **Click an image**: select it. **Right-click**: discard/hide it.
- **Flip button**: click = mirror horizontally, right-click = mirror vertically. **Rotate button**: click = +90°, right-click = −90° (`act-decoder.ahk:241-264`). Operations stack per image; a per-image revert button appears. Some zones disable rotate/flip (`rota_block`, `:301`). Tip shown to the user: "always try mirroring before rotating".
- **Mouse wheel**: zoom ±0.1, from 0.4 up to 60% of monitor height (`:511-516`). **Middle mouse (hold)**: show the explanation legend.
- **Alt**: lock/unlock (`:503-507`).
  - Locked: the overlay stays after release, click-through (`+E0x20`), with configurable transparency (`trans_zones × 25`).
  - Locked size: optional fixed size (`locked size`, a fraction of monitor height).
  - Zone changes: it refreshes itself (`client log.ahk:289-290`).
- **Alt while not holding**: hide temporarily (`hotkeys.ahk:652-654`).
- **Buttons on the panel**:
  - Drag: long-press to move; right-click resets the position.
  - Alignment: toggles vertical/horizontal.
  - Reset this zone / reset all zones.
  - Help: hover for tips.

Position and persistence
- Default position: vertical layout on the left edge, centred vertically; horizontal at the top, centred (`:479-481`).
- Saved to `act-decoder.ini`: position, size, alignment, transparency, locked size, alternative hotkey.
- Picks, discards and rotations are **not saved**: they live in `vars.actdecoder.zone_layouts` for the session only.
- An image-pack updater checks branch `layouts_2/version 2.json` (`:117-139`).

## 4. The 4 videos (all by Lailloken; titles/descriptions/timestamps only — auto-captions are not downloadable without a browser token)

| Video | Date | Content per title/timestamps |
|---|---|---|
| `2nKLLfhFK_0` "Exile UI: Path of Exile 2 Full A1 Campaign Guide Showcase" (8 min) | 2026-05-23 | Full Act 1 run with the leveling tracker + decoder |
| `DUxosKr_vyc` "[pre-0.5] Exile UI: Path of Exile 2 Campaign Features" (2.5 min) | 2026-05-22 | Campaign features overview |
| `Z3Dzfi3SFj0` "[3.28] Exile UI: Campaign Features Showcase" (7 min) | 2026-03-05 | **PoE 1** (3.28): Act-Tracker, then Act-Decoder intro/usage/dead ends/A7 Vaal City |
| `SgzhR7-JNRQ` "Exile UI: PoE2 Act-Decoder Updates" (2.5 min) | 2026-02-27 | Before/after, A1 Red Vale, "aligned sample layouts", new: Grim Tangle, Valley of the Titans, Jungle Ruins |

None of the titles or descriptions claim automatic recognition. The code confirms that what you see in the videos is the player matching shapes by eye, with number keys, flip and rotate.

## 5. Expedition in Exile-UI
- **Map tracker** counts Expedition encounters in maps by parsing NPC dialogue in `Client.txt`. This requires `output_all_dialogue_to_chat=true` in the game config (`map tracker.ahk:53,70,1740+`; identifiers in the language file `log_expedition2`).
- **Stash-ninja**: poe.ninja prices over the Expedition / Verisium stash tab (`stash-ninja.ahk:76,112,412`).
- **Logbook map-info** (`client log.ahk:345`) is **PoE 1 only** (`!vars.poe_version`), as is the "expedition rumors" cheat sheet (letter-key image sheet, `cheat-sheets 2/[sample] expedition rumors`).
- Omni-key treats "Expedition Logbook" like a map item for mod info (`omni-key.ahk:350`).
- There is no Expedition planner (explosive placement, remnant mod evaluation) in PoE 2 tools I could verify. Price checkers (Exiled Exchange 2, poe2scout, poe.ninja) cover Expedition currency and artifacts via trade and exchange.

## 6. Feasibility of screen-based auto-detect for Exile Desk

Constraints:
- **Different visual domain.** The reference images are 600×600 hand-drawn *tracings* with coloured arrows and markers, while the live minimap is a noisy partial reveal. It has fog, the player arrow, icons, and user-set opacity/zoom; the Tab overlay is translucent over the scene.
- **Mirror and rotate.** The same identifier appears mirrored or rotated in-game, which is why Exile-UI has those buttons.
- **The useful clue is near the entrance,** so it is only visible after a few seconds of exploring.

Recommended implementation, as an "assist" rather than authority:
1. **Trigger:** on the decoder key only (never polling).
2. **Capture:** Rust GDI `BitBlt` of the minimap rectangle (top-right; user-calibrated once in settings, saved per resolution), plus optionally the full screen while Tab is held. About 1 ms.
3. **Preprocess the capture:**
   - Keep the bright, low-saturation wall/edge pixels (HSV threshold).
   - Drop icons by colour; mask the centre arrow.
   - Downscale to 64×64 binary and apply a distance transform.
4. **Preprocess the references** (offline, at build time):
   - Mask the coloured annotations (orange/green/purple arrows and markers), keep the white line art.
   - Downscale to 64×64 in 8 orientations (4 rotations × mirror).
5. **Score:** chamfer distance (or NCC on blurred edges) for each identifier × orientation of the current zone (≤ 6 × 8 = 48 comparisons, under 5 ms in TypeScript or Rust).
6. **Use the result:**
   - Show identifiers sorted by score with a confidence %.
   - Pre-rotate and mirror the best match to its orientation.
   - Auto-select only when the best match beats the second by a clear margin.
   - The user can always override with the number keys.
7. **Expected accuracy:** low to moderate against tracings; it must be validated per zone with recorded screenshots before being trusted.

The more reliable alternative is a **personal reference library** that compares real minimaps with real minimaps:
- When the player confirms a layout (number key), save the 64×64 processed minimap capture under that zone/identifier id in the app data folder.
- Next time, match against these same-domain captures first, then fall back to the tracings.

After one or two runs, accuracy should become good. It needs no memory reading and costs one capture per key press.

Not possible: predicting the layout from the `Client.txt` seed. The seed feeds the game's private generator, so mapping seed → layout would need game internals.

Rating and choosing (what users perceive as "rate"): replicate the Exile-UI model — select / discard / next set / reset / flip / rotate. Optionally persist the per-zone pick history as "last time it was layout N", which Exile-UI does not do.
