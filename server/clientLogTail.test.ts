import assert from 'node:assert/strict';
import test from 'node:test';
import {createLogLineBuffer} from '../shared/clientLogTail.ts';
import {parseClientLogLine} from '../shared/campaignTracker.ts';

const enc = new TextEncoder();

test('Client.txt tail keeps a line split across two reads', () => {
  const buffer = createLogLineBuffer();
  const line = '2026/12/07 10:00:00 123 abc [INFO Client 1] : You have entered Clearfell.\r\n';
  assert.deepEqual(buffer.push(enc.encode(line.slice(0, 40))), []);
  const lines = buffer.push(enc.encode(line.slice(40)));
  assert.equal(lines.length, 1);
  assert.equal(parseClientLogLine(lines[0]), 'Clearfell');
});

test('Client.txt tail keeps a Cyrillic character split between reads', () => {
  const buffer = createLogLineBuffer();
  const bytes = enc.encode('[INFO Client 1] : Вы вошли в область Лесная опушка.\n');
  const cut = bytes.indexOf(0xd0, 30) + 1; // inside a two-byte character
  assert.deepEqual(buffer.push(bytes.slice(0, cut)), []);
  const [line] = buffer.push(bytes.slice(cut));
  assert.equal(parseClientLogLine(line), 'Лесная опушка');
});

test('Client.txt tail reset drops a partial line after truncation', () => {
  const buffer = createLogLineBuffer();
  buffer.push(enc.encode('half a li'));
  buffer.reset();
  assert.deepEqual(buffer.push(enc.encode('fresh\nnext')), ['fresh']);
});
