export const craftCategories = [
  {id: 'weapons', label: 'Оружие', icon: 'Obliterator Bow'},
  {id: 'amulets', label: 'Амулеты', icon: 'Solar Amulet'},
  {id: 'rings', label: 'Кольца', icon: 'Gold Ring'},
  {id: 'boots', label: 'Ботинки', icon: 'Daggerfoot Shoes'},
  {id: 'gloves', label: 'Перчатки', icon: 'War Wraps'},
  {id: 'helmets', label: 'Шлемы', icon: 'Sorcerous Tiara'},
  {id: 'jewels', label: 'Самоцветы', icon: 'Sapphire'},
  {id: 'tablets', label: 'Таблетки', icon: 'Breach Tablet'},
  {id: 'putrefaction', label: 'Putrefaction', icon: 'Omen of Putrefaction'},
] as const;

export type CraftCategory = typeof craftCategories[number]['id'];
export type ReadyStep = {item: string; text: string; mod: string; extra?: string[]};
export type ReadyRecipe = {
  category: CraftCategory;
  title: string;
  base: string;
  requirement: string;
  baseRarity?: 'normal' | 'magic' | 'rare';
  minItemLevel?: number;
  maxItemLevel?: number;
  steps: ReadyStep[];
};

const step = (item: string, mod: string, text: string, ...extra: string[]): ReadyStep => ({item, mod, text, extra});
function recipe(category: CraftCategory, title: string, base: string, requirement: string, steps: ReadyStep[],
  settings: Pick<ReadyRecipe, 'baseRarity' | 'minItemLevel' | 'maxItemLevel'> = {}): ReadyRecipe {
  return {category, title, base, requirement, steps: [step(base, 'Заготовка', requirement), ...steps], ...settings};
}

const dextral = 'Omen of Dextral Exaltation';
const sinistral = 'Omen of Sinistral Exaltation';
const dextralNecromancy = 'Omen of Dextral Necromancy';
const sinistralNecromancy = 'Omen of Sinistral Necromancy';
const echoes = 'Omen of Abyssal Echoes';
const light = 'Omen of Light';
const exaltation = 'Omen of Greater Exaltation';
const catalysing = 'Omen of Catalysing Exaltation';
const annul = 'Orb of Annulment';

function putrefaction(base: string, title: string, prefixes: string, suffixes: string) {
  return recipe('putrefaction', title, base, 'Rare · без Corrupted и без Desecrated-модов. Подготовь гнёзда и качество перед осквернением.', [
    step("Armourer's Scrap", 'Качество 20% и нужные гнёзда', 'Доведи качество и добавь гнёзда на чистой базе. Усилители вставляй после оценки модов.', "Artificer's Orb"),
    step('Preserved Rib', 'Corrupted · Unrevealed Desecrated Modifiers', 'Активируй Putrefaction и примени Rib. Крафт заменяет прежние моды и оскверняет предмет.', 'Omen of Putrefaction'),
    step(base, prefixes, 'В Well of Souls открой свойства по одному. В первую очередь собери подходящие префиксы под эту базу.'),
    step(base, suffixes, 'Добери суффиксы под билд и проверь итоговые показатели перед установкой усилителей.'),
  ], {baseRarity: 'rare', minItemLevel: 82});
}

