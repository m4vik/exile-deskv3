import type {LevelingStage} from './iceNovaLeveling.ts';

// GuyThatDies, "[0.5.5] Glacial Cascade Monk Levelling", variants Level 1-14 / 15-28 / 58 (mobalytics, checked 2026-12-05).
export const monkGuideUrl = 'https://mobalytics.gg/poe-2/builds/hollow-palm-levelling';
export const monkBuildFilename = 'ExileDesk_GlacialCascade_Monk_0.5.5.build';

export const monkStages: LevelingStage[] = [
  {
    title: 'Акт 1 · ур. 1–14',
    act: 'act1',
    summary: 'Frozen Locus → Glacial Cascade по нему с 3-го уровня. С 10-го Herald of Ice сильно ускоряет зачистку.',
    actions: [
      'Камень от Renly — в Glacial Cascade, камень ур. 1 в Clearfell — в Frost Bomb. До 6-го уровня тяжело, дальше легче.',
      'Mud Burrow: камень ур. 2 → Frozen Locus, за The Devourer → Concentrated Area в Glacial Cascade. Areagne в Grelwood → Cold Attunement в Glacial Cascade.',
      'Камни ур. 2–3 из The Red Vale и за The Rust King — апгрейд Glacial Cascade. Lachlann (ур. 3) — апгрейд Frost Bomb, Crowbell (ур. 3) — Pounce.',
      'Tomb of the Consort, Haunted Treasure → Ice Bite I в Frozen Locus. The Executioner → Cold Attunement в Frozen Locus.',
      'После King in the Mists (+30 Spirit), с 10-го уровня: Herald of Ice + Cold Attunement.',
      'Leitis (ур. 5) — апгрейд Glacial Cascade. Лиговая механика на The Manor Ramparts (ур. 5) — Tempest Flurry + Lightning Attunement. Виселица → Shock в Tempest Flurry (с 14-го).',
      'Оружие или фокус: % физ. урона / добавленный урон > +уровни умений. После Hollow Palm Technique оружие снимаешь.',
    ],
    tree: '17 узлов: через attack speed к Hollow Palm Technique, затем к Concussive Attack. Все узлы — в .build, планер подсвечивает их с 1-го уровня.',
  },
  {
    title: 'Акт 2 · ур. 15–28',
    act: 'act2',
    summary: 'Tempest Flurry — во втором наборе оружия. Босс: Freezing Mark → шок → заморозка → Glacial Cascade.',
    actions: [
      'Vastiri Outskirts, Raided Camp → Elemental Armament II в Herald of Ice.',
      'Mastodon Badlands → Elemental Armament II в Glacial Cascade. Первый Lesser Jeweller’s Orb (Buried Shrines) — в Glacial Cascade под этот саппорт.',
      'Buried Shrines → Potent Exposure в Frost Bomb.',
      'Добавь Freezing Mark. Tempest Flurry с Shock и Lightning Attunement держи в наборе оружия II.',
      'На боссе: Freezing Mark, шок через Tempest Flurry, заморозка через Frozen Locus (взрывай его Glacial Cascade), затем Glacial Cascade по замороженной цели — она поглощает заморозку.',
      'Апгрейды камней: Glacial Cascade > Frozen Locus > Tempest Flurry > Freezing Mark. Саппорты: 10 STR, 10 DEX, 30 INT.',
    ],
    tree: 'С 15-го планер переключается на дерево акта 2: INT и холод в основном дереве, атаки/область — в наборе I, молния и шок — в наборе II. Восхождение после Sekhemas: Invoker → I am the Thunder… или Martial Artist → Mountain Teachings.',
  },
  {
    title: 'Акты 3–4 и интерлюдии',
    act: 'act3',
    summary: 'Связки те же, по мере сокетов добирай финальные саппорты (в гайде — версия на ур. 58).',
    actions: [
      'Glacial Cascade: Concentrated Area, Cold Attunement, Elemental Armament II, Elemental Focus.',
      'Frozen Locus: Ice Bite II, Elemental Armament II, Freeze. Cold Attunement отсюда уходит.',
      'Tempest Flurry (набор II): Shock, Lightning Attunement, Rapid Attacks II.',
      'Herald of Ice: Cold Attunement, Elemental Armament II, Magnified Area II. Frost Bomb: Potent Exposure. Pounce — для передвижения.',
      'С 31-го: Hand of Chayula с Freezing Mark и Elemental Weakness. Он есть в .build, но GGG пишет, что мета-камни планер пока не поддерживает — если не появится, вставь вручную.',
      'Саппорты финала: 15 STR, 15 DEX, 40 INT. Перчатки и амулет: +уровни умений; кольца: добавленный урон; ботинки: скорость; Rawhide Belt. Билд очень хрупкий — держи сопротивления и жизнь.',
    ],
    tree: 'С 29-го планер показывает финальное дерево гайда (ур. 58): уклонение/ЭЩ, DEX и стихийный урон в основном дереве, атаки — в наборе I, шок и молния — в наборе II.',
  },
];
