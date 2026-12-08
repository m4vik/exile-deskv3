# Exile Desk UI standards

The app should read like a finished tool for players, not a dev build: short, scannable, icon-first,
the same building block everywhere for the same job. Foundation code: `src/ui/ui.css` (tokens and
classes), `src/ui/components.tsx` (React parts), `src/ui/icons.tsx` (UI line icons).

## 1. Look

- **Palette.** Near-black warm surfaces; PoE gold (`--ui-accent`) only for the one main action,
  the current place (active nav, pressed toggle, focus) and highlights. Green `--ui-positive` and
  red `--ui-negative` only for meaning (gain/loss, ok/problem), never decoration. Item names use the
  game's colours (`--ui-r-unique`, `--ui-r-gem`, …).
- **Never hard-code colours, radii or font sizes** in new rules. Use the `--ui-*` tokens. Old aliases
  (`--mint`, `--surface`, `--line`, `--muted`) still work but new code uses `--ui-*`.
- **Contrast.** Body text ≥ 4.5:1 on its background. Muted text uses `--ui-muted` or `--ui-faint`,
  never opacity on text.
- **Type scale:** 11 / 12 / 13 / 14 / 16 / 20 / 24 px (`--ui-text-*`). Page title 24, card title 16,
  sub-title 14, body 13–14, labels and captions 11–12. Numbers: `.ui-num` (mono, tabular).
- **Spacing:** 4 px grid (`--ui-space-1..6`). Card padding 16/24. Gap between cards 16.
- **Radius:** controls 6, cards 10. No other values.

## 2. Structure of a page

1. Page header comes from the shell (title + one-line description). Don't repeat it in the page.
2. If the page is a flow (do A, then B, then C), start with **`.ui-steps`** (the Conveyor pattern):
   numbered tiles, 3–4 words of title, ≤ 1 short line each, the live step gets `.ui-step-live`.
3. Content goes in **cards** (`<section>` or `<Card>` / `.ui-card`). A card has a title row
   (`.ui-card-head`: title, optional `<Help>`, actions on the right) and a body.
4. A card inside a card is a flat tile (`.ui-tile`), not a second bordered frame.

## 3. Words

- **At most one short sentence of visible help per card** (≈ 120 characters). Everything else goes
  into `<Help>` (a "?" next to the title) or a collapsed `<details>`.
- No paragraphs that explain how the code works, data sources, or edge cases on the main surface.
  Put sources in `<Help>` or a footer `small`.
- Labels are nouns ("Budget", "League"); buttons are verbs ("Search", "Add to log").
- UI copy is English, sentence case, no trailing periods on labels or buttons.
- Key references use `<KeyList rows={[[<kbd/>, 'what']]}/>` (`.ui-keys`), not prose.

## 4. Items: icons instead of names

- **Every place an item name is shown, show `<ItemIcon id=… />` instead.** The name, its mods or
  description from poe2db (full card for uniques), and a "click to open" hint are in the hover card.
  Clicking the icon opens the item on poe2db.
- Use `label` (icon + name) only where people scan or compare by name: search results, tables,
  the selected item's header. Use icon only in dense rows, chips, tickers, costs, rewards.
- Amounts go on the icon: `<ItemIcon id="divine" count={3}/>`.
- Inside another clickable element (a row button) pass `link={false}` (no nested clickables); the
  hover card still works.
- Don't write "Chaos Orb", "Exalted" etc. as text next to numbers when an icon fits: `12 <ItemIcon id="chaos" size={16}/>`.
- Windows need `<ItemTooltips/>` once (already mounted for every window in `entry.tsx`).

## 5. Controls

- **Buttons.** Default = secondary. `.primary` (gold) = the main action, **one per card**.
  `.ghost` for low-priority actions, `.danger` for destructive ones (always confirm).
  Icon-only buttons: `.ui-icon-btn` with `<UiIcon/>`, plus `title` and `aria-label`.
- **One choice out of a few** (period, currency, mode): `.ui-segmented` with `aria-pressed` buttons.
  Any button with `aria-pressed="true"` already looks selected.
- **Status words**: `.ui-badge` (+ `-accent`, `-positive`, `-negative`, `-warning`, `-info`).
- **Numbers that matter**: `.ui-stats` / `.ui-stat` (label on top, big mono value).
- **Empty**: `<EmptyState icon title action/>` — what's missing + one action. No "Nothing here yet."
  paragraphs.
- **Errors and notices**: `.ui-notice` (+ `-warning`, `-negative`, `-info`) with `role="alert"` for errors.
- **Forms**: label above field (`label` is grid), hint as `small` under the field, max one line.
- **No nested scroll boxes** on dashboard pages (they swallow the wheel). Let the page scroll; cap
  long lists by count with a "Show all" button instead.

## 6. In-game surfaces (overlay, wheel, bars, floating panels)

- Same tokens. Background `--ui-overlay`, one 1 px border `--ui-line-strong` (gold `--ui-accent-line`
  for the focused/primary panel), radius 10, shadow `--ui-shadow`.
- Even denser: no help sentences at all, titles ≤ 3 words, everything else in hover cards.
- Every action reachable by keyboard; Esc closes.
- Never take keyboard focus from the game unless the user opened the window on purpose.

## 7. Done means

- `npx tsc --noEmit` and `npm test` pass.
- Checked in the browser (`npm run dev`, port 3000) at 1100×730 (the default window) and ~1600 px.
- No visible paragraph longer than one sentence per card; no plain-text item names where an icon fits.
