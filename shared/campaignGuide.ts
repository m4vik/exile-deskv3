import {zoneMatches} from './campaignZoneMatch.ts';

/**
 * Rewards and side objectives per campaign area, from PoE2DB act pages (area bosses, map
 * content and quest rewards, checked 2026-12-04). `pick` is the speedrun call:
 *  - core:   permanent power every build wants (passive points, spirit, life, resistances, ascendancy)
 *  - useful: permanent but situational; take it if it is on the way or your build needs it
 *  - skip:   items, gems and gold you also get from drops; fine to run past
 *  - auto:   handed out by the main story, you get it anyway
 */
export type RewardPick = 'core' | 'useful' | 'skip' | 'auto';
export type RewardKind = 'passive' | 'weapon-set' | 'spirit' | 'life' | 'mana' | 'resist' | 'choice' | 'ascendancy' | 'gem' | 'item' | 'side' | 'chest' | 'league';
export type CampaignReward = {
  zone: string;
  /** Optional area entered from `zone`; the reward is listed there so the detour is visible on the route. */
  detour?: string;
  kind: RewardKind;
  pick: RewardPick;
  /** What you get, short. */
  reward: string;
  /** What to do for it. */
  task: string;
  /** Why a speedrunner takes or skips it. */
  note?: string;
  /** Where this was checked. */
  source?: string;
};

/** A known route trick: a skip, an abuse or a layout tell that saves time in an area. */
export type CampaignTrick = {
  zone: string;
  /** skip: saves time by an abuse or shortcut; path: a layout tell for finding the way. */
  type: 'skip' | 'path';
  title: string;
  /** How to do it, one or two sentences. */
  how: string;
  /** Time saved, when a source states it. */
  saves?: string;
  /** What can go wrong, or that it may be patched. */
  risk?: string;
  source?: string;
};

const s = (zone: string, title: string, how: string, extra: Partial<CampaignTrick> = {}): CampaignTrick =>
  ({zone, type: 'skip', title, how, ...extra});
const t = (zone: string, title: string, how: string, extra: Partial<CampaignTrick> = {}): CampaignTrick =>
  ({zone, type: 'path', title, how, ...extra});