// Adapted from the MultiTool guide library. Presets describe goals and decision points for 0.5.5.
export const extraCraftRecipes: ReadyRecipe[] = [
  recipe('weapons', 'Физический арбалет для гранат', 'Siege Crossbow', 'Rare · ilvl 82+ · fractured % Physical Damage', [
    step('Chaos Orb', 'Adds # to # Physical Damage', 'Найди высокий плоский физический префикс рядом с фрактурой.'),
    step('Perfect Exalted Orb', 'Третий физический префикс', 'Ограничь добавление префиксом. Оцени, оправдано ли продолжение с выпавшим третьим модом.', sinistral),
    step('Greater Exalted Orb', 'Подготовленные суффиксы', 'Оставь место под Desecration. Подготовь заменяемые суффиксы и гнездо для Astrid, если идёшь в ветку с двумя crafted mods.', exaltation, "Astrid's Creativity"),
    step('Perfect Essence of Battle', 'Уровни Attack Skills и Ballista', 'Перед Essence и Alloy проверь, какие суффиксы могут быть удалены. Для целевых скиллов используй подходящий Alloy.', "The Runebinder's Alloy", 'Omen of Dextral Crystallisation'),
    step('Preserved Jawbone', 'Grenades Explode a second time', 'Направь Desecration в открытый суффикс и ищи гранатный мод в пуле Amanamu.', 'Omen of the Liege', dextralNecromancy),
  ], {baseRarity: 'rare', minItemLevel: 82}),
  recipe('weapons', 'Quarterstaff на физический DPS', 'Razor Quarterstaff', 'Rare · ilvl 82+ · fractured Physical Damage', [
    step(annul, 'Освободить места под физические префиксы', 'Убирай лишнее по стороне. До дорогих сфер проверь качество и гнёзда.'),
    step('Perfect Exalted Orb', 'Flat Physical / Hybrid Physical', 'На свободном префиксе добавляй физические моды. Оцени итоговый pDPS до вложений в суффиксы.', sinistral),
    step('Exalted Orb', 'Attack Speed / Critical Hit Chance', 'Добавляй суффиксы, сохраняя один слот, если планируется Desecration.', dextral),
    step('Preserved Jawbone', 'Полезный Desecrated-суффикс', 'Открой варианты в Well of Souls. Для повторной попытки удаляй только Desecrated-мод, если цена оправдана.', dextralNecromancy, echoes, light, annul),
  ], {baseRarity: 'rare', minItemLevel: 82}),
  recipe('weapons', 'Копьё на скорость атаки', 'Soaring Spear', 'Rare · ilvl 80+ · заготовка для фрактуры Attack Speed или множителя Speed', [
    step('Fracturing Orb', 'T1 Attack Speed или Speed Modifier Magnitudes', 'Подготовь подходящий мод и оцени риск фрактуры. Можно начать с уже готовой фрактуры.', 'Chaos Orb', 'Divine Orb'),
    step("Astrid's Creativity", 'Подготовка нескольких crafted mods', 'Проверь лимит crafted-модов и сокеты, прежде чем заменять суффикс. Исходный гайд использует модификатор Creativity.'),
    step('Preserved Jawbone', 'T1 increased Attack Speed', 'Ищи Speed в открытом суффиксе. Если целевой Speed уже зафрактурен, выбери другой совместимый суффикс.', dextralNecromancy, echoes),
    step('Sovereign Alloy', 'Эффект усилителей и Speed', 'Проверь предпросмотр каждого Alloy и сторону удаляемого мода. Заверши скоростным усилителем и нужными значениями.', 'Celestial Alloy', 'Divine Orb'),
  ], {baseRarity: 'rare', minItemLevel: 80}),
  recipe('weapons', 'Талисман на скорость и крит', 'Alpha Talisman', 'Magic · полезный исходный физический мод', [
    step('Greater Essence of Seeking', 'Critical Hit Chance', 'Сделай талисман редким эссенцией. Оставь место под суффикс, если идёшь за Attack Speed.'),
    step('Preserved Jawbone', 'Attack Speed', 'Десейкрейт в суффикс. Выбирай только совместимый мод из доступных в Well of Souls.', dextralNecromancy, echoes),
    step('Perfect Exalted Orb', 'Физический урон / крит', 'Заполни оставшиеся аффиксы. При двух свободных местах можно применить Omen of Greater Exaltation.', exaltation),
    step("Blacksmith's Whetstone", 'Качество и финальные роллы', 'Проверь DPS и скорость до дорогого финиша.', 'Divine Orb'),
  ], {baseRarity: 'magic'}),
  recipe('weapons', 'Бюджетный жезл +5 Lightning', 'Attuned Wand', 'Magic · ищи +5 Lightning Spell Skills и свободный суффикс', [
    step('Greater Essence of Seeking', 'Critical Hit Chance', 'Подними редкость до Rare и добавь крит. Сохрани ключевой суффикс уровней.'),
    step("Astrid's Creativity", 'Подготовка crafted mods', 'Используй совместимый сокет, если планируется больше одного crafted-мода.'),
    step('Transcendent Alloy', 'Подходящий мод по предпросмотру', 'При наличии заменяемого префикса проверь Crystallisation и эффекты Alloy на этой базе.', 'Omen of Sinistral Crystallisation'),
    step('Preserved Jawbone', 'Дополнительный урон или полезный префикс', 'Раскрой Desecration. Сравни стоимость доработки и текущий вариант.', sinistralNecromancy, echoes),
  ], {baseRarity: 'magic'}),
  recipe('weapons', 'Жезл с фрактурой и Gain as Extra', 'Attuned Wand', 'Rare · нужная фрактура уровней или другого ключевого модификатора', [
    step('Chaos Orb', 'T1/T2 Critical Hit Chance for Spells', 'Подбери крит рядом с закреплённой фрактурой. Сначала проверь, какие типы урона может роллить база.'),
    step('Transcendent Alloy', 'Полезный crafted-префикс', 'Работай через заменяемый префикс. До применения проверь эффект Alloy и лимит crafted-свойств.', 'Omen of Sinistral Crystallisation'),
    step('Celestial Alloy', 'Gain Damage as Extra', 'Подбирай усиление через доступный пул этой базы, не выходя за свободные слоты.'),
    step('Preserved Jawbone', 'Последний подходящий префикс', 'Направь последний Desecration, открой в Well of Souls и остановись на полезном моде.', sinistralNecromancy, echoes),
  ], {baseRarity: 'rare'}),
  recipe('amulets', 'Стартовый +2 с Spirit или Rarity', 'Solar Amulet', 'Magic · +2 к нужной группе умений', [
    step('Greater Essence of Opulence', 'Suffix · (15–18)% increased Rarity of Items found', 'Улучши базу до Rare. Если нужно заполнить свободный слот магической базы, сделай это до эссенции.'),
    step('Preserved Collarbone', 'Spirit / Life / Energy Shield', 'Используй свободный префикс под Desecration.', sinistralNecromancy),
    step('Greater Exalted Orb', 'Сопротивления и полезные суффиксы', 'Добавь недостающие аффиксы, оставив доступный Desecrated-слот; открой результат в Well of Souls.', exaltation),
  ], {baseRarity: 'magic'}),
  recipe('amulets', 'Фрактура +3 к умениям', 'Gold Amulet', 'Magic · +3 к нужной группе умений', [
    step('Greater Essence of Opulence', 'Раритет и high-tier Rarity', 'Сделай предмет редким. До фрактуры проверь ценность исходного +3.'),
    step('Preserved Collarbone', 'Префикс Desecration', 'Добавь Desecrated-префикс. Такой мод не является целью фрактуры.', sinistralNecromancy),
    step('Fracturing Orb', 'Фрактура +3 к умениям', 'Проверь требования сферы и число обычных модов. Продолжай эту ветку только при фрактуре нужного +3.'),
  ], {baseRarity: 'magic'}),
  recipe('amulets', 'Absent Amulet · Cast on Crit', 'Absent Amulet', 'Rare · ilvl 75–78 · ищи fractured Spirit и нужный вариант Cast on Critical', [
    step('Chaos Orb', '+3 to Level of all Spell Skills', 'Купи фрактуру Spirit или подготовь её отдельно. Ролль +3 к заклинаниям; другие группы подходят для отдельных билдов.'),
    step('Exalted Orb', 'Cast Speed', 'Нанеси качество под Speed. Используй суффиксный Omen и Catalysing Exaltation при доступном слоте.', dextral, catalysing),
    step('Preserved Collarbone', 'Energy Shield / Rarity', 'Используй свободный префикс. Если результат не подходит, сравни стоимость повторной попытки через Omen of Light.', sinistralNecromancy, echoes, light, annul),
    step('Perfect Flux', 'Уровень встроенного Cast on Critical', 'Проверь совместимость Flux и доступный уровень встроенного навыка. Заверши роллами и зачарованием.', 'Divine Orb'),
  ], {baseRarity: 'rare', minItemLevel: 75, maxItemLevel: 78}),
  recipe('amulets', 'Мили-амулет +4 / +5 · финиш', 'Solar Amulet', 'Rare · заготовка с высоким уровнем Melee Skills и полезными исходными модами', [
    step('Exalted Orb', 'Подготовленный префикс', 'При необходимости добавь заменяемый префикс, сохранив уровни Melee Skills.', sinistral),
    step('Perfect Essence of Enhancement', 'Global Defences', 'Проверь сторону заменяемого аффикса. Подними подходящее качество под шкалирование Attack-мода.'),
    step('Preserved Collarbone', 'Защита от нагрудника или другой нужный мод', 'Открой Desecration после подготовки остальных аффиксов.', echoes),
    step('Divine Orb', 'Финальные роллы и зачарование', 'Проверь итоговый уровень на предмете после качества. Затем выбери пассивку в разделе «Зачарование».'),
  ], {baseRarity: 'rare'}),
  recipe('amulets', 'Spirit и высокие сопротивления', 'Solar Amulet', 'Rare · высокий Spirit или другой ценный префикс', [
    step('Exalted Orb', 'Заменяемый суффикс', 'Добавь суффикс, который сможешь заменить в следующем шаге.', dextral),
    step('Perfect Essence of Enhancement', 'Increased Global Defences', 'Проверь сторону удаления перед применением.', 'Omen of Dextral Crystallisation'),
    step('Perfect Exalted Orb', 'Высокие Resistance', 'Нанеси качество на Fire или Lightning и добавляй суффиксы со свободными слотами.', dextral, catalysing),
    step('Preserved Collarbone', 'Полезный последний аффикс', 'Используй Desecration со свободным слотом и оцени варианты в Well of Souls.', echoes),
  ], {baseRarity: 'rare'}),
  recipe('rings', 'Breach Ring · плоский холод', 'Breach Ring', 'Magic · плоский урон огнём или молнией к атакам и свободный префикс после Rare', [
    step('Greater Essence of Opulence', 'Rarity рядом с исходным уроном', 'Подними редкость кольца и проверь свободное место под добавление холодного префикса.'),
    step("Tul's Catalyst", 'Cold quality', 'Нанеси качество под Cold. Catalysing Exaltation расходует качество на одно добавление.', catalysing),
    step('Exalted Orb', 'Adds # to # Cold Damage to Attacks', 'Используй Exalt при свободном префиксе. При плохом попадании оцени цену новой заготовки.'),
    step('Preserved Collarbone', 'Полезный третий префикс', 'Рассмотри Desecration только после удачного попадания в холод и при свободном префиксе.', sinistralNecromancy),
  ], {baseRarity: 'magic'}),
  recipe('rings', 'Кольцо для Mana Stacking', 'Gold Ring', 'Rare · высокий flat Mana и заменяемый префикс', [
    step('Chaos Orb', '+# to maximum Mana', 'Начни с сильного flat Mana и целевых сопротивлений. Заготовку с готовым Mana можно отобрать на Trade.'),
    step('Perfect Essence of the Mind', '4–6% increased maximum Mana', 'Эссенция заменяет мод. Проверь список возможных удалений перед применением.', 'Omen of Sinistral Crystallisation'),
    step('Exalted Orb', 'Intelligence / сопротивления', 'При свободных суффиксах добавь нужные свойства. Уже хорошее кольцо можно завершить на этом шаге.', dextral),
  ], {baseRarity: 'rare'}),
  recipe('boots', 'Ботинки с 35% Movement Speed', 'Daggerfoot Shoes', 'Rare · ilvl 82+ · лучше сразу с фрактурой 35% Movement Speed', [
    step('Chaos Orb', 'Deflection или сопротивления', 'Подбери вторую полезную линию на базе с фрактурой.'),
    step('Greater Exalted Orb', 'Высокое сопротивление', 'Добавь суффикс с направленным Omen, если есть свободный слот.', dextral),
    step('Preserved Rib', 'Высокий Evasion / Energy Shield', 'Открой префикс через Desecration после подготовки остальных роллов.', sinistralNecromancy, echoes),
    step("Armourer's Scrap", 'Качество и гнёзда', 'Доведи защиту и гнёзда. Не вкладывайся в дорогие усилители до оценки готового предмета.', "Artificer's Orb"),
  ], {baseRarity: 'rare', minItemLevel: 82}),
  recipe('boots', 'Energy Shield ботинки со Spirit', 'Daggerfoot Shoes', 'Rare · ilvl 82+ · фрактура плоского ES или высокий исходный ES для фрактуры', [
    step('Fracturing Orb', 'Высокий flat Energy Shield', 'Если фрактуры ещё нет, подбери высокий ES и оцени риск. После неудачной фрактуры проверь, пригодна ли база.'),
    step('Chaos Orb', 'Высокие сопротивления', 'На удачной фрактуре набери полезные суффиксы. Оставь место под скорость.'),
    step('Mystic Alloy', '10–15 Spirit', 'Примени Alloy через заменяемый суффикс. Изучи предпросмотр и проверь Omen, чтобы не потерять полезный префикс.', 'Omen of Dextral Crystallisation'),
    step('Perfect Exalted Orb', 'Movement Speed и второй ES-префикс', 'Работай с оставшимися префиксами. Проверь итоговые ES и скорость.', sinistral),
    step("Armourer's Scrap", 'Качество и гнёзда', 'Оцени итоговые ES и скорость, затем добавь усилители.'),
  ], {baseRarity: 'rare', minItemLevel: 82}),
  recipe('gloves', 'Deadeye · +2 Projectile Skills', 'War Wraps', 'Normal · ilvl 82+ · подходящие Evasion/ES перчатки и гнездо для Kolr’s Hunt', [
    step("Kolr's Hunt", 'Projectile-моды на перчатках', 'Проверь эффект усилителя на выбранной базе и вставь его до прокрутки.'),
    step('Orb of Transmutation', '+2 to Level of all Projectile Skills', 'Прокрути обычную и магическую заготовку подходящими операциями. Подтверди, что нужная линия есть в пуле.', 'Orb of Augmentation'),
    step('Regal Orb', 'Rare с сохранением Projectile Skills', 'Переведи удачную Magic-базу в Rare. Добавляй полезные суффиксы или переходи к Desecration при свободном слоте.', dextral, 'Exalted Orb'),
    step('Preserved Rib', 'Скорость, крит или другой нужный Desecrated-суффикс', 'Используй материал для брони, направь Desecration и открой варианты в Well of Souls.', dextralNecromancy, echoes),
  ], {baseRarity: 'normal', minItemLevel: 82}),
  recipe('gloves', 'Перчатки · критический урон', 'Baroque Gloves', 'Rare · ilvl 82+ · защитная база с полезным исходным модом', [
    step('Chaos Orb', 'Защитный префикс и сопротивления', 'Подготовь перчатки с хорошими базовыми модами и одним заменяемым аффиксом.'),
    step('Essence of Hysteria', '25–29% increased Critical Damage Bonus', 'Hysteria заменяет мод. Перед применением проверь сторону удаления и не жертвуй ценной линией.', 'Omen of Sinistral Crystallisation'),
    step('Exalted Orb', 'Сопротивление или атакующий мод', 'Если остались свободные места, добавь свойства и сравни с другими перчатками под билд.'),
    step("Armourer's Scrap", 'Качество и гнёзда', 'Добавь качество и подходящие усилители после оценки готовых модов.', "Artificer's Orb"),
  ], {baseRarity: 'rare', minItemLevel: 82}),
  recipe('helmets', 'Шлем с ES и редкостью', 'Ancestral Tiara', 'Magic · ilvl 82+ · один сильный префикс Energy Shield', [
    step('Greater Essence of Opulence', 'Suffix · (15–18)% increased Rarity of Items found', 'Сделай заготовку Rare, сохраняя стартовый Energy Shield.'),
    step('Perfect Exalted Orb', 'Energy Shield / Mana', 'Проверь оставшийся префикс перед применением направленного Omen.', sinistral),
    step('Preserved Rib', 'Второй сильный защитный префикс', 'Используй только при оставшемся префиксе. Если его нет, закончи на текущем результате или оцени другую заготовку.', sinistralNecromancy, echoes),
    step("Armourer's Scrap", 'Качество и защита', 'Сравни готовые значения ES с шлемами на Trade.'),
  ], {baseRarity: 'magic', minItemLevel: 82}),
  recipe('jewels', 'Sapphire · 5 модов Energy Shield', 'Sapphire', 'Rare · два нужных префикса ES, 4 мода, без Corrupted', [
    step('Potent Liquid Contempt', '+1 Prefix Modifier allowed', 'Нужен дополнительный префикс. Если жидкость дала суффиксный лимит, остановись и проверь состояние.'),
    step('Preserved Cranium', 'Третий ES-префикс', 'Направь Desecration в префикс и открой варианты. Удачный третий префикс важно оставить перед удалением расширения.', sinistralNecromancy, echoes, light, annul),
    step(annul, 'Сохранить три целевых префикса', 'Удаляй лишние суффиксы по одному. Перед повторными Exalt/Chaos проверь число модификаторов и лимиты.', 'Omen of Dextral Annulment', 'Exalted Orb'),
    step('Potent Liquid Ferocity', 'Increased Effect of Prefix Modifiers', 'Сверь текст результата на Sapphire. После замены проверь, какой суффикс остался.'),
  ], {baseRarity: 'rare'}),
  recipe('jewels', 'Diamond · ES и атакующие свойства', 'Diamond', 'Rare · два полезных префикса, желательно фрактура ключевого ES-мода', [
    step('Fracturing Orb', 'Ключевой Energy Shield', 'Заранее выбери мод, вокруг которого строится самоцвет. У Diamond шире пул; выгодную фрактуру можно купить.'),
    step('Potent Liquid Contempt', '+1 Prefix Modifier allowed', 'Подготовь полный самоцвет и продолжай только с расширением префиксов.'),
    step('Preserved Cranium', 'ES + подходящий гибридный префикс', 'Используй направленный Desecration и оцени варианты в Well of Souls.', sinistralNecromancy, echoes),
    step('Potent Liquid Ferocity', 'Усиление префиксов', 'Перед применением проверь эффект именно на Diamond и какие модификаторы рискуют быть заменены.'),
  ], {baseRarity: 'rare'}),
  recipe('jewels', 'Emerald · три критовых суффикса', 'Emerald', 'Rare · fractured Critical Damage Bonus и полезный второй суффикс', [
    step('Chaos Orb', 'Critical Hit Chance или Attack Speed', 'Подбери второй суффикс на базе с фрактурой. Заполни оставшиеся обычные места перед жидкостью.', 'Exalted Orb'),
    step('Potent Liquid Contempt', '+1 Suffix Modifier allowed', 'Продолжай после расширения суффиксов. Если попался лимит префиксов, проверь, сохранился ли исходный хороший мод.'),
    step('Preserved Cranium', 'Третий сильный суффикс', 'Открой Desecration нужной стороны. Повторяй только если стоимость оправдана и плохой Desecrated-мод можно безопасно снять.', dextralNecromancy, echoes, light, annul),
    step(annul, 'Снять вспомогательное расширение', 'При записи трёх нужных суффиксов удаляй заменяемый префикс направленным Annul; проверь все возможные цели.', 'Omen of Sinistral Annulment'),
  ], {baseRarity: 'rare'}),
  recipe('jewels', 'Time-Lost · третий суффикс и радиус', 'Time-Lost Sapphire', 'Rare · 4 мода, два нужных суффикса, без Corrupted и Desecrated', [
    step('Ancient Potent Liquid Contempt', '+1 Suffix Modifier allowed', 'Используй Ancient-версию для Time-Lost. При расширении префиксов проверь новую заготовку.'),
    step('Preserved Cranium', 'Cast Speed / Critical Damage Bonus', 'Раскрой третий суффикс. При плохом исходе удали Desecrated-мод и повтори цикл при наличии бюджета.', dextralNecromancy, echoes, light, annul),
    step(annul, 'Оставить хорошие суффиксы', 'Убирай лишний префикс направленным Annulment. Проверяй число модов до каждой следующей операции.', 'Omen of Sinistral Annulment'),
    step('Ancient Potent Liquid Melancholy', 'Upgrades Radius to Very Large', 'Проверь, подходит ли итоговый радиус выбранному сокету дерева, и прочитай возможную замену мода.'),
  ], {baseRarity: 'rare'}),
  recipe('tablets', 'Breach · дополнительные редкие монстры', 'Breach Tablet', 'Rare · 10 использований, без Corrupted', [
    step('Chaos Orb', 'Unstable Breaches spawn additional Rare Monsters when Stabilised', 'Ролль нужный суффикс на недорогих заготовках. Заранее поставь лимит Chaos на одну таблетку.'),
    step('Chaos Orb', 'Tablet Effectiveness / Monster Rarity / Pack Size', 'Сохраняй хорошие комбинации. Каждая следующая замена может убрать уже найденный ключевой мод.'),
    step('Divine Orb', 'Верхнее значение дополнительного количества монстров', 'Только на готовой паре полезных модов сравни цену верхнего ролла с текущим.'),
  ], {baseRarity: 'rare'}),
  recipe('tablets', 'Abyss · Rare Monsters и Effectiveness', 'Abyss Tablet', 'Rare · 10 использований, без Corrupted', [
    step('Chaos Orb', 'Additional Rare Monsters are spawned from Abysses in Map', 'Ищи суффикс редких монстров на доступной таблетке.'),
    step('Chaos Orb', 'Abyssal Effectiveness / дополнительная Abyss', 'Проверяй связку с полезной второй линией. Если основной мод выпал, а второй достаточный, оставь таблетку или крути другую.'),
    step('Divine Orb', 'Высокий числовой ролл', 'Проверь разброс конкретного мода и цену. Для Trade можно собрать точный запрос в «Атлас / Trade».'),
  ], {baseRarity: 'rare'}),
  putrefaction('Daggerfoot Shoes', 'Putrefaction · ботинки', 'Movement Speed и защитные префиксы', 'Deflection, сопротивления или нужные атрибуты'),
  putrefaction('Silk Robe', 'Putrefaction · нагрудник', 'Высокий ES и Spirit под билд', 'Сопротивления или атрибуты'),
  putrefaction('War Wraps', 'Putrefaction · перчатки', 'Связка Evasion и Energy Shield', 'Сопротивления, атрибуты или offensive-мод'),
  putrefaction('Ancestral Tiara', 'Putrefaction · шлем', 'Flat Energy Shield + % ES', 'Сопротивления и полезные суффиксы'),
];

