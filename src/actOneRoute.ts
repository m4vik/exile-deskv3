import type {Step} from './native';
import zones from '../shared/campaignZones.json' with {type:'json'};

export function displayZone(code:string){
 const name=zones[code as keyof typeof zones];
 return name?name+' ('+code+')':code;
}

// Route and timing of town stops adapted from GuyThatDies' Act 1 guide.
export const actOneRoute:Step[]=[
 {name:'Добраться до лагеря',zone:'Clearfell Encampment',mini:"Kill the Bloated Miller → Skill Gem",hint:'На берегу возьми оружие и камень, победи The Bloated Miller и войди в лагерь.'},
 {name:'Выйти в Clearfell',zone:'Clearfell',mini:"Talk to Renly → Skill Gem",hint:'Забери стартовую награду и проверь оружие, фласку и ботинки у торговцев перед выходом.'},
 {name:'Добраться до Grelwood',zone:'The Grelwood',mini:"Kill Beira → +10% Cold Resistance",hint:'Победи Бейру, забери награду и ищи проход в Grelwood.'},
 {name:'Войти в Red Vale',zone:'The Red Vale',mini:"Activate waypoint • Follow the river",hint:'Возьми точку перехода в Grelwood. Река помогает найти выход к Red Vale.'},
 {name:'Вернуться к Ренли',zone:'Clearfell Encampment',mini:"Activate 3 obelisks • Kill the Rust King",hint:'В Red Vale активируй три обелиска, победи Короля Ржавчины и вернись в лагерь с квестовыми предметами.'},
 {name:'Вернуться в Grelwood',zone:'The Grelwood',mini:"Give quest items to Renly → Runed Spikes",hint:'Сдай предметы Ренли, получи шипы. Если требуется апгрейд, проверь торговца за тот же визит.'},
 {name:'Войти в Grim Tangle',zone:'The Grim Tangle',mini:"Use spikes at the Tree of Souls",hint:'Найди Дерево душ по светящимся корням и используй шипы. Оранжевые грибы помогают найти проход.'},
 {name:'Войти на кладбище',zone:'Cemetery of the Eternals',mini:"Find the cemetery exit",hint:'В Grim Tangle ищи выход в направлении, куда раскрывается зона.'},
 {name:'Собрать ключи в обеих гробницах',zone:'',mini:"Collect both tomb keys",hint:'Найди Tomb of the Consort и Mausoleum of the Praetor. Порядок свободный. После двух ключей отметь сплит вручную.'},
 {name:'Войти в Hunting Grounds',zone:'Hunting Grounds',mini:"Open the gate • Kill Lachlann",hint:'Открой ворота, победи Лакланна и продолжай через выход с кладбища.'},
 {name:'Войти во Freythorn',zone:'Freythorn',mini:"Activate waypoint",hint:'Возьми точку перехода и найди проход к Freythorn. Переход нужен для возврата после награды.'},
 {name:'Вернуться в Hunting Grounds',zone:'Hunting Grounds',mini:"Complete rituals • Kill the King in the Mists → +30 Spirit",hint:'Пройди ритуалы и победи King in the Mists, затем вернись к точке перехода.'},
 {name:'Войти на фермы Огам',zone:'Ogham Farmlands',mini:"Find the farm exit",hint:'Найди выход из Hunting Grounds к фермам.'},
 {name:'Войти в деревню Огам',zone:'Ogham Village',mini:"Pick up Una’s Lute",hint:'Подбери лютню Уны и продолжай в деревню.'},
 {name:'Сдать задания и обновить снаряжение',zone:'Clearfell Encampment',mini:"Collect Renly’s tools • Turn in lute and tools",hint:'Забери инструменты Ренли и вернись порталом. Сдай лютню и инструменты, проверь оружие и фласку перед Палачом.'},
 {name:'Вернуться в деревню Огам',zone:'Ogham Village',mini:"Take your return portal",hint:'Воспользуйся порталом обратно в деревню.'},
 {name:'Войти на укрепления',zone:'The Manor Ramparts',mini:"Kill the Executioner • Free Leitis",hint:'Победи Палача, освободи Лейтис и поговори с ней перед выходом.'},
 {name:'Войти в поместье Огам',zone:'Ogham Manor',mini:"Optional: Loot the gallows → Support Gem",hint:'На укреплениях при необходимости возьми камень поддержки у виселицы.'},
 {name:'Победить Геонора',zone:'',mini:"Optional: Kill Candlemass (floor 1) → +20 Maximum Life • Kill Count Geonor (floor 3) • Return to town · Speak to the Hooded One",hint:'Возьми бонус Кэндлмасса, если он входит в маршрут. Спустись к Геонору и отметь финиш после победы.'},
];
