import assert from 'node:assert/strict';
import test from 'node:test';
import {parsePoe2dbItem, poe2dbImage, poe2dbSlug, poe2dbUrl} from '../shared/itemInfo.ts';

test('poe2db slugs drop apostrophes and use underscores', () => {
  assert.equal(poe2dbSlug("Artificer's Orb"), 'Artificers_Orb');
  assert.equal(poe2dbSlug('Kaom’s Heart'), 'Kaoms_Heart');
  assert.equal(poe2dbUrl('Omen of Whittling'), 'https://poe2db.tw/us/Omen_of_Whittling');
  assert.equal(poe2dbImage('2DItems/Currency/CurrencyModValues'), 'https://cdn.poe2db.tw/image/Art/2DItems/Currency/CurrencyModValues.webp');
});

test('item page: title, mod lines, flavour and image from the page tags', () => {
  const html = `<head><meta property="og:title" content="Kaom&#39;s Heart Conqueror Plate">
<meta property="og:description" content="+1500 to maximum Life
You have no Spirit">
<meta property="og:image" content="https://cdn.poe2db.tw/image/Art/2DItems/Armours/BodyArmours/Uniques/KaomsHeart.webp"></head>
<div class="FlavourText">The warrior who<br>fears will fall.</div>`;
  const info = parsePoe2dbItem("Kaom's Heart", html);
  assert.equal(info.found, true);
  assert.equal(info.title, "Kaom's Heart Conqueror Plate");
  assert.deepEqual(info.lines, ['+1500 to maximum Life', 'You have no Spirit']);
  assert.equal(info.flavour, 'The warrior who fears will fall.');
  assert.match(info.image!, /KaomsHeart\.webp$/);
  assert.equal(info.url, 'https://poe2db.tw/us/Kaoms_Heart');
});

test('a page without item tags is reported as not found', () => {
  const info = parsePoe2dbItem('Nothing', '<html><title>404</title></html>');
  assert.equal(info.found, false);
  assert.deepEqual(info.lines, []);
});
