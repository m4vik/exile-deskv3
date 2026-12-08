# Как разбирать билд и строить конвейер камней

Документ для того, кто получает ссылку или файлы билда и должен превратить их в билд Exile Desk.
Результат — файл `exile-desk-build/1`, который по ходу кампании показывает: какие камни где брать,
куда их вставлять, что апгрейдить и заменять, какие ссылки собирать к каждому акту и что резать из
случайных дропов. Формат полей описан в `docs/GUIDE-AUTHORING.md`. Здесь — как их заполнять.

Эталон: `shared/guideData/builds/pohx-permafrost-witchhunter.json` (Pohx, Mobalytics, 0.5.5) и его
генератор `src-tauri/target/gen-pohx-build.cjs` (не в репозитории; при необходимости пересоздать по этому
документу).

---

## 1. Как билд встроен в приложение

Кампания складывается из двух слоёв, и билд ничего не заменяет:

| Слой | Откуда | Что даёт |
|---|---|---|
| Generic | `shared/guideData/genericRoute.json`, `shared/campaignGuide.ts`, шаги `src/act*Route.ts` | Что делать в зоне на любом билде: шаги, награды, трюки |
| Build | файл билда (`shared/guideData/builds/*.json` или импорт) | Камни, ссылки, приоритет дропов, заметки, регулярки, шмот |

Где виден выбранный билд (кнопка **Use** на вкладке Builds):

| Место | Что из билда | Поле |
|---|---|---|
| Трекер кампании, карточка текущего шага | Камни зоны иконками (откуда → камень → куда), заметки, боссы | `gemPlan.points`, `zones` |
| Мини-гайд | То же для шага, на котором стоит гайд | `gemPlan.points`, `zones` |
| Инфобары | Иконки «брать сейчас» и «следующее», заметки зоны, регулярки | `gemPlan.points`, `zones`, `vendorRegex` |
| HUD, CURRENT LINKS | Ссылки, накопленные к текущему шагу | `gemPlan.points` (иначе `loadouts` акта) |
| HUD, Random drop priorities | Что резать из случайных Uncut-камней, целевые ссылки, свап | `gemPlan.drops` |
| HUD, поиск в игре | Регулярки зоны и кампанийная регулярка акта | `zones[].regex`, `vendorRegex` |
| Вкладка Builds | Варианты со скиллами и шмотом с модами | `loadouts` |

Без `gemPlan` билд всё равно работает: CURRENT LINKS берёт ссылки варианта акта из `loadouts`, а
иконок «что брать» и колонки приоритетов не будет. **Полноценный билд всегда с `gemPlan`.**

Как точки плана ложатся на маршрут: каждая точка `{zone, actions}` попадает на первый шаг маршрута с этой
зоной, который идёт после шага предыдущей точки. Поэтому порядок точек = порядок прохождения. Ссылки в
CURRENT LINKS — сумма всех действий до текущего шага.

---

## 2. Что собрать из источника

Открой гайд (`open_url_in_browser` + `read_browser_page`, для картинок — `screenshot_browser_tab`) и
planner-файлы, если есть. Выпиши:

1. **Паспорт:** название, класс, асцендансы (для прокачки и финальный), автор, ссылка, версия игры, дата.
2. **Варианты (вкладки):** Act 1…4, Interlude, эндгейм. Для каждого — скиллы, линки, шмот с уровнями и модами.
3. **Gem Priority** (у Mobalytics блок под скиллами, «Expand Priority»): порядок групп и номера
   саппортов. Это и есть приоритет билда. Записывай порядок групп для каждого акта.
4. **Текстовые заметки под каждым актом.** Там часто важное: «Cold Attunement вместо Freeze, если оружие
   физ/холод», респек, когда брать асцендансы.
5. **Свапы оружия:** какие скиллы на Weapon 1, какие на Weapon 2, какие на обоих.
6. **Spirit:** какие гемы за Spirit и в каком порядке они влезают.
7. **Квестовые награды**, которые выбирает гайд, и **кампанийная регулярка**.

Planner-файлы Mobalytics (`.build`): `skills[{id, support_skills[{id}], level_interval}]`,
`inventory_slots[{inventory_id, level_interval, additional_text, unique_name}]`, `passives[{id, weapon_set}]`.
- В `id` — внутренние имена (`SupportGemPersistence`), **не игровые**. Переводи через каталог
  `src/gameItemCatalog.json` (`items: [[id, name, art], …]`, ключ вида `Gems/SupportGemPersistence`).
  Пример: `Persistence` → «Prolonged Duration I», `ConcentratedEffect` → «Concentrated Area»,
  `Glaciation` → «Freeze», `ColdInfusion` → «Cold Attunement», `StripAway` → «Potent Exposure».
  Неверное имя = нет иконки и неверная подсказка.
