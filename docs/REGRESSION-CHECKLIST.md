# REGRESSION-CHECKLIST — Exile Desk (Agent-1, фаза 1)

> **Декодер удалён (декабрь 2026).** Пункты, связанные с Act-Decoder (C3, C4, F3/F11/F12 в блоке игровых хоткеев, G4 для вкладки Act-Decoder, `decoderMatch.test.ts`, ключи `decoder-*`, окно `decoder`), больше не применимы и не проверяются.

Цель: зафиксировать базу перед любыми изменениями. Каждый пункт помечен:
- **[авто]** — уже есть в репозитории;
- **[нет]** — тестов нет, нужно добавить или проверить вручную;
- **[игра]** — проверяется только в живой PoE 2 на Windows.

Базовый прогон (HEAD `cb7b44b`, 2026-12-07): `node --test server/*.test.ts` → **175 pass / 0 fail**.

## A. Автоматические проверки

| # | Что | Статус | Как запустить |
|---|---|---|---|
| A1 | Юнит-тесты `server/*.test.ts` (≈30 файлов, чистая логика `shared/`) | [авто], зелёные | `npm test` (или `node --test server/*.test.ts` с Node 24+) |
| A2 | Типы `tsc --noEmit` (`src`, `server`, `shared`) | [авто], **не запускал** — нет `node_modules` | `npm ci` затем `npm run lint` |
| A3 | Сборка Vite | [авто], **не запускал** | `npm run build` |
| A4 | Rust-юнит-тесты `src-tauri` (≈25 `#[test]`: `zones`, `decoder`, `bands`, `main`, `reward_ocr`, `widescreen`, `screen_capture`, `item_clipboard`, `regex_shortcuts`, `market_process`) | [авто], **не запускал** в этом срезе | `cargo test` в `src-tauri/` (нужен MSVC или gnu-toolchain) |
| A5 | Сборка NSIS | [авто] | `Build-Installer.ps1` |

## B. Юнит-тесты, которые уже защищают поведение

Полезные точки (не полный список):
- кампания: `campaignTracker`, `campaignGuide`, `campaignPace`, `campaignStarters` — маршрут, переходы, автостарт (тестов на `shared/campaignZoneMatch.ts` нет);
- Client.txt: `clientLogTail.test.ts` (границы чанков, UTF-8, B3), Rust `log_follower_keeps_generated_id_on_localized_arrival` (`main.rs`);
- декодер: `decoderMatch.test.ts` (сопоставление краёв, ориентации, библиотека);
- полосы/гайд: `guide.test.ts`, `miniGuide.test.ts`, `gemProgress.test.ts`;
- рынок: `market.test.ts`, `marketScanner.test.ts`, `tradeQuery.test.ts`, `tradeJournal.test.ts`;
- прайс-чек: `priceCheck.test.ts` (лига, сокеты, payload), `itemPreview.test.ts`;
- награды: `rewardPrices.test.ts` (matchName, Greater Rune of Leadership, OCR-ошибки);
- крафт, Ritual, Instilling, Waystone, Tablet, регулярки: соответствующие `*.test.ts`.

## C. Пробелы в тестах (добавить до изменений)

