# ARCHITECTURE-AUDIT — Exile Desk (Agent-1, фаза 1)

Статус: только чтение. Исходный код не менялся. Дата среза: 2026-12-07, ветка `main`, HEAD `cb7b44b`.

## 1. Стек и сборка

| Слой | Что | Где |
|---|---|---|
| Окна/UI | React 19 + TypeScript 5.9, Vite 7 | `src/`, `index.html`, `package.json` |
| Десктоп-оболочка | Tauri 2 (Rust), плагин global-shortcut | `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` |
| Рыночный сервер | Node + Fastify 5 (порт `127.0.0.1:4178`), SQLite | `server/main.ts`, `server/store.ts` |
| Общая логика | Чистые TS-модули, без DOM, для UI и сервера | `shared/` |
| Скрипты данных | обновление лиги, статистики цен, рекордов, таблеток | `scripts/*.mjs` |
| Легаси | старый C#-клиент, не входит в сборку Tauri | `ExileDesk/*.cs`, `build.ps1` |

Команды из `package.json`:
- `dev` — `vite --port 3000 --strictPort` (браузерный предпросмотр);
- `build` — `tsc --noEmit && vite build`; `lint` — `tsc --noEmit`;
- `test` — `node --test server/*.test.ts` (юнит-тесты, в основном на `shared/`);
- `market` — `node --experimental-strip-types server/main.ts`; `desktop` — `tauri`.

Зависимости рантайма: `react`, `react-dom`, `@tauri-apps/api`, `fastify`. `tsconfig.json` включает `src`, `server`, `shared`.

Сборка установщика: `Build-Installer-Full.ps1` / `Build-Installer.ps1` (NSIS, Node 24 портативно, проверка SHA-256 архива Node). `src-tauri/tauri.installer.conf.json` — отдельный конфиг установщика.

## 2. Окна Tauri и права

Из `src-tauri/capabilities/default.json`: окна `main`, `hud`, `skills`, `guide`, `overlay`, `band-top`, `band-bottom`, `decoder`, `rewards`. Права минимальные: `core:default` и `core:window:allow-start-dragging`. Все системные действия (SendInput, хуки, OCR, захват экрана) сделаны в Rust, а не через разрешения плагинов.

Тонкая точка: полосы (`band-top`/`band-bottom`) и окно декодера не должны забирать фокус у игры. Это обеспечивают `WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW` (`bands.rs`, функция `never_activate`, около строки 122), по `AUDIT-REPORT.md` (B6).

## 3. Rust-модули (`src-tauri/src/`)

| Файл | Роль |
|---|---|
| `main.rs` | точка входа, SQLite-хранилище (`kv`, `history`), чтение `Client.txt`, движок забега (таймеры, сплиты), команды Tauri (список в `generate_handler!`, около строки 483), crash/startup-лог |
| `hotkeys.rs` | дефолтные горячие клавиши и регистрация (см. раздел 5) |
| `overlay.rs` | окно оверлея (меню/квик-меню), `open_overlay`, `fit_overlay` |
| `bands.rs` | полосы F2 / Ctrl+F2: роли полос, видимость, «следовать за игрой», поток опроса переднего окна (`start`, около строки 294) |
| `decoder.rs` | Act-Decoder: клавиша (по умолчанию F3, код `0x72`), хук, режимы показ/удержание/закрепление, захват миникарты |
| `regex_shortcuts.rs` | вставка regex в поле поиска игры (`paste_overlay_regex`, строки ~232–440), SendInput |
| `item_clipboard.rs` | Ctrl+D: копирование предмета из игры (Ctrl+C через SendInput) |
| `reward_ocr.rs`, `market_ocr.rs`, `screen_capture.rs` | Windows OCR и захват экрана по запросу пользователя |
| `widescreen.rs` | переключатель широкого режима F2; глобальные `WH_KEYBOARD_LL` (около строки 59) и `WH_MOUSE_LL` (строка 369) |
| `zones.rs` | нормализация названий зон и алиасов, `resolve_advance` (автопереход по зонам) |
| `market_process.rs` | запуск/учёт локального рыночного сервиса |
| `legacy.rs` | импорт данных из старой папки `%LOCALAPPDATA%\ExileDesk` |