- `additional_text`: первая строка — база, дальше моды с номерами (`1. …`) — номера убрать.
- Уникальные предметы без текста лежат в `unique_name`.
- `level_interval[0]` — с какого уровня персонажа вещь или гем в сетапе.
- У гемов нет набора оружия: он виден только по пассивкам (`weapon_set` 1/2) и из текста гайда.

---

## 3. Конвейер камней: как строить `gemPlan.points`

Цель — для каждой зоны маршрута ответить: **что берём, откуда, куда вставляем, что меняем**.

### 3.1. Откуда берутся камни

Источник истины по наградам — `shared/campaignGuide.ts` (`campaignRewards`): зона, награда, задача.
Выведи список Uncut-камней по зонам:

```
node --experimental-strip-types -e 'import("./shared/campaignGuide.ts").then(m => m.campaignRewards
  .filter(r => /Gem/.test(r.reward)).forEach(r => console.log(r.zone, "|", r.reward, "|", r.task)))'
```

Опорные точки 0.5.5 (Act 1–2): The Riverbank Bloated Miller — Skill Lv 1; Clearfell Abandoned Stash —
Skill Lv 1; The Devourer → Renly — Support T1; Grelwood: Areagne — Support T1, Brambleghast — Skill Lv 2;
Red Vale Rust King — Skill Lv 3; Grim Tangle Ervig — Support T1; Cemetery Lachlann — Support; Hunting
Grounds — Skill Lv 4 и Lv 5, Support T1; Ogham Village Executioner — Support T1; Manor Ramparts Gallows —
Support; Vastiri Rathbreaker — Skill Lv 5; Mawdun Mine — Skill Lv 6; Halani Gates — Skill Lv 7; Mastodon
Badlands и Buried Shrines — Support T2; Lost City — Spirit Lv 7. Дальше — по списку из команды выше.

Spirit-гемы (Herald, Shard Scavenger и т. п.) — из Uncut Spirit Gem и только при наличии Spirit
(+30 Spirit в Freythorn, Azak Bog и т. д. — смотри награды `spirit`).

### 3.2. Порядок раздачи

1. Возьми порядок групп из Gem Priority гайда для акта.
2. Иди по наградам акта в порядке маршрута и раздавай:
   - **Skill-награда** → следующий ещё не взятый скилл по приоритету, если его уровень
     (`level_interval` / «from level N») уже достижим. Иначе — **level up** главного скилла
     (`Permafrost Bolts` первым, затем второй по приоритету).
   - **Support-награда** → следующий саппорт по номерам приоритета. Тир должен подходить (T2 — для «II»).
   - Если саппорт нужен скиллу, которого ещё нет (Herald с 10 уровня), **держи камень** и поставь действие
     в точку, где скилл появляется. В зоне получения — заметка «Keep … for …».
3. Когда вариант следующего акта меняет линк — это **замена**:
   - саппорт на саппорт: `{"gem": "Elemental Armament II", "target": "Permafrost Bolts", "kind": "Support", "replace": "Elemental Armament I"}`;
   - скилл на скилл: `{"gem": "Ice Nova", "kind": "Skill", "replace": "Spark"}`;
   - перенос саппорта: `{"gem": "Controlled Destruction", "from": "Spark", "target": "Volcano", "kind": "Support"}`.
4. Камни из асцендансов (Supporting Fire) — это узел, а не дроп: точка на шаге после испытания,
   `source` называет испытание и подкласс.

### 3.3. Как писать действие

```
{"source": "Areagne's hut · Uncut Support (Tier 1)", "gem": "Elemental Armament I",
 "target": "Permafrost Bolts", "kind": "Support"}
```

- `source` — откуда (босс, сундук, NPC) и какой Uncut. Добавь «level N», «Weapon 1/2», если важно.
- `gem` — игровое имя из каталога.
- `level` — уровень Uncut-камня для скиллов.
- `kind` — `Skill`, `Support` или `Spirit` (от него зависит картинка Uncut).
- `zone` точки — **название шага маршрута трекера** (`src/act*Route.ts`), а не только зона Generic.
  «The Riverbank» и «Trial of the Sekhemas» шагами не являются: камень с Bloated Miller ставь на
  «Clearfell Encampment», награды испытания — на следующий шаг (Dreadnought). Тест ловит неверные зоны.