| # | Что не покрыто | Почему важно | Статус |
|---|---|---|---|
| C1 | **Руны по тирам**: `Lesser / Normal / Greater / Perfect` для `Ward Rune`, `Rune of Fire` и др. Сейчас `namesInLine` без `Lesser Ward Rune` в индексе отдаёт `Ward Rune` 0.95 | баг из ROADMAP/задачи Agent-5 | [нет] — добавить фикстуры в `server/rewardPrices.test.ts` |
| C2 | Прайс-чек рунного предмета: полное имя тира из заголовка (`analyzeItemForPriceCheck` → `buildPriceCheckPayload`) | `type` берётся из `item.base || item.name` | [нет] — нужен образец текста из клиента |
| C3 | **Ориентация декодера**: сохранение поворота при `pick`, `nextSet`, `discard`; сброс при Q; что поворот не переносится на другую картинку | требование Agent-4 и текущее поведение | [нет] — логика в `shared/guide/decoderState.ts` чистая, тесты легко добавить |
| C4 | `shared/guide/decoderState.ts` целиком (`viewOf`, `childrenOf`, `nextSet` на последней паре) | основа выбора вариаций | [нет] |
| C5 | Соответствие `DEFAULTS` (`hotkeys.rs`) и `actions` (`hotkeys.tsx`) — один и тот же набор ключей | расхождение ломает подписи и регистрацию | [нет] — можно проверить текстом/регуляркой в тесте |
| C6 | `set_hotkey`: пустой модификатор, конфликт, откат регистрации | защита от залипших клавиш | [нет] (Rust, в `hotkeys.rs` тестов нет — 0) |
| C7 | Легаси-ключи `LEGACY_PAGES` и `exile-desk:last-page` | старые пользователи теряют вкладку | [нет] |
| C8 | `zones.rs` и `campaignTracker.parseClientLogLine` на русском и английском клиенте | две локали, два парсера | частично [авто] (Rust `zones.rs`, 6 тестов) |
| C9 | Восстановление `kv`-настроек при импорте legacy (`legacy.rs`) | тихая потеря настроек | [нет] |

## D. Замороженные контракты (менять только с миграцией)

Не переименовывать и не менять формат без миграции и теста:

**Ключи SQLite `kv`** (подтверждены grep по Rust и TS): `shortcut-<command>`, `decoder-enabled`, `decoder-key`, `decoder-minimap-rect`, `decoder-ui`, `decoder-automatch`, `decoder-library`, `panels-follow-game`, `help-bars`, `guide-active-build`, `guide-builds`, `guide-settings`, `guide-zone-pin`, `league`, `character-level`, `character-name`, `area-level`, `run` (забег), `log` (путь к `Client.txt`), `route`, `connection`, `market-server`, `legacy-imported`. Библиотека крафта и regex сохраняется через `compare_set_craft_library` / `compare_set_regex_library` (`main.rs` 108–116, `regex_shortcuts.rs`); точные ключи — перед изменением проверить по этим функциям.

**Таблицы SQLite:** `kv(k,v)`, `history(id,data)`, `cache(url,etag,data,received)` сервера, `hours` (рынок).

**localStorage:** `exile-desk:last-page`, id вкладок (`TABS`), `LEGACY_PAGES`.

**Имена окон Tauri:** `main`, `hud`, `skills`, `guide`, `overlay`, `band-top`, `band-bottom`, `decoder`, `rewards` (`capabilities/default.json`, `decoder.rs` `LABEL`).

**События:** `decoder-action` (`show`, `next-set`, `reset`, `pick:N`), `decoder-mode`, `<key>-changed` (`league`, `character-level`), `guide-changed`.

**Разбор `Client.txt`** (строки должны совпадать точно): `Generating level <N> area "<ID>"`, `You have entered …`, `Вы вошли в область …`, уровень из строк опыта (`parse_level_up`).

**Сервер:** порт `127.0.0.1:4178`, маршруты `/v1/price-check`, `/v1/market`, `/v1/market/bar`, `/v1/investments`, `/v1/overview`, `/v1/status`, `/v1/leagues`, `/v1/leagues/active`; лимит тела price-check 8192 байт; кэш 180 с; `Retry-After` при 429.

**Файлы на диске:** `desk.sqlite`, `startup-error.log`, crash-лог, `Exile Desk (managed).filter`, `public/act-decoder/`.

## E. Горячие клавиши по умолчанию (не менять без записи в changelog)

