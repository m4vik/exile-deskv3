От: Ресерч: инструменты и конкуренты  Кому: CEO / Техлид / Кодер данных  Задача: C1, D1, A1  Дата: 2026-12-06
Итог (1–3 строки): Проведён разбор рыночных источников (`poe2scout`, `poe2scout-mcp`, `poe.ninja`, GGG Currency Exchange, `trade2`), архитектуры прайс-чеков (`Exiled Exchange 2` / `Awakened PoE Trade` — оба под MIT) и легальных способов получения данных персонажа (`account:characters` поддерживает `realm=poe2`, а `account:stashes` — только PoE 1). Сформированы конкретные эндпоинты для скрипта обновления под новую лигу (D3) и для рыночного сервера (C2).
Что сделано / найдено: Подтверждены лицензии (MIT у `Exiled-Exchange-2`, `awakened-poe-trade`, `Exile-UI`, `poe2scout-mcp`), официальные пути `/api/trade2/data/*`, `api.poe2scout.com/swagger`, заголовки `X-Rate-Limit-*`, и составлена таблица легальных источников данных игрока A1.
Доказательства: Веб-поиск по GitHub (`Kvan7/Exiled-Exchange-2`, `SnosMe/awakened-poe-trade`, `Lailloken/Exile-UI`, `vanzan01/poe2scout-mcp`), `pathofexile.com/developer/docs`, `api.poe2scout.com/swagger`, локальный файл `public/MultiTool-LICENSE.txt` и `server/main.ts`.
Не проверено: Живые HTTP-ответы от `api.poe2scout.com` и `www.pathofexile.com/api/trade2/data/stats` из среды контейнера (будет проверено автотестами при реализации C2 и D3 в Цикле 3).
Что нужно от получателя: CEO — зафиксировать ADR по источникам рынка (`ADR-003`) и прайс-чеку (`ADR-001`); Техлиду — спроектировать очередь `trade2` и скрипт `scripts/update-league-data.mjs`.

---

# Ресерч инструментов, рынка, прайс-чека и данных игрока (C1, D1, A1)

## 1. Конкуренты, инструменты и лицензии (D1)

| Проект | Ссылка | Лицензия | Стек | Что можно переиспользовать |
|---|---|---|---|---|
| **Exiled Exchange 2** (Kvan7) | https://github.com/Kvan7/Exiled-Exchange-2 | **MIT** | Electron + Vue/TS | Архитектура парсера `Ctrl+C`, маппинг модов в `stat_id` (`/api/trade2/data/stats`), генератор данных под лигу, UX выбора модов галочками и ±% диапазона. |
| **Awakened PoE Trade** (SnosMe) | https://github.com/SnosMe/awakened-poe-trade | **MIT** | Electron + Vue/TS | Базовая модель `Trade2` rate-limit queue (`X-Rate-Limit-*`), логика фильтрации прайс-фиксов (отсечение первых демпинговых листингов, медиана). |
| **Exile-UI** (Lailloken) | https://github.com/Lailloken/Exile-UI | **MIT** | AutoHotkey (AHK) | Идеи кампании/эндгейма, scancode-вставка (`Ctrl+F → Del → Ctrl+V → Enter`), минималистичный оверлей и калибровка экрана. |
| **poe2scout-mcp** (vanzan01) | https://github.com/vanzan01/poe2scout-mcp | **MIT** | Node.js / MCP | 11 MCP-инструментов анализа рынка — использовать **для агентов-исследователей**, а в приложении Exile Desk вызывать `api.poe2scout.com` напрямую через серверный кеш. |
| **PoE2 MultiTool** (Wex) | https://poe2mt.com/ (`public/MultiTool-LICENSE.txt`) | **MIT** (указано в `MultiTool-LICENSE.txt` для включённых файлов; часть онлайн-функций за подпиской) | .NET 10 + WPF + WebView2 | Идеи колеса, эндгейм-инструментов, таблиц. Любые гайды проверять по первоисточникам и чистить от непроверенных записей (`ADR-005`). |
| **PoE Overlay / Community Fork** | https://poeoverlay.com/ | MIT / GPLv3 (зависит от форка, например XileHUD — GPL-3.0) | Electron / Overwolf | Только продуктовые идеи (UX, торговые уведомления) — код GPLv3 **не заимствовать**. |
| **Vaal Tools** | https://vaal.tools/ | Открытые схемы парсинга (`dat-schema`), ассеты — IP GGG | Web / Dat | Ориентир по структуре игровых баз и справочников. |

