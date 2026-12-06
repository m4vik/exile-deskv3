От: Архитектор / UX  Кому: Кодеры / QA  Задача: D2, D3, C2, C3, B5, F2b  Дата: 2026-12-06
Итог (1–3 строки): Спека Цикла 3: прайс-чек уровня Exiled Exchange 2 (1× `Ctrl+C`, быстрый кеш `poe2scout`/`poe.ninja` + очередь `trade2` с `X-Rate-Limit-*`, галочки модов, ±% допуск, QOL-2 подсветка опасных/ценных модов Waystone/Tablet), скрипт `update-league-data`, 1-строчная рыночная полоса в эндгейм-режиме, единый селектор живой лиги в шапке, фильтры фарма и дожим сплита бандла.
Что сделано / найдено: Спроектированы контракты API `/v1/leagues/active`, `/v1/market/bar`, `POST /v1/price-check`, чистые модули `shared/tradeRateLimit.ts`, `shared/priceCheck.ts`, `shared/farmFilter.ts` и ленивая подгрузка `gameItemCatalog.json` (536 KB).
Доказательства: `docs/team/research/tools-market-pricecheck.md`, `ADR-001`, `ADR-003`, `ADR-008`.
Не проверено: Живые сетевые ответы `api.poe2scout.com` и `pathofexile.com/api/trade2/*` с пользовательского IP в Windows (проверяются юнит-тестами на реальных форматах ответов + чек-листом в Windows).
Что нужно от получателя: Реализовать и прогнать автотесты, сборку, замер бандла F3 и 2 раунда Playwright Chromium QA.

---

# Спецификация Цикла 3: Прайс-чек, Рынок и Фарм

## 1. Прайс-чек (D2 + QOL-2)
- **Вход:** 1× ручное `Ctrl+C` (или `Ctrl+Shift+E` / кнопка «Проверить предмет» в колесе).
- **Быстрый путь (0 запросов к Trade):** Currency, Stackables, Uniques, Omens, Splinters — проверка в кеше `poe2scout` / `poe.ninja` / GGG с указанием источника и свежести.
- **Точный путь (Rare, Magic, Waystones, Tablets, Uniques с роллами):**
  - Разбор модов по `shared/trade2Stats.json` (`#`-нормализация, EN/RU).
  - Галочки выбора модов + допуск `Точно / −10% / −20%` (пересчитывает `min` значения).
  - **QOL-2 для Waystones и Tablets:**
    - Красный бейдж `Опасно` для модов, ломающих билды (`Reflect`, `No Regeneration`, `Monsters penetrate`, `-Maximum Player Resistances`, `Temporal Chains`, `Burning Ground`, `Less Recovery`).
    - Золотой бейдж `Ценно` для денежных модов (`Item Rarity`, `Quantity`, `Additional Breaches/Abysses/Ritual`, `Pack Size`, `Bosses Drop Additional Waystones`, `Abyss pits`).
  - Очередь `POST /v1/price-check` на сервере с соблюдением `X-Rate-Limit-*` и 3-мин кешем: выводит минимум, медиану, кол-во листингов, предупреждение о прайс-фиксерах (`min < 0.65 * median`), топ-6 лотов с возрастом и кнопку `Открыть Trade ↗`.

## 2. Обновление под новую лигу (D3)
- Команда `npm run update-league` (`scripts/update-league-data.mjs`) скачивает `/api/trade2/data/stats` и `/api/trade2/data/leagues`, валидирует схему, записывает `shared/trade2Stats.json` и `shared/trade2Leagues.json` с метаданными `{ source, patch, verifiedAt }`.

## 3. Рыночная мини-полоса (C2) и Единая лига (C3)
- **Селектор лиги в шапке:** автоматически выбирает актуальную торговую лигу (`0.5.5` / `1.0`) через `GET /v1/leagues/active` (`pickActiveLeague`), сохраняет ручной выбор и синхронизирует все окна через `league-changed`.
- **1-строчная рыночная полоса в эндгейм-режиме (`src/helperBands.tsx`):** показывается над 4 эндгейм-карточками: `Divine`, `Chaos`, `Annul`, `Vaal`, `Perfect Jeweller` + пометка источника (`poe2scout` / `GGG` / `офлайн-сводка`) и возраста. Обновление раз в 5 минут, пауза при `document.hidden`.

## 4. Фильтры «Фарм» (B5) и сплит бандла (F2b)
- В `src/farmStrategies.tsx`: фильтры по механике (`Abyss`, `Delirium`, `Breach`, `Ritual`, `Expedition`, `Tablets`), бюджету (`Низкий`, `Средний`, `Высокий`) и текстовый поиск.
- В `src/currencyArt.tsx`: базовые иконки валют работают мгновенно без `536 KB` `gameItemCatalog.json`, полный каталог предметов и спрайт-атлас подгружаются динамически через `import()` по первому обращению.

## 5. DoD (Definition of Done)
1. Все юнит-тесты (`111` старых + новые тесты `priceCheck`, `tradeRateLimit`, `farmFilter`) проходят без ошибок.
2. Главный JS-бандл `dist/assets/index-*.js` существенно уменьшен относительно `1.7 MB` (цель `< 1.0 MB`).
3. Проверено в Playwright Chromium: QuickPrice (с Waystone/Tablet подсветкой QOL-2, галочками модов и ±%), рыночная полоса в эндгейм-режиме, селектор лиги в шапке и фильтры «Фарм» без JS-ошибок и переполнений.