| Клавиша | Команда |
|---|---|
| `Ctrl+Shift+Space` | dashboard (квик-меню) |
| `Ctrl+D` | price (Ctrl+D копирует предмет) |
| `Ctrl+Shift+F9` | split |
| `Ctrl+Shift+F10` | toggle HUD |
| `Ctrl+Shift+F8` | edit HUD |
| `Ctrl+Shift+F7` | help-bars |
| `Ctrl+Shift+E` | rewards |
| `Ctrl+Shift+R` | regex-menu |
| `Ctrl+Shift+Y` | regex-quick |
| `F2` | широкий режим (widescreen) |
| `F3` | декодер (`decoder-key` = `0x72`) |

Пользовательские назначения (`shortcut-*` в `kv`) не перезаписываются при обновлении — проверить на чистом профиле и на профиле со старым назначением.

## F. Ручной smoke перед релизом (игра)

Требует PoE 2 на Windows 11, 1920×1080 и 2560×1440. Отметить результат.

| # | Сценарий | Ожидание | Статус |
|---|---|---|---|
| F1 | Запуск `Start-ExileDesk.cmd` на чистом профиле | окна открываются, startup-error.log не создан | [игра] |
| F2 | Запуск на профиле со старыми `shortcut-*` | назначения сохранены | [игра] |
| F3 | F2 — широкий режим, полосы не забирают фокус (WASD работает) | [игра] |
| F4 | Ctrl+Shift+F7 — инфо-полосы | [игра] |
| F5 | Клик по кнопке полосы не ломает ввод в игру | [игра] |
| F6 | Смена зоны в игре → полоса и «Сейчас» обновляются, автосплит по `Client.txt` | [игра] |
| F7 | Локализованный клиент (RU) — переход зоны считается один раз | [игра] |
| F8 | Ctrl+D на предмете — открывается прайс-чек, предмет скопирован | [игра] |
| F9 | Ctrl+Shift+E — цены наград (Expedition, вендор) | [игра] |
| F10 | Ctrl+Shift+R → выбор regex → Ctrl+Shift+Y вставляет в поле поиска игры | [игра] (известный баг ROADMAP §1) |
| F11 | F3 — декодер: показ миникарты, Alt (следующий), Q (сброс), `3` (следующая пара) | [игра] |
| F12 | Ручной поворот картинки декодера → переключение вариации → поворот | [игра] (см. ARCHITECTURE-AUDIT §9) |
| F13 | Лут-фильтр «Записать в PoE 2» создаёт `Exile Desk (managed).filter` | [игра] |
| F14 | Рынок: `npm run market` поднимает `127.0.0.1:4178`, `/v1/status` отвечает | [авто-ручной] |
| F15 | Выход через quit_desktop — сервер останавливается по выбору | [игра/ручной] |

## G. Браузерный режим (без Tauri)

| # | Проверка | Статус |
|---|---|---|
| G1 | `npm run dev`, порт 3000: главная, вкладка Campaign | [ручной] |
| G2 | `?rewards&demo=1` — пример панели Runes of Aldur (`src/rewardPrices.tsx`) | [ручной] |
| G3 | Полосы в браузере с `previewModeParam` (`src/helperBands.tsx`) | [ручной] |
| G4 | Вкладки Act-Decoder и Info bars открываются без ошибок | [ручной] |

## H. Что должен сделать QA-агент (Agent-8) после каждого блока

1. `npm test` — все зелёные, число тестов не падает.
2. `npm run lint` и `npm run build` — без ошибок.
3. `cargo test` в `src-tauri/` — если трогали Rust.
4. Сверить `DEFAULTS` (hotkeys.rs) и `actions` (hotkeys.tsx) — C5.
5. Пройти блок F для затронутой функции, остальное — по G.
6. Проверить, что ни один новый модуль не читает память процесса и не внедряется в игру (раздел 13 ARCHITECTURE-AUDIT).

## I. Непроверено в этом срезе

- A2–A4 (lint, build, cargo test) не запускались: нет `node_modules`, сборка Rust пишет в `target/`.
- Все пункты блока F и G — не выполнялись.
- Число Rust-тестов взято из `grep "#\[test\]"`, не из отчёта cargo.