const G = 'https://github.com/Lailloken/Exile-UI/blob/main/data/english/%5Bleveltracker%5D%20default%20guide%202.json';
export const campaignTricks: CampaignTrick[] = [
  // Skips: Exile-UI racing guide (updated 2026-12-03 for 1.0) plus player reports.
  s('The Grim Tangle', 'Пройти корни через Уну', 'У корней призови Уну. Отойди, а когда она запоёт — вернись: корни пропускают насквозь. Если не вышло, коснись чекпоинта — он переносит за корни.', {risk: 'Тайминг с песней — со слов игроков; в гайде подтверждён вариант с чекпоинтом', source: G}),
  s('Cemetery of the Eternals', 'Ворота Лакланна: возродиться', 'Чекпоинтом вернись к вейпоинту, открой ворота и, как только они начнут открываться, нажми Esc → «Возродиться» — не ждёшь сцену.', {source: G}),
  s('The Ardura Caravan', 'Конец акта 2: перезайти', 'Дождись задания «Talk to Asala…», затем Esc → выбор персонажа и зайди снова — не идёшь к Асале пешком.', {risk: 'Если выйти раньше, задание не обновится', source: G}),
  s('Temple of Kopec', 'Портал на слове «wait»', 'После Кецули, как только Альва скажет «wait», открой портал в город — не дослушиваешь её.', {source: G}),
  s('The Excavation', 'Раскопки: возродиться', 'Когда задание сменится на «Speak to the…», нажми Esc → «Возродиться» — пропускаешь сцену и путь пешком.', {source: G}),
  s('The Khari Crossing', 'Molten Gift: возродиться', "Взяв Molten One's Gift на лестнице, нажми Esc → «Возродиться» — не идёшь обратно.", {source: G}),
  s('Chimeral Wetlands', 'Портал вместо прохода через город', 'Активируй вейпоинт и уходи порталом: из портала в городе ближе к нужному NPC, чем от вейпоинта.', {source: G}),

  t('Arastas', 'Лестница у стражи', 'Следуй за Missionari Lorandis и уничтожь щит. Проход после релога у лестницы требует подтверждения на текущем патче.', {source:'https://domistae.github.io/poe2-leveling/poe2_act4_guide.html'}),

  // Layout tells from the same guide.
  t('The Grelwood', 'Корни, грибы и река', 'Светящиеся корни ведут к вейпоинту, грибы — ко входу в The Grim Tangle, The Red Vale — вверх по реке.', {source: G}),
  t('Hunting Grounds', 'Всё вдоль края', 'Выходы в Ogham Farmlands и к Crowbell — на краю карты; вдоль края дойдёшь и до Freythorn.', {source: G}),
  t('Freythorn', 'Ритуал показывает следующий', 'Каждый пройденный ритуал указывает направление к следующему.', {source: G}),
  t('Ogham Farmlands', 'Дорога к дому Уны', 'Дорога ведёт к дому Уны с лютней, дальше любая дорога — в Ogham Village.', {source: G}),
  t('The Manor Ramparts', 'Виселица у края', 'Чекпоинт у виселицы стоит у внешнего края карты.', {source: G}),
  t('Vastiri Outskirts', 'Иди за копьями', 'Ряды воткнутых копий ведут к Bone Passage; после Rathbreaker уходи порталом.', {source: G}),
  t("Traitor's Passage", 'Гладкие стены', 'Вдоль гладких стен без украшений — к The Halani Gates; пергаменты ведут к Балбале.', {source: G}),
  t('Mastodon Badlands', 'Трещины в земле', 'Трещины ведут к Lightless Passage (вейпоинт) и The Bone Pits.', {source: G}),
  t('Keth', 'Змеи ведут к Кабале', 'Змеи ведут к арене Кабалы; The Lost City — в дальнем конце зоны.', {source: G}),
  t('The Lost City', 'V-образный мост', 'Первый коридор задаёт направление; V-образный мост у края ведёт в Buried Shrines.', {source: G}),
  t('Valley of the Titans', 'Печати в концах каньонов', 'Печать — в конце каждого из трёх каньонов; вейпоинт и реликвии в одном из них.', {source: G}),
  t('The Spires of Deshar', 'Статуя и Tor Gul', 'Чекпоинт у статуи сестёр — по Г-образному пути, арена Tor Gul — в дальнем конце.', {source: G}),
  t('Jungle Ruins', 'Вдоль канала', 'Канал ведёт к вейпоинту, змеи — ко входу в склепы; Silverfist в центре.', {source: G}),
  t('Infested Barrens', 'Спроси NPC в лагере', 'NPC у чекпоинта в лагере показывает, где Chimeral Wetlands.', {source: G}),
  t('Chimeral Wetlands', 'Журнал и края', 'Журнал в лагере открывает Temple of Chaos; вход в храм и Химера — вдоль края.', {source: G}),
  t("Jiquani's Machinarium", 'Красная линия', 'Blackjaw — в комнате у бокового края; к запертому выходу ведёт красная линия.', {source: G}),
  t('The Azak Bog', 'Где ведьма', 'Старт и вейпоинт смотрят в сторону Ignagduk.', {source: G}),
  t('Apex of Filth', 'Котёл напротив входа', 'Котёл для трёх грибов — с противоположной стороны от вейпоинта.', {source: G}),
  t('Temple of Kopec', 'Выходы в углах', 'Выходы к Кецули — в углах; проверь трещины вокруг центра.', {source: G}),
  t('Utzaal', 'Иди на боевой клич', 'Боевой клич выводит на Napuatzi; если сердце не выпало у голиафов, оно во второй половине следующей зоны.', {source: G}),
  t('Aggorat', 'Y от площади', 'Иди на голос к площади, жертвенник ищи по Y-образной схеме от неё.', {source: G}),
  t('The Black Chambers', 'Ищи следующий мост', 'Зона — лабиринты, соединённые мостами.', {source: G}),
  t('Volcanic Warrens', 'Вверх по лаве', 'Иди вверх по течению лавы.', {source: G}),
  t('Kedge Bay', 'Вдоль пляжа', "Вдоль пляжа выходишь в Journey's End.", {source: G}),
  t('Solitary Confinement', 'Вдоль берега', 'Конец зоны — вдоль кромки океана.', {source: G}),
  t('Shrike Island', 'Остров — круг', 'Зона — большой круг, иди по нему.', {source: G}),
  t('Eye of Hinekora', 'Silent Hall у края', 'Silent Hall обычно у внешнего края.', {source: G}),
  t('Heart of the Tribe', 'Не иди за чекпоинтами', 'Чекпоинты здесь ведут в тупики, к Tavakai идут мимо них.', {source: G}),
  t('Kriar Peaks', 'Совы у края', 'Проход к Etched Ravine отмечен совами у края карты.', {source: G}),
  t('Qimah', 'Комната со столпом', 'Комната с бонусом — вдоль края или у входа/выхода арены.', {source: G}),
];

