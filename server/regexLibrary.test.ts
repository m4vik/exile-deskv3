import assert from 'node:assert/strict';
import test from 'node:test';
import {assignRegexShortcut, initialRegexLibrary, organizeRegexLibrary, regexCategoryForShortcut, regexCategories, removeRegexEntry, saveRegexEntry, withRegexRules} from '../shared/regexLibrary.ts';
import {testStashSearch} from '../shared/searchQuery.ts';

test('Старые пресеты переносятся без изменения regex; пользовательская версия имеет приоритет', () => {
  const query = String.raw`"!(chaining|magnifying)" "\d+%"`;
  const library = initialRegexLibrary({Arrows:'generic', Caster:'example'}, {Arrows:query});
  assert.equal(library.entries.length, 2);
  assert.equal(library.entries.find(entry => entry.title === 'Arrows')?.query, query);
  assert.deepEqual(regexCategories(library), ['Без категории', 'Готовые пресеты']);
});

test('Одиночные цифры уникальны, а ссылки на старую категорию вендоров продолжают работать', () => {
  const presets = {'Акт 1':'"movement"'};
  const old = {...initialRegexLibrary(presets,{}),menuCategory:'Готовые пресеты',categoryKeys:{'Готовые пресеты':'F9'}};
  const current = organizeRegexLibrary(old,presets);
  assert.equal(current.menuCategory,'Вендоры');
  assert.deepEqual(current.categoryKeys,{'Вендоры':'F9'});
  assert.equal(regexCategoryForShortcut(current,'regex-custom:Готовые пресеты'),'Вендоры');
  assert.equal(current.entries[0].query, old.entries[0].query);
  const hotkeys = assignRegexShortcut(assignRegexShortcut(current,'main','','3'),'category','Таблетки','4');
  assert.throws(() => assignRegexShortcut(hotkeys,'favorite',current.entries[0].id,'3'));
  const next = assignRegexShortcut(hotkeys,'favorite',current.entries[0].id,'5');
  assert.equal(regexCategoryForShortcut(next,'regex-custom:Таблетки'),'Таблетки');
  assert.equal(removeRegexEntry(next,current.entries[0].id).favoriteKeys?.[current.entries[0].id],undefined);
  const chords = assignRegexShortcut(next,'category','Вендоры','alt+ctrl+j');
  assert.equal(chords.categoryKeys?.['Вендоры'],'Ctrl+Alt+J');
  assert.throws(() => assignRegexShortcut(chords,'favorite',current.entries[0].id,'Ctrl+Alt+J'));
  assert.throws(() => assignRegexShortcut(chords,'category','Карты','F2'));
  assert.equal(assignRegexShortcut(chords,'main','','f9').quickKey,'F9');
});

test('Правка модов сохраняет исходный regex и применяет И, ИЛИ и исключение', () => {
  const entry = {id:'x',title:'Карты',category:'Карты',query:'"tier 15"'} as const;
  const edited = withRegexRules(entry,[
    {label:'Редкость',pattern:'rarity',mode:'required'},
    {label:'Размер',pattern:'pack size',mode:'any'},
    {label:'Количество',pattern:'quantity',mode:'any'},
    {label:'Проклятие',pattern:'cursed',mode:'exclude'},
  ]);
  assert.equal(edited.query,'"tier 15" "rarity" "pack size|quantity" "!cursed"');
  assert.equal(testStashSearch(edited.query,'Tier 15\nRarity\nQuantity').matches,true);
  assert.equal(testStashSearch(edited.query,'Tier 15\nRarity\nQuantity\nCursed').matches,false);
  assert.equal(withRegexRules(edited,[]).query,entry.query);
});

test('Редактирование сохраняет id хоткея, а удаление очищает его цель', () => {
  const initial = {...initialRegexLibrary({}, {}), quickId:'chaos', menuCategory:'Вейстоуны',
    categoriesByShortcut:{'regex-category-1':'Крафт'}};
  const first = saveRegexEntry(initial, {id:'chaos',title:'Хаос',category:'Крафт',query:'"rare map"'});
  const next = saveRegexEntry(first, {...first.entries[0],title:'Тир 15',category:'Вейстоуны'});
  assert.equal(next.entries.length,1);
  assert.equal(next.quickId,next.entries[0].id);
  assert.equal(regexCategoryForShortcut(next,'regex-menu'),'Вейстоуны');
  assert.equal(regexCategoryForShortcut(next,'regex-category-1'),'Крафт');
  assert.equal(regexCategoryForShortcut(next,'regex-category-2'),'');
  assert.equal(removeRegexEntry(next,'chaos').quickId,'');
  assert.throws(() => saveRegexEntry(next,{...next.entries[0],query:'via\nnewline'}));
});
