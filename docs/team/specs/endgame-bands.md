От: UX-дизайнер + Техлид  Кому: Кодеры / QA  Задача: B2, B3, B4, A2, A3, A4, F2  Дата: 2026-12-06
Итог (1–3 строки): Спека и техплан Цикла 2: перевод инфо-полос в эндгейм-режим (4 компактные карточки вместо кампанейских + тумблер `Кампания | Эндгейм` + умная подсказка по дефициту статов с regex), исправление P0-багов оверлея (повторный Alt+Tab, вставка regex, хоткей и колесо прайс-чека, удаление OCR на `C`) и оптимизация F2 (убрать SQLite-поллинг в `bands.rs`, lazy-сплит бандла 2.3 MB, пауза скрытых таймеров).
Что сделано / найдено: Определены точные контракты данных, UI-состояния и критерии приёмки.
Доказательства: Основано на `research/endgame-0.5.5.md`, `perf/baseline.md`, `qa/cycle-1-regression.md`, `ADR-004`, `ADR-006`, `ADR-007`.
Не проверено: Внутриигровая проверка Windows-части выполняется по чек-листу после сборки.
Что нужно от получателя: Реализовать точно по контрактам ниже и прогнать автотесты + браузерную проверку.

---

# Спецификация Цикла 2: Эндгейм-полосы (B2–B4), Оверлей (A2–A4) и Оптимизация (F2)

## 1. UX-схема Эндгейм-полос (переиспользуем `band-top` / `band-bottom`, 0 новых WebView2)

### Верхняя строка (`CharacterRow`)
- **Слева:** Уровень, имя/класс (`Client.txt`), текущая зона (EN) и уровень зоны. В режиме кампании — строка штрафа XP.
- **По центру:** Сопротивления (`Огонь`, `Холод`, `Молния`, `Хаос`) и защита (`Life / Life + ES`, `Evasion / Armour / ES`). В эндгейм-режиме цели сопротивлений фиксированы на капе (`75 / 75 / 75`, `Chaos ≥ 0%`).
- **Умная подсказка A2 (1 строка под/внутри панели при дефиците):**
  - Если введены статы и хотя бы один показатель в статусе `low` или `close`, показываем самую критичную рекомендацию в 1 строку (например: `Огонь 15% < 75% · добери на кольце/сапогах`) + кнопка **`Regex`** (в 1 клик копирует готовый PoE 2 regex с английскими модами вроде `"fire resistance"` и показывает `✓ Скопировано`).
  - Если все статы в норме (`good`) — ничего лишнего не шумит.
- **Справа (`hb-side`):**
  - Переключатель режима **`Кампания | Эндгейм`** (1 клик, сохраняется в `band-mode`, синхронизируется событием `band-mode-changed`; поддерживает `?mode=endgame` для браузерного превью).
  - Кнопка **`Ввести статы` / `Статы`** (кнопка `Считать с C` и чекбокс OCR удалены по `ADR-006`).

### Нижняя строка в режиме «Эндгейм» (`EndgameRow`, заменяет `LevelingRow` — B4)
Когда выбран режим `Эндгейм`, кампанейские карточки (вендор-оружие, стартер по актам, награды акта, награды текущей зоны) **полностью скрываются**, и вместо них в той же 4-колоночной сетке `.hb-cards` показываются:
1. **`Этап Атласа · T1–T5 / T6–T14 / T15–T16 / Juicing`** (выделенная карточка `hb-card-now`):
   - Переключатель этапа `1` `2` `3` `4` (автоматически подсвечивает текущий незавершённый этап, можно выбрать вручную).
   - Заголовок этапа + цель + ≤ 3 однострочных действия «что делать прямо сейчас».
2. **`Чек-лист Атласа · X/Y`**:
   - Интерактивные чекбоксы текущего этапа (сохраняются в `endgame-checklist`, синхронизируются через `endgame-state-changed`).
   - Отметка всех пунктов этапа автоматически переводит рекомендованный этап на следующий.
3. **`Фарм сейчас`**:
   - 2–3 стратегии из очищенного `src/farmStrategies.json`, привязанные к текущему этапу (EN название стратегии, вложения, ссылки `Атлас ↗` / `Видео ↗`, без польских записей).
4. **`Сессия карт` (QOL-1 из `Client.txt`)**:
   - Счётчик пройденных карт за сессию, темп `карт/час`, среднее время карты, доля времени в Hideout, кнопка `Сброс`.
   - Работает на чистых переходах зон из `Client.txt` (`Hideout ↔ Map`), без чтения памяти.

---

## 2. Техплан (Rust + Shared + React)

### Rust (`src-tauri/src/`)
1. **`bands.rs` (P0 Alt+Tab + F2 perf):**
   - Добавить `FOLLOW_GAME: AtomicBool` и `HELP_BARS: AtomicBool` + `pub fn init(db: &rusqlite::Connection)` (вызвать в `main.rs::setup`) — полностью убрать SQLite-запросы из 150-мс цикла `step()`.
   - Добавить `is_window_visible(window: &WebviewWindow) -> bool` через Win32 `IsWindowVisible(hwnd) != 0` и использовать его в `step()` вместо `window.is_visible()` (чинит повторный Alt+Tab, потому что `show_quiet` обходит внутренний флаг Tauri).
   - В `start()`: когда `front(app) == Front::Unknown` (игра не запущена), спать `1200 мс` вместо `150 мс`.
