# Guide data sources

| File | Source | Commit | Date | Patch |
|---|---|---|---|---|
| `../builds/cobraweed-monk.json`, `../builds/cobraweed-ice-shot.json` (built-in zone guides), `cobraweed-generic.json` (test fixture) | github.com/CobraWeed/POE2LevelingGuides | `0bc1f50` | 2026-09-03 | 0.5 |
| `exile-ui-default-guide-2.json` (import test fixture) | github.com/Lailloken/Exile-UI `data/english/[leveltracker] default guide 2.json` | `9fe2da2` | 2026-12-03 | 0.5.5 |
| `/public/act-decoder/*.jpg` (Act-Decoder pictures, 331) | github.com/Lailloken/Exile-UI `img/GUI/act-decoder/zones 2` | `9fe2da2` | 2026-05-09 (last image change) | 0.5.5 |

Format of the Exile-UI / CobraWeed guides: `[act][step][line]`, see `shared/guide/importers.ts`.
