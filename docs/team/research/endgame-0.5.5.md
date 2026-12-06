От: Ресерч: игровые механики  Кому: CEO / UX / Техлид  Задача: B1  Дата: 2026-12-06
Итог (1–3 строки): Проверена структура эндгейма и прогрессии Атласа Path of Exile 2 для актуальной ветки патчей `0.5.0–0.5.5` (*Return of the Ancients* / *Runes of Aldur*). Гипотеза игрока «сначала дерево Abyss, потом Citadel» подтверждается для `0.5.5`: сначала берутся базовые очки Атласа (Nexus of Corruption / Fortress Towers) + 1 бюджетная механика заработка (Abyss S-tier в `0.5.5` благодаря Large Abyssal Ravines и Desecrated Currency, либо Ritual/Expedition), и только затем высокотировые Citadels / Halls (lvl 79+) и дорогой juicing (Delirium + Breach).
Что сделано / найдено: Собрана поэтапная карта прогрессии Атласа, ключевых изменений `0.5.0–0.5.5`, верификация порядка «Abyss → Citadel» по ≥3 независимым источникам, таблица фарм-механик по бюджету и предложения по полям `shared/endgameProgression.json`.
Доказательства: Веб-поиск по официальным патчноутам `pathofexile.com`, `poe2db.tw`, `maxroll.gg`, `mobalytics.gg`, `fextralife.com` (список источников ниже).
Не проверено: Внутриигровые коды зон Атласа в `Client.txt` для `0.5.5` (точные префиксы `Endgame` / `Hideout` / `Map*` нужно снять из живого `Client.txt` игрока или сверить по `poe2db.tw` в Цикле 2). Видео-таймкоды YouTube требуют прямого подтверждения на шаге B5.
Что нужно от получателя: CEO — утвердить структуру стадий прогрессии для `specs/endgame-bands.md` (B2) и схемы `shared/endgameProgression.json` (B3).

---

# Ресерч эндгейма Path of Exile 2 (патч `0.5.5`, декабрь 2026)

## 1. Ключевые изменения эндгейма в ветке `0.5.0–0.5.5`

