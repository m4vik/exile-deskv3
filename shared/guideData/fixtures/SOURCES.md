# Guide fixtures — sources and licences

Verbatim copies, used only as parser/adapter test fixtures. Do not edit by hand.

| File | Source | Commit | Commit date | Patch | Licence |
|---|---|---|---|---|---|
| `cobraweed-generic.json` | https://github.com/CobraWeed/POE2LevelingGuides/blob/0bc1f50ecd34b84c2313b91aff51f18113dbee6a/Campaign%20Guide%20Generic.json | `0bc1f50` | 2026-09-03 | "Update 0.5" (README) | **None declared** (no LICENSE file → all rights reserved by default) |
| `cobraweed-monk.json` | …/Campaign%20Guide%20Monk%20Build.json (Glacial Cascade Monk, build by GuyThatDies) | `0bc1f50` | 2026-09-03 | 0.5 | None declared |
| `cobraweed-ice-shot.json` | …/Campaign%20Guide%20Ice%20Shot%20Build.json (Ice Shot Deadeye, build by FubGun) | `0bc1f50` | 2026-09-03 | 0.5 | None declared |
| `exile-ui-default-guide-2.json` | https://github.com/Lailloken/Exile-UI/blob/9fe2da26020e78b037664b89aa0c32963ebaa95a/data/english/%5Bleveltracker%5D%20default%20guide%202.json | `9fe2da2` | 2026-12-03 (v1.66.4) | 0.5.5, "initial preparations for 1.0" | MIT © 2022 Lailloken |

## Licence notes

- **CobraWeed** has no licence. Keep these three files as local test fixtures only; do **not** bundle them into the app or
  derive shipped content from them. Users import their own copy at runtime (clipboard / file), exactly like Exile-UI does.
- **Exile-UI** is MIT: redistribution is fine with the copyright + licence notice.

## Format (shared by both)

`[act][step][line]` — three nested arrays of strings. Exile-UI's PoE 2 guide has 7 top-level groups (Acts 1–4 + 3 Interludes);
CobraWeed has 7 acts with 25/19/21/20/9/7/8 steps.

Line markup:

- `(color:<name|hex>)TEXT` — colour; in CobraWeed a line like `(color:aqua)GENERAL` or `(color:99ddff)GLACIAL CASCADE MONK BUILD`
  is a **section header**: the following lines belong to the generic route or to the build until the next header.
- `(img:<icon>)` — inline icon: `waypoint`, `checkpoint`, `portal`, `quest`, `quest_2`, `skill`, `skill2`, `support`, `support2`,
  `craft`, `skip`, `in-out`, `in-out2`, `jeweller`, `artificer`, `exa`, `rune`, `b-rune`, `ring`, `arena`, `gcp`, `regal`, `0`–`7` (compass/edge numbers) …
- `(hint)` prefix — secondary/hint line; `_` after it = indentation level.
- `(quest:<item>)` — quest item; `arena:<name>` — boss arena; `<class>` — class-specific line.
- `areaid<id> ;; <display name>` — zone reference (e.g. `areaidg1_4 ;; the grelwood`). The **last** `areaid` in a step is the
  zone the step leads to: the step's lines are done in the zone *before* it.
- `_` inside words = space (`the_bloated_miller`); `||` separates two actions on one line.
