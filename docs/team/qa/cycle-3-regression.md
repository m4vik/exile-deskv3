От: QA-инженер  Кому: CEO / Команда  Задача: Регресс Цикла 3  Дата: 2026-12-06
Итог (1–3 строки): Проведены юнит-тесты (`119/119 PASS`), продакшн-сборка (`tsc --noEmit && vite build`), аудит бандла F3 (`index-*.js`: `1.7 MB → 1.2 MB`, `gameItemCatalog` вынесен в lazy-чанк `513 KB`) и 3 прохода визуальной проверки в Playwright Chromium (`1920×1080`). Найдены и исправлены 3 визуальных дефекта в QuickPrice и фильтрах «Фарм»; финальный проход — без регрессий, без переполнений и без битых картинок.
Что сделано / найдено: Проверены сценарии Цикла 3 (живая лига по умолчанию `Runes of Aldur` в шапке, QuickPrice Waystone T15 и Abyss Tablet с QOL-2 подсветкой и допуском `Точно / −10% / −20%`, 1-строчная рыночная полоса в эндгейм-инфо-полосе, фильтры и поиск в «Фарм»). Исправлена ширина чекбоксов QuickPrice (`15px`), ширина поля поиска и перенос текста в карточках `.catalog-grid button`.
Доказательства: `npx --yes tsx --test server/*.test.ts` (`119/119 PASS`), `ls -lhS dist/assets/`, скриншоты `.playwright-cli/c3-band-market-1920.png`, `.playwright-cli/c3-quickprice-r2-1920.png`, `.playwright-cli/c3-farm-r3-1920.png`.
Не проверено: Живые сетевые запросы `npm run update-league` к `pathofexile.com/api/trade2/data/*`, живые ответы `api.poe2scout.com` и `POST /v1/price-check` в реальном окне PoE 2 под Windows (вынесено в чек-лист пользователя).
Что нужно от получателя: CEO — принять Цикл 3 и передать пользователю чек-лист проверки в игре и запуска `npm run update-league`.

---

# Регресс Цикла 3 (`qa/cycle-3-regression.md`)

## 1. Автоматические проверки
- **Сборка и типы:** `compile_applet` (`tsc --noEmit && vite build`) — **PASS**.
- **Юнит-тесты:** `npx --yes tsx --test server/*.test.ts` — **119 / 119 PASS** (добавлено +8 тестов в `server/priceCheck.test.ts` и `server/farmFilter.test.ts`).
- **Бандл F3 (`dist/assets/`):**
  - `index-*.js`: **`1.2 MB`** (было `1.7 MB` в Цикле 2 и `2.3 MB` в Цикле 1 — суммарно **−48%**).
  - Вынесенные тяжёлые чанки: `gameItemCatalog-*.js` (`513 KB`), `gameItemAtlas-*.js` (`35 KB`), `quickPrice-*.js` (`32 KB`), `helperBands-*.js` (`56 KB`).
  - Иконки в шапке/меню/оверлее используют синхронный `CORE_LOCAL_ART` — **0 битых картинок**.

## 2. Playwright Chromium (`1920×1080`)

| Сценарий | Результат | Доказательство |
|---|---|---|
| Главная `/` — единая лига `Runes of Aldur` в шапке (`select[aria-label="Активная лига"]`) | **PASS** (`Runes of Aldur` выбрана по умолчанию, не `Standard`) | DOM check + `c3-farm-r3-1920.png` |
| Оверлей `/?overlay=1` → QuickWheel «Проверить предмет» → `Waystone T15` | **PASS** (`Опасных модов: 1`, `Ценных модов: 3`, лига `Runes of Aldur`, пересчёт `≥ 82 / ≥ 73 / ≥ 92` по кнопкам `−10% / −20% / Точно`) | `c3-quickprice-r2-1920.png` |
| `QuickPrice` → `Другой` → `Abyss Tablet` | **PASS** (`Ценных модов: 2`, без опасных модов) | DOM check |
| `Фарм` — чипы механик (`Все / Abyss / Delirium / …`), бюджет, поиск `simulacrum` | **PASS** (`12 → 3` по `Abyss`, `1` по `simulacrum`, `overflowing: []` на всех 12 карточках) | `c3-farm-r3-1920.png` |
| Эндгейм-полоса `/?band=bottom&role=all&zone=Clearfell&mode=endgame` — 1-строчный тикер рынка | **PASS** (`height: 27px`, `scrollOverflow: false`, `cardsCount: 4`, `bodyScrollX: false`, `офлайн-сводка`) | `c3-band-market-1920.png` |

## 3. Дефекты, пойманные и закрытые на визуальном контроле
1. **[High → FIXED] Чекбоксы в `.qp-mod-row`:** наследовали глобальное `input { width: 100% }`, из-за чего сдвигали текст модов к центру и вызывали обрезку 4-го мода. Задано `width: 15px; height: 15px; flex: 0 0 auto;` и `max-height: 260px` в `src/overlay.css` — подтверждено `checkboxWidth: 15`, `listScrollOverflowY: false`.
2. **[Medium → FIXED] Переполнение текста в карточках `.catalog-grid button` («Фарм»):** глобальный `button { white-space: nowrap }` заставлял длинные названия стратегий вылезать на соседние карточки. Добавлен `white-space: normal; overflow-wrap: anywhere; min-width: 0;` и расширена сетка `.farm-filters + .catalog-grid` (`minmax(225px, 1fr)`) — подтверждено `overflowing: []` на всех 12 карточках.
3. **[Low → FIXED] Обрезка плейсхолдера поиска в «Фарм»:** расширен `label:has(input)` до `min-width: 248px` (`inputWidth: 248px`).

## 4. Ожидаемые консольные сообщения в браузерном превью
В автономном браузерном режиме без запущенного локального сервера `127.0.0.1:4178` запросы `/v1/leagues/active` и `/v1/market/bar` получают `ERR_CONNECTION_REFUSED` и корректно переключаются на локальный фолбек (`Runes of Aldur` и офлайн-сводку цен) без JS-исключений.