## 4. Хранилище и данные

**Основное хранилище** — SQLite `desk.sqlite` в `app_data_dir` (или в каталоге `EXILE_DESK_PROFILE`, если задан; `main.rs`, около строки 420). Таблица `kv(k, v)` с `INSERT OR REPLACE`, команды `data_get` / `data_set` (`main.rs` 106–107). Таблица `history` — журнал забегов. Значения — JSON-строки.

Ключи `kv`, которые нельзя переименовывать без миграции:
- горячие клавиши: `shortcut-<command>` (`hotkeys.rs`, `init` и `set_hotkey`);
- декодер: `decoder-enabled`, `decoder-key`, `decoder-minimap-rect` (`decoder.rs`); в UI: `decoder-ui`, `decoder-automatch`, `decoder-library` (`src/actDecoderKeys.ts`);
- полосы: `panels-follow-game`, `help-bars` (`bands.rs`);
- гайды: `guide-active-build`, `guide-builds`, `guide-settings`, `guide-zone-pin` (`src/guideStore.ts`, `GUIDE_KEYS`);
- сигналы UI: `league`, `character-level` (при записи шлётся событие `<key>-changed`, `src/native.ts`, `write`);
- маршрут кампании: черновик `savedRouteRaw` в `src/main.tsx` (около строки 260).

**localStorage (браузерный режим и UI)**: `exile-desk:last-page` (последняя вкладка; старые русские id переводятся через `LEGACY_PAGES`, `src/main.tsx` 84–165).

**Файлы на диске**:
- `startup-error.log` и crash-лог в `%APPDATA%\work.exiledesk.personal` (или в профиле; `main.rs` 485–494);
- лут-фильтр `Exile Desk (managed).filter` в папке документов PoE 2 (раздел «Лут-фильтр» в README);
- `public/act-decoder/` — 331 картинка лейаутов (в составе приложения, офлайн);
- `src/*.json` и `shared/*.json` — встроенные справочники (маршрут, сущности, цены-статистика, пулы крафта).

## 5. Горячие клавиши

Определены дважды, и обе таблицы должны совпадать: `src-tauri/src/hotkeys.rs` `DEFAULTS` (строка 7, 12 записей) и `src/hotkeys.tsx` `actions` (меню подсказок).