---

## 4. Приоритет дропов: `gemPlan.drops`

Это колонка «Random drop priorities» в HUD: игрок выбирает уровень своего Uncut-камня и видит, что
резать. По каждому акту (`act1`…`act4`, `interlude`):

- `plans[act].Skill` — `[уровень Uncut, гем, цель?, заметка?]`: новые скиллы акта в порядке приоритета,
  потом level up главных скиллов (`0` = «Level upgrade»).
- `plans[act].Support` — все саппорты акта в порядке номеров Gem Priority, с целью. Для изменений против
  прошлого акта — заметка «Replaces X» или «New this act».
- `targets[act]` — целевые ссылки акта: `[скилл, ...саппорты]` в порядке приоритета.
- `swaps[act]` — `[свап скиллов, проверка оружия]`, по одной строке.

Уровни Uncut для скиллов — по уровню персонажа, с которого гем в сетапе: 14 → 5, 22 → 7, 31 → 9
(так же в данных стартеров). Тир саппорта — по цифре (I = 1, II = 2, III = 3); Ice Bite II и Magnified
Area II — тир 3. Если гайд даёт другое — бери гайд.

Spirit-гемы и узлы асцендансов в эти колонки не идут: они в `points`.

---

## 5. Варианты и шмот: `loadouts`

- Вариант на каждую вкладку гайда. У кампанийных — `act`; у эндгейма — без `act` (в прохождение не идёт).
- `skills`: скилл, линки, `weaponSet` (1, 2, `both`) по тексту гайда, `level`.
- `gear`: слот, база, `level`, моды без номеров. Повторяющиеся слоты нумеруются («Flask 1», «Charm 2»).

---

## 6. Заметки, акты, регулярки

- `acts[act].notes` — то, что гайд пишет к акту: смысл ротации, респеки, условия («только с физ/холод
  оружием»). Одна строка — одно действие.
- `zones[zone].notes` — что сделать именно в зоне: смена базы оружия по уровню, квестовая награда,
  «оставь камень для …». **Камни в `zones[].gems` не пиши**, если есть `gemPlan`: они рисуются иконками.
- `vendorRegex` — кампанийная регулярка гайда (до 250 символов).
- Квестовые награды с выбором — в заметку зоны. Если гайд не говорит, что брать, так и напиши.

---

## 7. Чего не делать

- Не угадывать места получения. Только `campaignRewards` или текст гайда. Если места нет — «when it
  drops» в `source`, и пометь это в ответе пользователю.
- Не печатать имена гемов руками из planner-id. Только через каталог.
- Не менять Generic под билд. Билд дописывает, а не правит маршрут.
- Не смешивать стартеры и билды: стартеры (`campaignStarters.ts`) — отдельный механизм.
- Не коммитить без просьбы.

---

## 8. Проверка

1. Тест билда по образцу `server/pohxBuild.test.ts`:
   - импорт без ошибок, ключи `zones` есть в `genericRoute.json`;
   - все зоны `gemPlan.points` — шаги маршрута трекера;
   - первая точка на первом шаге, замены реально убирают старый саппорт (`gemProgress(...).links`);
   - имена всех гемов есть в каталоге;
   - `loadoutForAct` находит варианты по актам, регулярка ≤ 250.
2. `npx tsc --noEmit -p .`, `npm test`, `npm run build` (`npm test` типы не проверяет).
3. В превью (`npm run dev`): Builds → Use → Campaign: в карточке шага блок «Build · …» с иконками.
   `?hud&skills`: CURRENT LINKS «Build plan» и Random drop priorities.

---

## 9. Чек-лист разбора

- [ ] Паспорт: имя, класс, асцендансы, автор, ссылка, патч, дата
- [ ] Варианты по актам со скиллами, линками, шмотом (имена из каталога)
- [ ] Gem Priority по каждому акту (порядок групп и саппортов)
- [ ] Наборы оружия по скиллам
- [ ] Точки плана: каждая Skill/Support/Spirit-награда маршрута распределена или явно пропущена
- [ ] Замены и переносы между актами записаны как `replace` / `from`
- [ ] Камни, которые держим, отмечены заметкой в зоне получения
- [ ] Приоритеты дропов, целевые ссылки и свапы по актам
- [ ] Заметки актов и зон из текста гайда; квестовые награды
- [ ] Кампанийная регулярка
- [ ] Тест, `tsc`, `npm test`, `npm run build`, проверка в превью
- [ ] В ответе пользователю: что угадано по уровню, а не взято из гайда