const W = 'https://www.poe2wiki.net/wiki/';
const D = 'https://poe2db.tw/us/';
const RUNES = 'Runes of Aldur (лига 0.5): ';
const r = (zone: string, kind: RewardKind, pick: RewardPick, reward: string, task: string, extra: Partial<CampaignReward> = {}): CampaignReward =>
  ({zone, kind, pick, reward, task, ...extra});

export const campaignRewards: CampaignReward[] = [
  // Act 1
  r('The Riverbank', 'gem', 'auto', 'Uncut Skill Gem (Level 1)', 'Победи The Bloated Miller'),
  r('Clearfell', 'resist', 'core', '+10% to Cold Resistance', 'Убей Beira of the Rotten Pack и используй Head of the Winter Wolf', {source:D+'Clearfell', note: 'Стоит рядом с маршрутом'}),
  r('Clearfell', 'side', 'skip', 'Uncut Support Gem (Tier 1)', 'Убей The Devourer в Mud Burrow и поговори с Renly в лагере', {detour: 'Mud Burrow', note: 'Отдельная зона, только камень и золото'}),
  r('Cemetery of the Eternals', 'gem', 'auto', 'Uncut Support Gem', 'Отдай Лакланну оба ключа (Sorrow Among Stones)'),
  r('Hunting Grounds', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points', 'Убей The Crowbell', {note: 'Постоянные очки за босса'}),
  r('Hunting Grounds', 'gem', 'auto', 'Uncut Skill Gem (Level 5)', 'Задание The Trail of Corruption'),
  r('Freythorn', 'spirit', 'core', '+30 Spirit', 'Пройди ритуалы, убей The King in the Mists'),
  r('Freythorn', 'item', 'skip', 'Ruby Charm', 'Задание Ominous Altars'),
  r('Ogham Farmlands', 'passive', 'core', 'Book of Specialisation: +2 Passive Skill Points', 'Найди лютню в хижине Una и отдай ей'),
  r('The Manor Ramparts', 'gem', 'auto', 'Uncut Support Gem', 'Виселица: задание The Mad Wolf of Ogham'),
  r('Ogham Manor', 'life', 'core', '+20 to Maximum Life', 'Убей Candlemass, the Living Rite (1-й этаж)'),

  // Act 2
  r('Vastiri Outskirts', 'gem', 'auto', 'Uncut Skill Gem (Level 5), 200 золота', 'Убей Rathbreaker (Earning Passage)'),
  r('Traitor\'s Passage', 'ascendancy', 'core', 'Барья Балбалы для Испытания Сехем', 'Убей Balbala, the Traitor', {note: 'Ключ к первому возвышению'}),
  r('The Halani Gates', 'gem', 'auto', 'Uncut Skill Gem (Level 7)', 'Убей Jamanra, the Risen King'),
  r('Keth', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points + камень умения (ур. 6–7)', 'Убей Kabala, Constrictor Queen', {note: 'Очки нужны только для второго набора оружия'}),
  r('Buried Shrines', 'gem', 'auto', 'Uncut Support Gem, 400 золота', 'Убей Azarian, the Forsaken Son'),
  r('The Bone Pits', 'gem', 'auto', 'Uncut Support Gem, 400 золота', 'Убей Ekbab, Ancient Steed'),
  r('Valley of the Titans', 'choice', 'core', '+1 слот для оберега и выбор бонуса оберегам', 'Вставь медальон в алтарь', {note: 'Медальон падает в Titan Grotto'}),
  r('The Titan Grotto', 'gem', 'auto', 'Uncut Support Gem, 400 золота', 'Убей Zalmarath, the Colossus'),
  r('Deshar', 'passive', 'core', 'Book of Specialisation: +2 Passive Skill Points', 'Найди последнее письмо у брошенной рохи (Tradition\'s Toll)'),
  r('The Spires of Deshar', 'resist', 'core', '+10% to Lightning Resistance', 'Святилище Sisters of Garukhan'),
  r('Trial of the Sekhemas', 'ascendancy', 'core', 'Первое возвышение (2 очка)', 'Пройди Испытание Сехем с барьей'),
  r('The Ardura Caravan', 'side', 'skip', 'Экспедиция Ancient Arsenal', 'Skull of the Titan', {detour: 'Skull of the Titan', note: 'Лиговый контент'}),

  // Act 3
  r('Jungle Ruins', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points + Uncut Skill Gem (Level 9)', 'Убей Mighty Silverfist', {note: 'Очки нужны только для второго набора оружия'}),
  r('Infested Barrens', 'choice', 'useful', 'Venom Draught: порог оглушения, порог стихийных состояний, реген маны', 'The Venom Crypts: задание The Slithering Dead', {detour: 'The Venom Crypts', note: 'Постоянный, но небольшой бонус; зона в стороне'}),
  r('Chimeral Wetlands', 'ascendancy', 'core', 'Ультиматум для Испытания Хаоса', 'Убей Xyclucian, the Chimera', {note: 'Ключ ко второму возвышению'}),
  r('The Matlan Waterways', 'resist', 'core', '+10% to Fire Resistance', 'Jiquani\'s Machinarium: убей Blackjaw, the Remnant', {detour: 'Jiquani\'s Machinarium'}),
  r('The Azak Bog', 'spirit', 'core', '+30 Spirit', 'Убей Ignagduk, the Bog Witch'),
  r('The Azak Bog', 'item', 'skip', 'Thawing Charm', 'Задание Tribal Vengeance'),
  r('The Drowned City', 'side', 'skip', '1000 золота, Uncut Skill Gem (Level 11), Artificer\'s Orb', 'The Molten Vault: задание Treasures of Utzaal', {detour: 'The Molten Vault', note: 'Только предметы'}),
  r('Aggorat', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points', 'Кровавое жертвоприношение (Blood Sacrifice)', {note: 'Можно распределить при настройке наборов оружия'}),

  // Act 4
  r('Kingsmarch', 'passive', 'auto', 'Book of Specialisation', 'Задание Siege of Oriath в конце акта'),
  r('Isle of Kin', 'item', 'skip', 'Sulphite Potion, Uncut Skill Gem (Level 12)', 'Убей The Blind Beast'),
  r('Shrike Island', 'gem', 'auto', 'Ruby Ring, Uncut Skill Gem (Level 12)', 'Исследуй остров'),
  r('Whakapanu Island', 'choice', 'core', 'Защита на выбор: +30% брони/уклонения/ЭЩ или бонус к каждому виду защиты', 'Убей Great White One (Shark Fin)', {source: D + 'Whakapanu_Island'}),
  r('Abandoned Prison', 'choice', 'useful', '+30% к восстановлению здоровья и маны из флаконов', 'Статуя Goddess of Justice'),
  r('Abandoned Prison', 'item', 'skip', 'Amber Amulet, Uncut Skill Gem (Level 12)', 'Задание Abandoned Prison'),
  r('Eye of Hinekora', 'mana', 'useful', '+5% to Maximum Mana', 'Пройди 3 испытания, почти Navali (Pay your Respects)'),
  r('Halls of the Dead', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points', 'Убей Yama The White', {note: 'Можно распределить при настройке наборов оружия'}),
  r('Halls of the Dead', 'choice', 'core', 'Татуировка: +5 к атрибуту и +5% к сопротивлению', 'Пройди испытания Tawhoa, Tasalio или Ngamahu'),
  r('Trial of the Ancestors', 'ascendancy', 'useful', 'Tattoo of Hinekora', 'Испытание предков: поговори с Matiki после Сирены'),
  r('Ngakanu', 'item', 'skip', 'Kaom\'s Lesson', 'Задание Tribal Medicine'),
  r('Heart of the Tribe', 'gem', 'auto', 'Uncut Skill Gem (Level 13), 7500 золота', 'Убей Tavakai (Dark Mists)'),

  // Interludes
  r('Wolvenhold', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points', 'Убей Oswin, the Dread Warden', {note: 'Можно распределить при настройке наборов оружия'}),
  r('Kriar Village', 'spirit', 'core', '+40 Spirit', 'Убей Lythara, the Wayward Spear'),
  r('Howling Caves', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points', 'Убей The Abominable Yeti', {note: 'Можно распределить при настройке наборов оружия'}),
  r('Howling Caves', 'passive', 'core', 'Book of Specialisation', 'Задание Howling Winds'),
  r('The Khari Crossing', 'life', 'core', '+5% to Maximum Life', 'Molten Shrine: возьми Molten One\'s Gift'),
  r('The Khari Crossing', 'passive', 'core', 'Book of Specialisation', 'Задание Clearing the Way'),
  r('The Khari Crossing', 'weapon-set', 'core', '2 Weapon Set Passive Skill Points', 'Убей Akthi and Anundr', {note: 'Можно распределить при настройке наборов оружия'}),
  r('Qimah', 'choice', 'core', 'Столп на выбор: +5% ко всем сопротивлениям, +5 ко всем атрибутам, +3% скорости и др.', 'Активируй один из Семи столпов'),
  r('Sel Khari Sanctuary', 'choice', 'useful', 'Два желания джинна', 'Монета джинна после Elzarah, the Cobra Lord'),

  // Small guaranteed drops: chests, side bosses, map objects (poe2wiki "Points of interest", poe2db).
  r('Clearfell', 'chest', 'skip', 'Uncut Skill Gem (Level 1)', 'Открой Abandoned Stash в Mysterious Campsite', {note: 'Брошенный тайник, его охраняют Rotting Guards', source: W + 'Clearfell'}),
  r('The Grelwood', 'gem', 'skip', 'Uncut Skill Gem (Level 2)', 'Убей The Brambleghast', {note: 'Босс в кольце из колючих лоз', source: W + 'The_Grelwood'}),
  r('The Grelwood', 'gem', 'skip', 'Uncut Support Gem (Tier 1) + флаконы жизни и маны', 'Хижина ведьмы: котёл и Areagne', {note: 'Areagne нападает при выходе из хижины', source: W + 'The_Grelwood'}),
  r('The Red Vale', 'gem', 'auto', 'Uncut Skill Gem (Level 3)', 'Третий обелиск: убей The Rust King', {source: W + 'The_Red_Vale'}),
  r('The Grim Tangle', 'gem', 'auto', 'Uncut Support Gem (Tier 1)', 'Убей Ervig, the Rotten Druid', {source: W + 'The_Grim_Tangle'}),
  r('Cemetery of the Eternals', 'chest', 'skip', 'Обычное кольцо', 'Саркофаг в Ancient Ruin', {source: W + 'Cemetery_of_the_Eternals'}),
  r('Hunting Grounds', 'gem', 'useful', 'Uncut Skill Gem (Level 4)', 'Ритуальный алтарь в центре зоны', {note: 'Заодно открывает задание Ominous Altars', source: W + 'Hunting_Grounds'}),
  r('Hunting Grounds', 'gem', 'skip', 'Uncut Support Gem (Tier 1)', 'Dryadic Ritual: убей трёх Skeleton Spriggans', {source: W + 'Hunting_Grounds'}),
  r('Ogham Farmlands', 'gem', 'skip', 'Uncut Skill Gem (Level 4)', 'Crop Circle: убей Vargir the Feral Mutt', {source: W + 'Ogham_Farmlands'}),
  r('Ogham Village', 'chest', 'skip', 'Пустая руна (Blank Rune)', 'Сундук кузнеца в мастерской Ренли', {source: W + 'Ogham_Village'}),
  r('Ogham Village', 'gem', 'auto', 'Uncut Support Gem (Tier 1)', 'Убей The Executioner', {source: W + 'Ogham_Village'}),
  r('Vastiri Outskirts', 'chest', 'skip', 'Золото и редкий сундук', 'Raided Camp', {source: W + 'Vastiri_Outskirts'}),
  r('Mawdun Quarry', 'chest', 'useful', "Artificer's Orb", 'Сундук Faridun War Cache', {note: 'Сокет на броню — полезно рано', source: W + 'Mawdun_Quarry'}),
  r('Mawdun Mine', 'gem', 'auto', 'Uncut Skill Gem (Level 6)', 'Убей Rudja, Dread Engineer', {source: W + 'Mawdun_Mine'}),
  r('Keth', 'chest', 'skip', 'Магический амулет и золото', 'Редкий сундук в Abandoned Shrine', {source: W + 'Keth'}),
  r('The Lost City', 'chest', 'core', 'Uncut Spirit Gem (Level 7)', 'Golden Tomb, его охраняют Adorned Beetles', {note: 'Рядом чекпоинт; камень духа нужен почти любому билду', source: W + 'The_Lost_City'}),
  r('The Lost City', 'item', 'skip', 'Магический самоцвет', 'Galleria: убей The Ninth Treasure of Keth', {source: W + 'The_Lost_City'}),
  r('Buried Shrines', 'chest', 'skip', 'Uncut Support Gem (Tier 2)', 'Suspicious Sarcophagus', {note: 'Поднимает армию терракотовых солдат — опасно в HC', source: W + 'Buried_Shrines'}),
  r('Buried Shrines', 'item', 'useful', 'Магическое кольцо на сопротивление + малая руна', 'Elemental Offering: выбери огонь, холод или молнию', {note: 'Закрывает дыру в сопротивлениях', source: W + 'Buried_Shrines'}),
  r('Mastodon Badlands', 'chest', 'skip', 'Uncut Support Gem (Tier 2)', 'Сундук Bone Effigy (Shrine of Bones)', {source: W + 'Mastodon_Badlands'}),
  r('The Titan Grotto', 'item', 'skip', 'Случайная малая руна', "Кинжал в шее окаменевшего титана (Titan's Sword)", {source: W + 'The_Titan_Grotto'}),
  r('Deshar', 'item', 'useful', "Artificer's Orb", 'Труп The Unremembered в начале зоны', {note: 'По пути, пара секунд', source: W + 'Deshar'}),
  r('Deshar', 'item', 'skip', 'Djinn Barya', 'Watchful Twins: убей двух стервятников', {source: W + 'Deshar'}),
  r('Sandswept Marsh', 'chest', 'useful', "Lesser Jeweller's Orb", 'Сундук у Orok Campfire', {note: 'Ещё одно гнездо под поддержку', source: W + 'Sandswept_Marsh'}),
  r('Sandswept Marsh', 'gem', 'auto', 'Uncut Skill Gem (Level 9)', 'Убей Rootdredge', {source: W + 'Sandswept_Marsh'}),
  r('Chimeral Wetlands', 'chest', 'skip', 'Редкий предмет и 2 магических', 'Ravaged Camp', {note: 'Журнал там же показывает вход в Temple of Chaos', source: W + 'Chimeral_Wetlands'}),
  r('The Matlan Waterways', 'item', 'skip', 'Редкий пояс', 'Jungle Grave: позови Servi у трупа (скрытое задание My Son)', {source: W + 'The_Matlan_Waterways'}),
  r('The Azak Bog', 'choice', 'useful', '+25% to Fire Resistance и +25% редкости до выхода из зоны', 'Flameskin Ritual', {note: 'Временный бафф, помогает против Ignagduk', source: W + 'The_Azak_Bog'}),
  r('Apex of Filth', 'item', 'skip', 'Магические флаконы с качеством', 'Bubbling Respite: брось в котёл 3 гриба', {source: W + 'Apex_of_Filth'}),
  r('Utzaal', 'gem', 'auto', 'Неогранённые камни: поддержки (ур. 3) и умения (ур. 11)', 'Убей Viper Napuatzi', {source: W + 'Utzaal'}),
  r('Utzaal', 'item', 'useful', 'Идолы на 3000 / 4000 / 6000 золота', 'Peculiar Fortunes: три боковых квартала', {note: 'Продай торговцу; золото на гэмбл', source: W + 'Utzaal'}),
  r('Isle of Kin', 'gem', 'skip', 'Неогранённые камни: поддержки (ур. 4) и умения (ур. 12)', 'Beast Pen: убей Mimbok', {source: W + 'Isle_of_Kin'}),
  r('Isle of Kin', 'chest', 'skip', "Lesser Jeweller's Orb и золото", 'Сундук Fossiled Formation (Doomed Mine)', {source: W + 'Isle_of_Kin'}),
  r('Isle of Kin', 'choice', 'useful', 'Бафф: +10% скорости, +15% сопротивлений, урон молнией', 'Коснись Voltaxic Spire в центре острова', {note: 'Временный', source: W + 'Isle_of_Kin'}),
  r('Whakapanu Island', 'gem', 'skip', 'Uncut Support Gem (Tier 4)', 'Crabshell Cavern: убей Clawcrunch', {source: W + 'Whakapanu_Island'}),
  r('Singing Caverns', 'item', 'useful', 'Редкий Pearlescent Amulet', 'Beckoning Clam: возьми Humming Pearl и отдай Rog', {source: W + 'Singing_Caverns'}),
  r('Singing Caverns', 'gem', 'skip', 'Uncut Support Gem (Tier 4)', 'Egg Cave у чекпоинта', {source: W + 'Singing_Caverns'}),
  r('Abandoned Prison', 'chest', 'skip', 'Обычный strongbox', 'Тупик с чекпоинтом', {source: W + 'Abandoned_Prison'}),
  r('Arastas', 'item', 'useful', '3 Regal Orb + 3 Exalted Orb', 'Ударь в Morning Bell (центр) и Evening Bell (восток)', {note: 'Самая ценная валюта кампании', source: W + 'Arastas'}),
  r('Arastas', 'gem', 'auto', 'Uncut Skill Gem (Level 12)', 'Убей Torvian', {source: W + 'Arastas'}),
  r('Heart of the Tribe', 'chest', 'skip', 'Редкие и магические сундуки', 'Meeting House', {source: W + 'Heart_of_the_Tribe'}),
  r('Holten', 'item', 'useful', 'Greater-руны за 2046 золота', 'Soul of the Ferryman', {note: 'У чекпоинта гарантированный strongbox', source: W + 'Holten'}),
  r('Kriar Peaks', 'item', 'useful', 'Бесплатный уникальный предмет на выбор', 'Иди за совами к Elder Madox', {note: 'Один раз на персонажа', source: W + 'Kriar_Peaks'}),
  r('Ashen Forest', 'gem', 'useful', 'Uncut Skill Gem (Level 13)', 'Кликни статую рогатого змея (Ancient Monument)', {source: W + 'Ashen_Forest'}),
  r('Qimah Reservoir', 'item', 'useful', 'Случайная валюта (Regal / Exalted / Vaal)', 'Возьми Vial of Sacred Water и отнеси к 2 Sacred Well', {source: W + 'Qimah_Reservoir'}),

  // Fixed league-mechanic encounters. None gives permanent power, so they are skips on a speedrun.
  r('Clearfell Encampment', 'league', 'skip', 'Том рунных форм, 30 Verisium, Verisium Anvil', 'Помоги Farrow у лагеря и активируй Remnant (The Runeseeker)', {note: RUNES + 'открывает Runeforging, только крафт', source: W + 'The_Runeseeker_(Runes_of_Aldur,_Act_1)'}),
  r('The Grim Tangle', 'league', 'skip', 'Шаг задания Farrow', 'Decrepit Runestones: коснись камней и призови Farrow', {note: RUNES + 'задание Runeforging', source: W + 'The_Grim_Tangle'}),
  r('Hunting Grounds', 'league', 'skip', 'Шаг задания Farrow', 'Wild Runestones: коснись камней и призови Farrow', {note: RUNES + 'задание Runeforging', source: W + 'Hunting_Grounds'}),
  r('Ogham Farmlands', 'league', 'skip', 'Шаг задания Farrow', 'Bared Runestones: коснись камней и призови Farrow', {note: RUNES + 'задание Runeforging', source: W + 'Ogham_Farmlands'}),
  r('The Grelwood', 'league', 'skip', '30 Verisium + открытие Runeforging', 'Lost Catacombs: дойди до Runic Vault', {detour: 'Lost Catacombs', note: RUNES + 'отдельная зона, только крафт', source: W + 'Lost_Catacombs'}),
  r('The Azak Bog', 'league', 'skip', 'Путь в Mystic Refuge', 'Runic Inscriptions: призови Farrow', {note: RUNES + 'ведёт к Runeforging уников', source: W + 'The_Azak_Bog'}),
  r('Infested Barrens', 'league', 'skip', 'Открытие Runeforging уникальных предметов', 'Найди Mystic Refuge (задание Farrow, акт 3)', {detour: 'Mystic Refuge', note: RUNES + 'только крафт', source: W + 'Runeforging'}),
  r('Kingsmarch', 'league', 'skip', '30 Verisium, Verisium Anvil, рецепты сплавов', "Собери 4 Torn Map Piece на островах, отдай Dannig и взорви экспедицию в Plunder's Point", {detour: "Plunder's Point", note: RUNES + 'одна попытка, при смерти пропадает', source: W + 'The_Runeseeker'}),
  r('Mastodon Badlands', 'league', 'skip', 'Лут Бездны, открывает задание The Well of Souls', 'Гарантированная Бездна', {note: 'Бездна: награда случайная, нужна для desecrate-крафта', source: W + 'Mastodon_Badlands'}),
  r('Valley of the Titans', 'league', 'skip', 'Лут Бездны и эссенция', 'Гарантированные Бездна и эссенция', {note: 'Случайный лут', source: W + 'Valley_of_the_Titans'}),
  r('Infested Barrens', 'league', 'skip', 'Лут Бездны и Vaal Beacon', 'Гарантированная Бездна в The Venom Crypts', {detour: 'The Venom Crypts', note: 'Ты и так заходишь туда за ядом', source: W + 'The_Venom_Crypts'}),
];

export const pickLabels: Record<RewardPick, {short: string; long: string}> = {
  core: {short: 'Бери', long: 'Постоянная сила для любого билда'},
  useful: {short: 'По ситуации', long: 'Бери, если по пути или нужно билду'},
  skip: {short: 'Можно пропустить', long: 'Предметы и камни, которые и так упадут'},
  auto: {short: 'По сюжету', long: 'Получишь, просто проходя сюжет'},
};

export const kindIcons: Record<RewardKind, string> = {
  passive: '✦', 'weapon-set': '⚔', spirit: '◈', life: '♥', mana: '◆', resist: '◎', choice: '❖', ascendancy: '♛', gem: '◇', item: '▢', side: '↪', chest: '▣', league: '✺',
};

export function rewardsAt(zone: string) {
  return campaignRewards.filter(item => zoneMatches(zone, item.zone));
}

/** The area a step is played in: the zone entered by the previous zoned step. */
export function stepLocations(steps: readonly {zone: string}[], start = 'The Riverbank') {
  let here = start;
  return steps.map(step => {
    const current = here;
    if (step.zone) here = step.zone;
    return current;
  });
}

/** Rewards to show on each step: an area's rewards appear on the first step played there. */
export function rewardsBySteps(steps: readonly {zone: string}[], start?: string) {
  const seen = new Set<CampaignReward>();
  return stepLocations(steps, start).map(zone => rewardsAt(zone).filter(item => !seen.has(item) && !!seen.add(item)));
}

export function tricksAt(zone: string) {
  return campaignTricks.filter(item => zoneMatches(zone, item.zone));
}

/** Tricks to show on each step, on the first step played in their area. */
export function tricksBySteps(steps: readonly {zone: string}[], start?: string) {
  const seen = new Set<CampaignTrick>();
  return stepLocations(steps, start).map(zone => tricksAt(zone).filter(item => !seen.has(item) && !!seen.add(item)));
}