---

## 2. Источники рыночных данных (C1)

| Источник | Эндпоинт / Формат | Для чего использовать | Частота обновления / Кеш | Ограничения |
|---|---|---|---|---|
| **GGG Currency Exchange** (уже в `server/main.ts`) | `https://web.poecdn.com/api/currency-exchange/poe2/<hour>` | Почасовые курсы валют, объёмы, история лиг, флип, инвестиции. | 1 ч (синк сервера раз в 5 мин, уменьшить в простое). | Официальный архив; нет редких предметов и уников; `Retry-After` при 429. |
| **poe2scout API** | `https://api.poe2scout.com` (Swagger: `https://api.poe2scout.com/swagger`) | Быстрые срезы цен валют, уников, баз и истории; рыночная полоса (C2); мгновенный кеш прайс-чека (D2). | Кеш в SQLite: 5–15 мин для валют, 30–60 мин для уников. | Консервативный лимит ≤ 2 req/s (~10 req/min); обязателен `User-Agent` с контактом. |
| **poe.ninja (PoE 2)** (уже в `server/main.ts`) | `https://poe.ninja/poe2/api/economy/{exchange/current,stash/current/item}/overview` | Резервный/дополнительный источник для уников, Ritual, Delirium, Essences, Runes, SoulCores, Breach. | Кеш 1 ч + `ETag` (`304 Not Modified`). | Не покрывает редкие предметы и кастомные роллы табличек. |
| **Официальный Trade 2** | `https://www.pathofexile.com/api/trade2/search/poe2/<league>` и `/api/trade2/fetch/<ids>?query=<id>` | Точный прайс-чек редких предметов, Tablets, Waystones, редких роллов уников. | Только по запросу (кеш одинаковых запросов 3–5 мин). | Жёсткие заголовки `X-Rate-Limit-{Method}` и `X-Rate-Limit-{Method}-State` (`max:window:ban`); риск `403` без корректного `User-Agent` / при частых запросах. |

---

## 3. Архитектура прайс-чека (D1 / D2) и обновление под лигу за минуты (D3)

### Как устроен прайс-чек уровня Exiled Exchange 2
1. **Ввод:** игрок вручную наводит на предмет и жмёт `Ctrl+C` (либо горячая клавиша Exile Desk шлёт 1× `Ctrl+C` и читает буфер через `item_clipboard.rs`).
2. **Парсер (`shared/itemPreview.ts` → расширение):** разбирает редкость, Item Class (Waystone, Tablet, Currency, Unique, Rare, Gem), Item Level, Quality, Corrupted/Mirrored, Implicit/Explicit/Enchant/Rune-моды и числовые значения.
3. **Быстрый путь (0 запросов к Trade):** для **Currency / Stackables / Uniques (без критичного ролла) / Gems / Ritual / Delirium** — мгновенный ответ из локального кеша `poe2scout` / `poe.ninja` / GGG с пометкой источника, времени обновления и объёма. Кнопка «Проверить на Trade» остаётся доступной.
4. **Точный путь (Rare / Tablets / Waystones / Uniques с роллами):**
   - Маппинг каждого мода на `stat_id` из предсгенерированного словаря `shared/trade2Stats.json` (нормализация чисел в `#`, учёт псевдо-модов и диапазонов `±10%` / `±20%`).
   - Авто-предвыбор ключевых модов (для Tablets — кол-во карт, rarity/quantity/additional mechanics; для Waystones — tier, rarity, corrupted; для Rare — T1/T2 роллы и резисты/Life).
   - Очередь запросов с парсингом `X-Rate-Limit-*` и `X-Rate-Limit-*-State`: `POST /api/trade2/search/poe2/<league>` → `GET /api/trade2/fetch/<top-10>?query=<id>`.
   - Показ: минимум (с предупреждением о возможных прайс-фиксерах при разрыве >35 % от медианы), медиана, кол-во листингов, возраст листингов, кнопка «Открыть на Trade».