| Патч | Ключевое изменение для Атласа и фарма | Источник |
|---|---|---|
| **0.5.0** (*Return of the Ancients*) | Полная переработка дерева Атласа **Ritual** (новые узлы, саранча указывает путь к следующему алтарю после завершения текущего). | [Path of Exile Patch Notes 0.5.0](https://www.pathofexile.com/) |
| **0.5.1** | Расширение верхней части дерева Атласа (+24 пассивки, фокус на биомы); **Fortress Towers, Gateways, Enigma Chambers, Halls** дают больше очков Атласа; туман Delirium больше не перекрывает карты с очками Атласа; UI Атласа запоминает последнюю позицию. | [Patch 0.5.1 Summary](https://beyondpixels.de/) / GGG |
| **0.5.2** | Новый multichoice-кейстоун *On the Wind* (Azmeri Spirits); редизайн опции Мастера Атласа *Partial Translations* (0–40% effect of Explicit Modifiers on Tablets); ослабление урона и живучести мобов Delirium вдвое. | [Path of Exile Patch Notes 0.5.2](https://www.pathofexile.com/) |
| **0.5.4** (*Runes of Aldur*) | Выделенное дерево Атласа **Expedition / Runes of Aldur** (открывается боссами *The Grand Expedition*); иконка Grand Expeditions в океанском биоме; **Orb of Sacrifice** в Atziri's Vault. | [PoE2DB 0.5.4](https://poe2db.tw/) |
| **0.5.5** | Альтернатива / скип квестовой **Precursor Fortress** через *Origin Core* (свободное распределение дерева Атласа без жёсткой блокировки); добавлены **Large Abyssal Ravines** — цепочки взаимосвязанных Abyss-зон с усилением каждой следующей и гарантированным боссом Abyss в конце. | [Fextralife PoE2 0.5.5](https://fextralife.com/) |

---

## 2. Проверка утверждения: «сначала дерево Abyss, потом Citadel»

**Вердикт: ПОДТВЕРЖДЕНО (с уточнением по базовому дереву Атласа).**

Проверено по **4 независимым источникам**:
1. **Maxroll (`maxroll.gg/poe2`)**: ранний Атлас — приоритет **Waystone Sustain & Map Boss Drops** (*Pathkeepers*, *Atop the World*) + быстрый выход в T15; Citadels / Halls (Matriarch/Patriarch Halls) требуют высоких тиров (lvl 79+, многомодовые Waystones) и дают фрагменты/компоненты (*Origin Cradles/Sparks*) для эндгейм-боссов.
2. **Mobalytics (`mobalytics.gg/poe-2` — гайды Fubgun, Asmodeus, Scorpius)**: в ранних тирах рекомендуется **boss-rush** для быстрого сбора базовых очков Атласа (Nexus of Corruption → *Crystalline Cores of Knowledge*, Fortress Towers), затем специализация в **одну** механику (Abyss или Ritual) для стабильного заработка на апгрейд билда до пиннакл-контента.
3. **PoE2DB (`poe2db.tw`)**: очки ветки механики (Abyss) открываются картами у *Well of Souls* и профильными боссами, тогда как очки ветки Map Boss / Citadel привязаны к высоким уровням карт (lvl 79+ multi-mod) и боссам Цитаделей.
4. **Fextralife & TimeSaver (`fextralife.com`, `timesaver.gg`)**: в патче `0.5.5` **Abyss** (особенно *Large Abyssal Ravines* и фракция *Amanamu*) является S-tier ранне-средней стратегией с высоким полом дохода (Desecrated Currency, Omens, сырые Divine Orbs), тогда как **Abyss Citadel** / **Citadels** и **Delirium + Breach (200%)** требуют уже собранного урона и выживаемости.

---

## 3. Рекомендованный порядок прогрессии Атласа (`0.5.5`) для B2 / B3

### Этап 1. Вход в Атлас и белые карты (T1–T5)
- **Цель:** Закрыть входные квесты (Hideout, Doryani, Hilda's Campsite, Burning Monolith), дотянуть резисты (75/75/75, Chaos ≥ 0%) и выйти на стабильный сустейн Waystones.
- **Что делать прямо сейчас:**
  1. Бежать карты в режиме **boss-rush** (не тратить время на полную зачистку без очков дерева).
  2. Скупать недостающие тиры у **Doryani** и склеивать дубли 3-в-1 на **Reforging Bench**.
  3. Искать первые **Nexus of Corruption** (дают *Crystalline Cores of Knowledge*) и **Fortress Towers / Gateways**.
- **Дерево Атласа:** Вложить первые очки в сустейн и боссов (*Pathkeepers*, *Atop the World*, *Mighty Prey*).
- **Заработок на этапе:** Продажа лишних валют / ранних таблеток и базовый лут с боссов.

### Этап 2. Жёлтые и ранние красные карты (T6–T14) — Core Atlas + первая механика
- **Цель:** Собрать базовые очки Атласа (Fortress Towers, Gateways, Enigma Chambers, Precursor Fortress / Origin Core) и **выбрать 1 основную лиговую механику** под силу билда.
- **Выбор первой механики заработка (по силе билда и бюджету):**
  - **Abyss (рекомендуемый старт в `0.5.5`):** низкий/средний бюджет, фарм у *Well of Souls* и цепочек *Large Abyssal Ravines* (фракция *Amanamu* → Desecrated Currency, Omens, Abyssal Chests в Water-биоме). *Предостережение:* избегать узлов дерева, режущих плотность редких мобов, если цель — Omens of Light.
  - **Ritual (для медленных/средних билдов без IRR):** детерминированный доход за Tribute (не зависит от Item Rarity), обновлённое дерево `0.5.0`; фокус на Tribute gain, доп. алтари и рероллы (Omens, пояса, уники).
  - **Expedition / Runes of Aldur (`0.5.4+`):** океанский биом, *Grand Expeditions* и охота за *Aldur's Saga* (*Moor of the Fallen Skies* / слух *Fallen Stars*) — продажа *Aldur's Saga* даёт стабильный доход без дорогих таблеток.
- **Что делать прямо сейчас:** Закрывать узлы на очки Атласа → параллельно открывать ветку выбранной механики и фармить её на бюджетных таблетках.

### Этап 3. Красные T15–T16, Цитадели и пиннакл-боссы (lvl 79+)
- **Цель:** Уверенно закрывать T15 (6-mod corrupted / T16), фармить **Citadels / Matriarch & Patriarch Halls**, собирать фрагменты (*Origin Cradles/Sparks*) и закрывать ветку Map Bosses + Pinnacle-боссов выбранных механик (*Abyss Citadel*, *Arbiter of Divinity*, *Atziri's Vault*).
- **Что делать прямо сейчас:**
  1. В ключевых цитаделях/хабах активировать рычаги для открытия незакрытых карт.
  2. Закрыть очки Map Bosses (lvl 79+ с модификаторами) и добрать очки Мастеров Атласа (например, Jado / *Partial Translations* под таблетки).
  3. Перейти на целевые таблетки (Quantity / Rarity / Monster Effectiveness / +Abysses).

### Этап 4. Эндгейм-джусинг (High Investment)
- **Цель:** Максимизация Divine/час на готовом билде.
- **Топ-стратегии `0.5.5`:**
  - **Delirium + Breach (City / усиленные биомы):** наивысший потолок дохода, но жёсткие требования к DPS и выживаемости; дорогие таблетки (Monster Effectiveness + Rare monsters on Breach stabilization) и высоко-RARITY Waystones.
  - **Abyss Citadel / Heart of the Well + Juice Tablets:** высокий пол + джекпот-дропы.
  - **Специализированный Ritual / Atziri's Vault (Orb of Sacrifice):** для билдов под боссов/детерминированный дроп.

---

## 4. Что положить в `shared/endgameProgression.json` (B3)

Каждая запись следует стандарту `STANDARDS.md`:
```json
{
  "id": "stage-1-waystone-sustain",
  "stage": 1,
  "tierRange": "T1-T5",
  "name": "Waystone Sustain & Core Atlas",
  "titleRu": "Вход в Атлас и сустейн T1–T5",
  "goalRu": "Дойти до T6+ без простоя на картах",
  "actionsRu": [
    "Беги босса карты (boss-rush), не трать время на полную зачистку",
    "Скупай недостающие тиры у Doryani и объединяй 3-в-1 на Reforging Bench",
    "Бери первые Nexus of Corruption и Fortress Towers ради очков Атласа"
  ],
  "atlasFocus": ["Pathkeepers", "Atop the World", "Mighty Prey"],
  "recommendedStrategies": ["abyssal-boxes", "ritual-tribute"],
  "checklist": [
    { "id": "res-cap", "labelRu": "Кап резистов 75/75/75 (Chaos ≥ 0%)", "enTerm": "Elemental Resistances 75%" }
  ],
  "source": "https://maxroll.gg/poe2",
  "patch": "0.5.5",
  "verifiedAt": "2026-12-06"
}
```

## 5. Источники (проверено 2026-12-06)
- Path of Exile 2 Patch Notes (0.5.0, 0.5.2): https://www.pathofexile.com/
- PoE2DB (0.5.4 Runes of Aldur, Atlas Passives & Bosses): https://poe2db.tw/
- Maxroll PoE 2 Atlas Progression & Endgame Guides: https://maxroll.gg/poe2
- Mobalytics PoE 2 Atlas Trees & Farming Guides (Fubgun, Asmodeus, Scorpius): https://mobalytics.gg/poe-2
- Fextralife PoE 2 0.5.5 Patch & Atlas Overview: https://fextralife.com/
- TimeSaver PoE 2 Farming Mechanics Overview: https://timesaver.gg/