2. **`overlay.rs` & `regex_shortcuts.rs` (P0 вставка regex):**
   - Ввести `static PASTING: AtomicBool` в `overlay.rs` (или `set_pasting(bool)`), чтобы `open_overlay("hide")`, прилетающее от `window.blur` в момент клика по строке regex, **игнорировалось** и не обнуляло `RETURN_FOCUS`.
   - В `hide_overlay_for_paste(window)` (и `hide_overlay`): всегда возвращать сохранённый `RETURN_FOCUS`, а если он `0` — подстраховаться поиском окна `POEWindowClass` через `FindWindowW`, и всегда вызывать `restore_focus(target)` перед вставкой.
   - В `paste_overlay_regex`: убрать ложный отказ `!window.is_focused()` (проверять `window.label() == "overlay"`), выставлять guard `PASTING`, возвращать фокус игре и слать `Ctrl+F → Sleep(100) → Ctrl+A → Delete → Ctrl+V → Enter` со сканкодами.
3. **`widescreen.rs` (ADR-006 + A3):**
   - Убрать `SHEET` / `VK_C` перехват OCR окна персонажа.
   - В `regex_shortcuts.rs::shortcut_code`: запретить также `Control+F2` (`code == 113`), чтобы скоуп-шорткат не конфликтовал с `Ctrl+F2` widescreen.
4. **`hotkeys.rs` (QA-BUG-4):**
   - Вернуть `("price", "Control+Shift+E")` в `DEFAULTS`.

### Shared (`shared/` + `server/*.test.ts`)
1. **`shared/endgameProgression.json` + `shared/endgameProgression.ts`**:
   - 4 этапа `0.5.5` со всеми обязательными полями (`id`, `stage`, `tierRange`, `name`, `titleRu`, `goalRu`, `actionsRu`, `atlasFocus`, `recommendedStrategies`, `checklist`, `source`, `patch: "0.5.5"`, `verifiedAt: "2026-12-06"`).
   - Чистые функции: `isHideoutZone(zone)`, `isEndgameZone(zone)`, `resolveBandMode(manual, zone, level)`, `activeEndgameStage(completedIds, selectedStage?)`, `recordMapZone(session, zone, nowMs)`, `computeMapSessionStats(session, nowMs)`.
2. **`shared/characterHelp.ts`**:
   - Добавить `characterAdvice(stats, act, level, mode)` → до 3 кратких советов с готовым PoE 2 regex (на английских игровых терминах модов).
3. **Юнит-тесты**: `server/endgameProgression.test.ts` + расширить `server/characterHelp.test.ts`.

### Frontend (`src/`)
1. **`src/main.tsx` + `src/market.tsx` (F2 + A4 + QA-BUG-1,4,6):**
   - Перевести тяжёлые вкладки (`MarketPage`, `Instilling`, `Ritual`, `LootFilter`, `Items`, `PobStats`, `ReferencesPage`, `Library`, `FarmStrategies`, `CampaignTracker`, `HelperBand`) на `React.lazy` + `<Suspense>` (снизить стартовый чанк для HUD/оверлея/полос).
   - Останавливать 100-мс интервал таймера забега при `document.hidden` (`visibilitychange`).
   - В `src/market.tsx`: увеличить интервал проверки с `5000` до `30000` мс (данные GGG обновляются раз в час).
   - Блокировать `blur-hide` во время `paste_overlay_regex` через `pastingRef`, показывать автоскрывающуюся плашку-тост `regex-hotkey-error` в HUD/оверлее.
   - Вернуть `{id: 'Проверка', icon: 'divine'}` в `WHEEL_TOOLS`, вернуть `price` в `src/native.ts` и `src/hotkeys.tsx`.
   - Русифицировать кнопки `?hud` (`Мини-гид`, `Связки`, `Инфо-полосы`), ограничить ширину `.hud` в браузерном превью (`max-width: 360px` когда не `.skills-window`).
   - Исправить EN-названия `Book of Specialisation` / `The Bloated Miller` в `shared/campaignGuide.ts` и `src/actOneRoute.ts`.
2. **`src/farmStrategies.json` + `src/farmStrategies.tsx` (QA-BUG-2 / Q5=А):**
   - Удалить битую польскую запись, добавить `patch: "0.5.5"`, `verifiedAt: "2026-12-06"`, `source` ко всем стратегиям.
3. **`src/helperBands.tsx` + `src/helperBands.css` (B2/B4/A2/ADR-006):**
   - Убрать OCR-кнопку и настройку; добавить тумблер `Кампания | Эндгейм`, подсказку A2 с кнопкой копирования regex и `EndgameRow` с 4 карточками.

---

## 3. Критерии приёмки (DoD Цикла 2)
- `npx --yes tsx --test server/*.test.ts` → 100% зелёный (все 105 старых + новые тесты `endgameProgression` и `characterHelp`).
- `compile_applet` (`tsc --noEmit && vite build`) и `lint_applet` → 0 ошибок.
- Главный JS-чанк `dist/assets/index-*.js` существенно меньше `2.3 MB` благодаря `React.lazy`.
- В Playwright Chromium на `1920×1080` и `2560×1440`:
  - `/?band=bottom&role=all&zone=Clearfell`: нет кнопки «Считать с C», ввод низких статов показывает совет A2 с кнопкой `Regex`, переключение в `Эндгейм` скрывает кампанейские карточки и показывает все 4 эндгейм-карточки, чек-лист переключается и сохраняется.
  - `/?hud`: компактная ширина, русские кнопки.
  - Главный экран: `Фарм` без польской записи, колесо содержит `Проверить предмет`, 0 JS-ошибок.
