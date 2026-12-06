import assert from 'node:assert/strict';
import test from 'node:test';
import {parseItemPreview} from '../shared/itemPreview.ts';

test('Карточка EN извлекает уника, его базу, категорию и признаки', () => {
  const raw = 'Item Class: Bows\r\nRarity: Unique\r\nQuill Rain\r\nShortbow\r\n--------\r\nItem Level: 35\r\n--------\r\n+25% to Fire Resistance\r\nUnknown special modifier\r\n--------\r\nCorrupted';
  const item = parseItemPreview(raw)!;
  assert.equal(item.name, 'Quill Rain');
  assert.equal(item.base, 'Shortbow');
  assert.equal(item.category, 'UniqueWeapons');
  assert.equal(item.rarity, 'Уникальный');
  assert.equal(item.itemLevel, '35');
  assert.deepEqual(item.flags, ['Осквернён']);
  assert.equal(item.stats[0].after, 25);
  assert.match(item.raw, /Unknown special modifier/);
});

test('Карточка RU извлекает базу, уровень и числовые моды редкого предмета', () => {
  const item = parseItemPreview('\uFEFFКласс предметов: Шлемы\nРедкость: Редкий\nЛик шторма\nПернатый шлем\n--------\nУровень предмета: 68\n--------\n+28% к сопротивлению огню')!;
  assert.equal(item.name, 'Лик шторма');
  assert.equal(item.base, 'Пернатый шлем');
  assert.equal(item.itemLevel, '68');
  assert.equal(item.stats[0].after, 28);
  assert.equal(item.rarity, 'Редкий');
});

test('Карточка отклоняет обычный текст, неподдерживаемые заголовки и отсутствие имени', () => {
  assert.equal(parseItemPreview('Текст из чата'), null);
  assert.equal(parseItemPreview('Rarity: Unknown\nGarbage'), null);
  assert.equal(parseItemPreview('Rarity: Rare\n--------\nItem Level: 82'), null);
});
