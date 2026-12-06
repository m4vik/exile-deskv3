export const iceNovaGuideUrl = 'https://www.poe-vault.com/poe2/sorceress/stormweaver/ice-nova-leveling-build';
export const iceNovaTreeUrl = 'https://www.poe-vault.com/poe2/tools/passive-tree?protocol=1&uid=SPVrr1bz2Hb6';
export const iceNovaBuildFilename = 'ExileDesk_IceNova_Stormweaver_0.5.5.build';

/** One campaign stage of a leveling guide; `act` picks the drop-priority table for it. */
export type LevelingStage = {title: string; act: string; summary: string; actions: string[]; tree: string};

export const iceNovaStages: LevelingStage[] = [
  {
    title: 'Акт 1',
    act: 'act1',
    summary: 'Spark → Volcano на боссах. Contagion + Essence Drain на пачках.',
    actions: [
      'В Riverbank возьми Spark. Камень ур. 1 от Renly — в Frost Bomb. В Mysterious Campsite в Clearfell подбери камень для Contagion.',
      'Первый Uncut Skill ур. 3 — в Essence Drain, следующий ур. 3–4 — в Volcano. На пачках сначала Contagion, затем Essence Drain по той же цели.',
      'Из первых саппортов сделай Controlled Destruction для Spark, затем перенеси его в Volcano и добавь Concentrated Area. Unleash и Magnified Area I ставь в Contagion — оба пригодятся в акте 2.',
      'Во Freythorn забери +30 Spirit и вырежи Arctic Armour из Uncut Spirit ур. 4+. Pounce ур. 3 с Changeling Talisman во втором наборе — опция для передвижения. Оставь Pounce на ур. 3.',
      'После Executioner забери у NPC Uncut Skill ур. 5. С 14-го уровня можно поставить Ember Fusillade вместо Volcano уже перед Geonor. Перенеси Controlled Destruction. До 14-го оставь Volcano.',
    ],
    tree: 'Первые 14 обычных очков: Raw Power → Elemental Force → Practiced Signs. Шестой обычный узел слева от Raw Power — в STR при нехватке. Второй такой узел (№12) поможет с Volcano.',
  },
  {
    title: 'Акт 2',
    act: 'act2',
    summary: 'Ice Nova → Snap для зачистки. Orb of Storms → Frost Bomb → Ember Fusillade для боссов.',
    actions: [
      'С 14-го вырежи Ember Fusillade из Uncut Skill ур. 5, если ещё не сделал это перед Geonor. Orb of Storms можно вырезать отдельным камнем ур. 3+; прибереги следующие два ур. 5 для Snap и Ice Nova. Ice Nova можно вырезать из более дешёвого камня ур. 1+.',
      'Держи Contagion + Essence Drain, пока не готовы оба холодных камня. После перехода перенеси Unleash из Contagion в Orb of Storms, Magnified Area I — в Snap. К Orb of Storms добавь Overabundance I.',
      'Добудь второй Overabundance I для Frost Bomb. Ставь его вместе со Spell Echo из Uncut Support ур. 2: без Echo дополнительной бомбы за каст не будет. Первый Overabundance I оставь в Orb of Storms.',
      'Первые свободные слоты: Ice Nova — Ice Bite I + Rising Tempest, Freeze в третий. Ember Fusillade — Multishot II + Considered Casting, Controlled Destruction в третий. Пока нет саппортов ур. 2, оставь Controlled Destruction на Fusillade. Snap — Magnified Area I + свой Rising Tempest.',
      'Первый Lesser Jeweller’s Orb — в Ice Nova, следующий — в Ember Fusillade, если до Frost Wall ещё далеко. Mana Tempest (Uncut Skill ур. 7, персонаж ур. 22) с Efficiency I — на бурст в бою с боссом.',
      'Возьми Djinn Barya у Balbala в Traitor’s Passage или у Watchful Twins в Deshar. Пройди Sekhemas и возьми Refracted Infusion. Freezing Mark ур. 7 в Pounce — опция с 24 DEX от дерева и экипировки.',
    ],
    tree: 'После Practiced Signs иди через Potent Incantation к Empowering Infusions. Первые два очка Stormweaver — ветка Refracted Infusion.',
  },
  {
    title: 'Акт 3',
    act: 'act3',
    summary: 'Ember Fusillade → Frost Wall после второго испытания. Ice Nova взрывает стены.',
    actions: [
      'В Chimeral Wetlands забери Ultimatum у Xyclucian. После Trial of Chaos возьми Storm’s Recollection. Переходи на Frost Wall, когда есть оба узла восхождения, ур. 31+, 57 INT и Uncut Skill ур. 9+. До этого оставь Ember Fusillade.',
      'Перенеси Considered Casting из Ember Fusillade в Frost Wall и добавь Spell Cascade. Rising Tempest для Wall — после третьего слота. Перед боссом подготовь Lightning Infusions через Orb of Storms; Frost Wall со Spell Cascade расходует три за каст.',
      'Оставь Spell Echo в Frost Bomb до Secrets of the Orb. Когда возьмёшь узел, замени Echo на отдельный Spell Cascade. Overabundance I остаётся. Третий слот Frost Bomb — Cooldown Recovery I.',
      'Первый нужный апгрейд ур. 3 — Ice Bite II в Ice Nova. Затем Magnified Area II в Snap. Для игры с дистанции Astral Projection можно поставить вместо Freeze.',
      'После Ignagduk в Azak Bog проверь 60 Spirit. Тогда отключи Arctic Armour, вырежи Blasphemy (Uncut Spirit ур. 8+) и вставь Elemental Weakness. Если Spirit или камня пока нет, оставь Arctic Armour.',
      'Ищи Gelid Staff с +уровнями cold/all spell skills. Высокий ролл +3–4 к cold spells появляется с ilvl 36. Если сносит на боссах, обнови жизнь, сопротивления и фласки.',
    ],
    tree: 'От Empowering Infusions через Overexposure и Stormbreaker иди к Secrets of the Orb (обычное очко №41), затем Climate Change. Второе восхождение — Storm’s Recollection.',
  },
  {
    title: 'Акт 4',
    act: 'act4',
    summary: 'Связки остаются те же. Сначала заполни открытые сокеты, затем улучшай саппорты.',
    actions: [
      'Uncut Support ур. 4: Cooldown Recovery I → II в Frost Bomb, Efficiency I → II в Mana Tempest.',
      'Если выпадет Greater Jeweller’s Orb, первый отдай Ice Nova под Magnified Area II, следующий — Frost Wall под Deliberation.',
      'По свободным слотам: Snap → Considered Casting, Pounce → Eternal Mark. Проверь требования к атрибутам перед вырезанием.',
    ],
    tree: 'После Climate Change двигайся через Roil к Echoing Frost / Thunder / Flames и Hastening Barrier. По дороге добирай INT под уровни Ice Nova и Frost Wall.',
  },
  {
    title: 'Интерлюдии',
    act: 'interlude',
    summary: '100 Spirit после Lythara открывают вторую постоянную резервацию.',
    actions: [
      'В Kriar Village победи Lythara и используй Gemcrust Skull. При 100 Spirit добавь Siphon Elements (Uncut Spirit ур. 8+) с Clarity I. Позже добавь Harmonic Remnants II в свободный слот.',
      'На боссах заранее поставь Frost Bomb и Orb of Storms для инфузий. Дальше Frost Wall → Ice Nova, обновляй Exposure от Frost Bomb. Mana Tempest включай на бурст, пока маны хватает.',
      'До карт обнови посох, сопротивления, ботинки и фласки. Perfect Jeweller’s Orb и пятые саппорты можно оставить до карт.',
    ],
    tree: 'Дальше по дереву Exploit the Elements → Endless Blizzard → Inescapable Cold → Efficient Casting. После дополнительных испытаний возьми Constant Gale, затем Force of Will.',
  },
];