### Скрипт обновления под новую лигу (D3): `scripts/update-league-data.mjs`
Официальные эндпоинты `trade2` для 1-командного обновления (`npm run update-league`):
1. `GET https://www.pathofexile.com/api/trade2/data/stats` → нормализованный индекс модов (`shared/trade2Stats.json`)
2. `GET https://www.pathofexile.com/api/trade2/data/items` → базы предметов и уники (`shared/trade2Items.json`)
3. `GET https://www.pathofexile.com/api/trade2/data/static` → иконки и коды валют (`shared/trade2Static.json`)
4. `GET https://www.pathofexile.com/api/trade2/data/leagues` → список актуальных лиг (`shared/trade2Leagues.json`)
- Все файлы пишутся с метаданными `{ source, patch, verifiedAt }`, проверяются автотестом (`server/tradeData.test.ts`), а пересборка занимает < 2 минут.

---

## 4. Таблица легальных данных игрока (A1)

| Данное | Способ получения | Легально по GGG ToS? | Задержка | Примечание / статус |
|---|---|---|---|---|
| **Текущая зона и её реальный уровень** | `Client.txt` (`Generating level N area "..."`, `You have entered ...`) | **Да (100 %)** | < 0.5 с | Уже работает в `src-tauri/src/main.rs`. Можно расширить на трекинг карт/час и времени в карте vs хайдауте. |
| **Имя, класс и уровень персонажа** | `Client.txt` (`Name (Class) is now level N`) | **Да (100 %)** | Мгновенно при апе | Уже работает в `main.rs`. |
| **Смерти персонажа, торговые шёпоты (`@From`/`@To`), события боссов** | `Client.txt` (текстовый парсинг лога) | **Да (100 %)** | < 0.5 с | Легально; полезно для эндгейм-счётчика смертей/карт и шёпотов торговли (QOL-3). |
| **Резисты, Life, ES, Armour, Evasion** | Windows OCR окна `C` (`character_ocr.rs`) по нажатию `C` / кнопке | **Да** (чтение экрана по событию без автоматизации ввода) | ~0.5–1.5 с после `C` | Уже реализовано; требуется живая проверка в PoE 2. |
| **Полная экипировка, дерево пассивов, инвентарь, камни** | Официальный OAuth 2.1 API: `GET /character/poe2` и `GET /character/poe2/<name>` (скоуп `account:characters`) | **Да (официальный API)** | 1–5 мин (обновление после смены зоны/таймаут кеша) | **Поддерживается для `realm=poe2`** по `pathofexile.com/developer/docs`. Требует регистрации OAuth-приложения у GGG (PKCE для десктопа). Вынесено в `QUESTIONS.md` (Q3). |
| **Экипировка / DPS / EHP расчётного билда** | Ручной импорт PoB2 (XML / код / `.build`) или публичный профиль `poe.ninja` | **Да (100 %)** | По действию игрока | Уже частично есть (`shared/pobBuild.ts`); можно добавить импорт по имени с `poe.ninja`, если персонаж в ладдере. |
| **Личные вкладки тайника (`account:stashes`)** | Официальный OAuth API (`GET /stash/<league>`) | **Недоступно для PoE 2** (`PoE1 only`) | — | Проверено в `pathofexile.com/developer/docs` (см. `tos-stash-batch.md`). |
| **Чтение памяти / перехват пакетов** | Memory read / DLL injection / MITM | **НЕТ (бан)** | — | Жёстко запрещено `STANDARDS.md`. |