export const craftRecipes: ReadyRecipe[] = [
  {
    category: 'weapons',
    base: 'Obliterator Bow', title: 'Физический лук', requirement: 'Magic · свободный префикс и суффикс для следующих шагов',
    steps: [
      {item: 'Obliterator Bow', text: 'Подбери магическую базу с полезным исходным модом. Проверь свободные аффиксы.', mod: 'Исходный мод сохраняется при улучшении до Rare'},
      {item: 'Greater Essence of Abrasion', text: 'Улучши Magic до Rare эссенцией.', mod: 'Adds # to # Physical Damage'},
      {item: 'Preserved Jawbone', extra: ['Omen of the Sovereign', 'Omen of Dextral Necromancy'], text: 'При свободном суффиксе активируй оба Omen, примени Jawbone и проверь варианты в Well of Souls.', mod: 'Цель · (8–13)% increased Attack Speed · суффикс Ulaman'},
      {item: 'Perfect Exalted Orb', extra: ['Omen of Greater Exaltation'], text: 'Если осталось два свободных подходящих аффикса, используй Omen и Exalt. При одном свободном месте используй Exalt отдельно.', mod: 'Цели · Physical Damage, Attack Speed, Critical Hit Chance'},
    ],
  },
  {
    category: 'weapons',
    base: 'Obliterator Bow', title: 'Лук на крит', requirement: 'Magic · место для эссенции и Desecration',
    steps: [
      {item: 'Obliterator Bow', text: 'Выбери магическую базу с полезным физическим префиксом и свободным суффиксом.', mod: 'Adds # to # Physical Damage'},
      {item: 'Greater Essence of Seeking', text: 'Примени эссенцию к магическому луку. Если после этого нет места под суффикс, остановись и проверь текущие моды.', mod: '#% increased Critical Hit Chance'},
      {item: 'Preserved Jawbone', extra: ['Omen of the Sovereign', 'Omen of Dextral Necromancy'], text: 'Направь Desecration в суффикс и проверь варианты в Well of Souls.', mod: 'Цель · (8–13)% increased Attack Speed · суффикс Ulaman'},
      {item: 'Perfect Exalted Orb', text: 'При наличии свободного аффикса заверши лук Exalt. Сравни итоговый физический DPS с доступными на Trade луками.', mod: 'Случайный мод'},
    ],
  },
  {
    category: 'rings',
    base: 'Gold Ring', title: 'Кольцо с плоским уроном', requirement: 'Magic · высокий исходный урон к атакам',
    steps: [
      {item: 'Gold Ring', text: 'Выбери магическое кольцо с высоким плоским уроном огнём или молнией к атакам и свободным суффиксом.', mod: 'Adds # to # Fire or Lightning Damage to Attacks'},
      {item: 'Greater Essence of Opulence', text: 'Улучши кольцо до Rare эссенцией на редкость. Проверь, что остался свободный префикс для следующей цели.', mod: '#% increased Rarity of Items found'},
      {item: "Tul's Catalyst", extra: ['Omen of Catalysing Exaltation'], text: 'Нанеси качество холодным катализатором. Затем активируй Omen и используй Exalted Orb, чтобы повысить вес холодных модов.', mod: 'Цель · Adds # to # Cold Damage to Attacks'},
      {item: 'Exalted Orb', text: 'Оцени результат и добирай оставшиеся моды только если допустим случайный исход.', mod: 'Цели · maximum Life, elemental Resistances'},
    ],
  },
  {
    category: 'helmets',
    base: 'Sorcerous Tiara', title: 'Шлем на Energy Shield', requirement: 'Normal · item level 82+',
    baseRarity: 'normal', minItemLevel: 82,
    steps: [
      {item: 'Sorcerous Tiara', text: 'Подбери незакоррапченную белую базу ilvl 82+. У этой базы 70 Energy Shield до модов и качества.', mod: 'Energy Shield: 70'},
      {item: 'Perfect Orb of Transmutation', text: 'Сделай шлем магическим. Оставь базу с полезным ранним модом, иначе начни с другой заготовки.', mod: 'Цели · +# to maximum Energy Shield, #% increased Energy Shield'},
      {item: 'Perfect Regal Orb', text: 'Улучши подходящую магическую базу до Rare и оцени добавленный мод. При слабых ранних роллах остановись до дорогих сфер.', mod: 'Цели · Energy Shield, Mana, Intelligence или Resistances'},
      {item: 'Perfect Exalted Orb', extra: ['Omen of Greater Exaltation'], text: 'Проверь свободные аффиксы. При двух свободных местах можно использовать Omen вместе с Exalt.', mod: 'Случайные дополнительные моды'},
    ],
  },
  ...extraCraftRecipes,
];