| Команда | Клавиша по умолчанию | Действие |
|---|---|---|
| `dashboard` | `Control+Shift+Space` | квик-меню оверлея (открыть/скрыть) |
| `price` | `Control+D` | копирует предмет под курсором и открывает прайс-чек |
| `split` | `Control+Shift+F9` | отметить сплит |
| `toggle` | `Control+Shift+F10` | показать/скрыть HUD |
| `edit` | `Control+Shift+F8` | двигать/зафиксировать HUD |
| `help-bars` | `Control+Shift+F7` | инфо-полосы в широком режиме |
| `rewards` | `Control+Shift+E` | цены наград (Expedition, вендоры, Ritual) |
| `regex-menu` | `Control+Shift+R` | меню regex |
| `regex-quick` | `Control+Shift+Y` | вставить выбранный regex (по отпусканию) |
| `regex-category-1..3` | пусто | меню категорий (по умолчанию не назначены) |
| (виджет) `widescreen` | `F2` | широкий режим, отдельная регистрация в `widescreen.rs` |
| декодер | `F3` (`decoder-key`) | показ/скрытие; варианты F3–F12, боковые кнопки мыши, `` ` `` |

Правила: `set_hotkey` (`hotkeys.rs` строка 88) требует модификатор (Ctrl/Alt/Shift/Win), проверяет конфликты с другими глобальными клавишами и с `regex_shortcuts::conflicts_with_scoped`, при ошибке откатывает регистрацию.

Исторический факт (B1 в `AUDIT-REPORT.md`): дашборд раньше был на `Shift+Space`. Пользовательские назначения не перезаписываются.

## 6. IPC и состояние между окнами

- **Команды** (frontend → Rust): `call(cmd, args)` в `src/native.ts` (строка 424) → `invoke`. В браузере тот же вызов уходит в `webInvoke` (заглушки/сервер). Полный список — `generate_handler!` в `main.rs`.
- **События** (Rust → окна): `emit`, в UI через `subscribe` (`native.ts` 431). Используемые: `decoder-action` (`show`, `next-set`, `reset`, `pick:N`), `decoder-mode`, `<key>-changed`, `guide-changed`.
- **Браузерный режим**: `bus` (EventTarget) в `native.ts`, `attachBrowserClientLogFile`, демо-параметры (`?rewards&demo=1`, `previewModeParam` в `helperBands.tsx`).
- **Состояние движка**: `Shared = Mutex<Engine>` в `main.rs`, `Bindings = Mutex<BTreeMap>` в `hotkeys.rs`. Поток `Client.txt` и поток полос (`bands::start`) работают в фоне.
- **Декодер**: выбор пользователя хранится в памяти окна (`src/actDecoder.tsx`, строка 24, `const choices = new Map`). Не сохраняется между перезапусками окна.

## 7. Сервер рынка (`server/`) и `shared/`

`server/main.ts` (Fastify, `127.0.0.1:4178`) — маршруты:
- `GET /v1/leagues`, `GET /v1/leagues/active`, `GET /v1/status` (строки 157–162);
- `GET /v1/market/bar`, `GET /v1/market`, `GET /v1/market/liquidity`, `GET /v1/investments`, `GET /v1/investments/timeline`, `GET /v1/overview` (164–308);
- `POST /v1/price-check` (204): проверяет лигу и размер тела (до 8 KB), кэш 180 с, проксирует в trade2 search.

Внешние источники (упоминания в коде):
- `api.poe2scout.com` (лиги, валюта; строки 127, 177);
- `pathofexile.com/api/trade2/*` и `pathofexile.com/trade2/search/poe2/` (строки 139, 219, 232, 236; также `shared/tradeQuery.ts` 68);
- `poe.ninja/poe2/api/economy/` (строка 312);
- `web.poecdn.com/api/currency-exchange/poe2/` (строка 42, история Currency Exchange).

Сервер имеет ограничение по частоте: `429` и `Retry-After` (строки 35–37), кэш в SQLite `cache`.

`shared/` — чистая логика (парсеры, матчеры, расчёты), которую используют и UI, и сервер, и тесты. Здесь же данные гайдов: `shared/guide/` (схема, резолв, импорт Exile-UI/CobraWeed, `decoderState.ts`, `tokens.ts`), `shared/guideData/` (маршрут, сущности, декодер, билды).

## 8. Журнал `Client.txt` и кампания

- Rust: `main.rs` — `log_tail` (строка 166), `parse_zone` (198), `tracked_zone` (205). Распознаёт `Generating level N area "ID"` и `You have entered …` / `Вы вошли в область …`. Локализованное событие прибытия не сдвигает таймер повторно (тест около строки 212).
- Rust: `zones.rs` — алиасы, `matches`, `is_town`, `resolve_advance` (автопереход по шагам маршрута).
- Shared: `shared/clientLogTail.ts` (чтение чанков, UTF-8, границы 256 KB), `shared/campaignTracker.ts` (`parseClientLogLine` 74, `resolveZoneAdvance` 111, `shouldAutoStart` 148).
- Важно: из памяти игры ничего не читается. Используется только текстовый лог.

## 9. Act-Decoder

> **Удалено (декабрь 2026).** Act-Decoder убран из приложения по решению владельца: `decoder.rs`, `actDecoder*`, `decoderMatch.ts`, `decoderState.ts`, `actDecoder.json`, `public/act-decoder/` и тесты декодера. Текст ниже описывает состояние до удаления (см. git-историю).

**Хранение лейаутов.** Данные — `shared/guideData/actDecoder.json` (2607 строк, зоны с `variants` и `layouts`), картинки в `public/act-decoder/`. Дерево строится в `shared/guide/decoderState.ts` (`allNodes` 26, `childrenOf` 39, `viewOf` 61). Уровни: идентификатор (`1`, `2`, …) → дочерние `n_1`, `n_2` → финальный лейаут без детей. Вариант `variantKind` = `decoder` (точный) или `examples` (только примеры).

**Выбор вариации.** `pick` (74), `nextSet` (86, клавиша «3»), `discard` (81, правый клик), `back` (99). Показываются две картинки (`shown`, как в Exile-UI «1/2»).

**Поворот и отражение.**
- Хранится в `ZoneChoice.orient`, ключ — **id картинки** (`shared/guide/decoderState.ts` 17–21), значения `{rot, flipH, flipV}`.
- `rotate` (104), `flip` (110), `setOrientation` (115). Порядок CSS: сначала флип, потом поворот (`orientationCss`, 120).
- Автоматическое сопоставление ставит поворот только если пользователь его ещё не менял (`src/actDecoder.tsx`, в `runMatch`: `if (ranked[0] && !next.orient[ranked[0].id])`).

**Сохраняется ли ручной поворот при переключении вариаций? Ответ по коду:**
- Переключение между картинками одной зоны **не сбрасывает** поворот, потому что `orient` не трогается в `pick`, `nextSet` и `discard`. Но поворот привязан к конкретной картинке: повёрнутая картинка `1_2` не переносится на `1_3`. Если требование — «один поворот на всю карту», текущая модель его не даёт.
- **Сбрасывается** при клавише Q (`reset`, `src/actDecoder.tsx` строка 153: `choices.delete(key)`).
- **Теряется** при перезапуске окна декодера или приложения: `choices` — `Map` в памяти (строка 24). В SQLite ничего не пишется.
- Обученная библиотека (`decoder-library`, `LIBRARY_PER_ZONE = 20`, `shared/decoderMatch.ts` 194–205) хранит рёбра миникарты и id, но **не** ориентацию.

**Сопоставление с миникартой.** `shared/decoderMatch.ts`: края (`edgeMapFromRgba`), дистанционное преобразование, 8 ориентаций (4 поворота × зеркало, `ORIENTATIONS` 119), порог `decide(…, 0.6, 0.08)`. Захват — только при показе окна (`runMatch`, «once per show, never in the background»), не в фоне. Миникарта: `decoder.rs` `minimap_rect` (309), калибровка `decoder-minimap-rect`.

**Что не сделано (из ROADMAP/задач Agent-4):** полноэкранная карта по Tab, временная стабилизация кадров, инкрементальная сшивка карты, ROI-конфиг для Tab-режима. Сейчас есть только миникарта.

## 10. Прайс-чек и руны

Два независимых пути.

**A. Предметы (Ctrl+D), `shared/priceCheck.ts` и `server/main.ts`:**
1. Хоткей `price` → `item_clipboard::copy_item_from_game` (`item_clipboard.rs`, 43–136): проверка модификаторов (`GetAsyncKeyState`), SendInput Ctrl+C, чтение буфера, повтор при гонке.
2. `analyzeItemForPriceCheck` (`priceCheck.ts` 455): разбор текста через `parseItemPreview` (`shared/itemPreview.ts` 19), база и имя, флаги (осквернён, не опознан), редкость. Строка 534 относит руны, осколки, эссенции и т.п. к категории валюты.
3. `buildPriceCheckPayload` (639): `searchBy` = `base` (по умолчанию), `category` или `name`. Для рун `type` берётся из `item.base || item.name` (строка 663). **Не проверено**, что заголовок рунного предмета в клиенте PoE 2 даёт полное имя тира (`Lesser Ward Rune`), а не обрезанное.
4. `POST /v1/price-check` (`server/main.ts` 204) → trade2 search (219) → fetch (236), кэш 180 с.
5. Тестов на имена рун в `server/priceCheck.test.ts` нет (есть только лига и фильтр `rune_sockets`, строки 20 и 148).

**B. Награды на экране (OCR, Ctrl+Shift+E), `shared/rewardPrices.ts` и `src-tauri/src/reward_ocr.rs`:**
- `normalizeName` (30): `0→o`, `1|l→i`, `5→s`, `rn→m`. Оба края сравнения нормализуются одинаково.
- `matchName` (88): точное совпадение ключа, затем Левенштейн ≤ 18% длины, но только для ключей ≥ 6 символов, порог 0.8.
- `namesInLine` (112): сначала вся строка, затем **подстроки** из индекса, отсортированные по длине (119). Ключи короче 8 символов пропускаются.

**Подтверждённый баг «Ward Rune вместо Lesser Ward Rune»** (проверено запуском `namesInLine` на текущем коде, временный скрипт удалён):
- если в индексе есть `Lesser Ward Rune` → строка даёт `Lesser Ward Rune`, score 1;
- если в индексе нет тира `Lesser Ward Rune` → строка `Lesser Ward Rune` даёт `Ward Rune`, score 0.95 (подстрока внутри более длинного неизвестного текста).

Корень: подстрочный поиск принимает более короткое имя, которое стоит внутри неизвестного более длинного слова, и не проверяет, что слева от совпадения нет лишнего префикса. Плюс индекс зависит от полноты данных. Тест `server/rewardPrices.test.ts` (строки 31–34) этот случай не покрывает.

## 11. Вкладки, кампания и полосы

- **Список вкладок**: `TABS` в `src/main.tsx` (строка 61), группы «В игре» и др. (строка 79). Вкладки с тяжёлым кодом грузятся лениво через `src/featureTabs.tsx` (`InfoBarsPage` 30, `ActDecoderPage` 69, `RewardPricesPage` 119). Колесо в игре: `WHEEL_TOOLS` (строка 92), скрывает настройки-вкладки.
- **Кампания**: `src/campaignTracker.tsx` (`CampaignTracker`, 172) и `src/campaignLevel.tsx`, `src/campaignLocations.tsx`, `src/campaignRewards*`. Логика — `shared/campaignTracker.ts`, `shared/campaignGuide.ts`, `shared/campaignObjectives.json`, `shared/campaignZones.json`, `shared/campaignPace.ts`.
- **Полосы HUD**: `src/helperBands.tsx` — `useBandData` (59), `guideLines` (180), `useCampaignView` (191), `RunClock` (229, 1 раз в секунду, пауза при `document.hidden`), `ZoneSwitcher` (256), `CharacterRow` (281), `RouteStrip` (315). Окна `band-top`/`band-bottom` — Rust (`bands.rs`, `role`, `strips`).
- **Два слоя подсказок** (Generic + Build): `shared/guide/` и `src/guideStore.ts`. Сущности `[[item:…]]`, `[[boss:…]]` и т.д. разбираются в `shared/guide/tokens.ts`.
- **Иконки**: `src/gameIcons.tsx`, `src/currencyArt.tsx`, `src/gemArt.json`, `src/gameItemAtlas.json`. Для Агента-7 это точка входа в каталог иконок.

## 12. Точки расширения (для модульного добавления)

1. **Новая вкладка**: запись в `TABS` (`src/main.tsx`) + компонент в `src/featureTabs.tsx` или отдельный файл с `lazy()`. Не забыть `LEGACY_PAGES`, если меняется id.
2. **Новая горячая клавиша**: добавить в `DEFAULTS` (`hotkeys.rs`), в `actions` (`src/hotkeys.tsx`) и обработку в `register` (`hotkeys.rs`, около строки 14). Проверить `conflicts_with_scoped`.
3. **Новая команда Tauri**: функция с `#[tauri::command]` + регистрация в `generate_handler!` (`main.rs` 483). Вызов из UI через `call` (`native.ts`).
4. **Новая чистая логика**: модуль в `shared/` + тест `server/<name>.test.ts`. Это самый безопасный путь: без DOM, без Rust, тесты уже запускаются `npm test`.
5. **Новый маршрут сервера**: `server/main.ts`, `api.get/post`, с кэшем и лимитом тела.
6. **Новые данные гайда**: `shared/guide/schema.ts` (схема), `importers.ts` (импорт), `shared/guideData/` (файлы). Для лейаутов — `actDecoder.json` + `public/act-decoder/` + `manifest` (пока нет, см. Agent-3).
7. **Новые данные для рун/наград**: `shared/rewardPrices.ts` (индекс) — сюда нужен полный список тиров до смены логики матчинга.
8. **Настройки**: через `kv` (`data_get`/`data_set`) с новым ключом; старые ключи не трогать.

Риск для этих точек: `hotkeys.rs` и `hotkeys.tsx` описывают одни и те же команды. Расхождение даст клавишу без подписи или подпись без клавиши. Нужна проверка в тесте.

## 13. Замечания по политике GGG (для Agent-2 и Agent-8)

Код не читает память игры, не внедряется в процесс и не перехватывает DirectX/Vulkan. Ниже то, что нужно проверить по правилам:
- `SendInput` (Ctrl+C для Ctrl+D; Ctrl+F/Ctrl+V для вставки regex) — отправляется **по нажатию пользователя** (хоткей). Но вставка regex выполняется в цепочке нескольких нажатий. По правилу «1 нажатие = максимум 1 действие» это нужно сверить.
- Захват экрана (`decoder_capture_minimap`, `reward_ocr::rewards_scan`, `market_ocr`) — вызывается по показу окна или хоткею. Фонового захвата в коде не найдено, но `runMatch` срабатывает на каждый показ декодера — это явно инициированное действие.
- `bands::start` (`bands.rs` 294–303) опрашивает **переднее окно** каждые 150 мс (или 1.2 с) — это не чтение экрана, но постоянный фоновый опрос; задокументировать.
- Низкоуровневые хуки клавиатуры и мыши (`widescreen.rs` 59, 369; поток хука декодера) — не память и не инъекция, но требуют оценки по правилам.
- Пункт 2 «сверка с актуальной политикой GGG» в задании не выполнен этим агентом (это задача Agent-2).

## 14. Что проверено и что нет

Проверено в этом срезе:
- `npm test` через системный Node (`C:\Program Files\nodejs`, v26.14): **175 тестов, 0 падений** (`AUDIT-REPORT.md` говорит 163 — число выросло).
- Изолированный запуск `namesInLine`/`matchName` для бага рун (подтверждён, временный файл удалён, `git status` чистый).
- Чтение исходников по ссылкам выше.

Не проверено:
- `npm run lint` и `npm run build`: в репозитории нет `node_modules`, `npm` в PATH bash не найден. Не ставил зависимости по правилам фазы 1.
- `cargo check` / `cargo test` в `src-tauri/`: не запускал (записывает в `src-tauri/target`, это сборка вне `docs/`). По `AUDIT-REPORT.md` было 17/17 — актуальность не подтверждена.
- Запуск приложения, оверлеев, горячих клавиш, поведение в PoE 2 — не проверялось.
- Точный заголовок предмета-руны в клиенте PoE 2 (нужен образец текста).
- Актуальность патча и источников — задача Agent-2 (сейчас патч 0.5.5, 1.0.0 — 2026-12-11 по `AUDIT-REPORT.md`).

## 15. Решения, которые нужны от пользователя

1. Поворот декодера: «один поворот на всю карту» или «на каждую картинку»? Сейчас — на картинку, и он теряется при Q и перезапуске.
2. Баг рун: исправлять в матчинге (запретить подстрочный поиск короче полного тира) или дополнять индекс полным списком тиров из `poe2db.tw`? Рекомендую оба, но начать с запрета подстрочного совпадения.
3. Регистрация `Ctrl+Shift+Space` — подтвердить, что дефолт остаётся таким (B1 уже сделан).
