import test from 'node:test';
import assert from 'node:assert/strict';
import '../helpers.mjs';
import { parseArgs } from '../../core/args.js';

test('boolean flags never eat the next word', () => {
  assert.deepEqual(parseArgs(['list', '--all', 'hold']), { pos: ['list', 'hold'], opt: { all: true } });
  assert.deepEqual(parseArgs(['place', '--text', 'a b', '--why=none', '--all']).opt, { text: 'a b', why: 'none', all: true });
  assert.equal(parseArgs(['remember', '--room', 'also', '--room=third']).opt.room, 'also,third', '--room adds up');
  assert.equal(parseArgs(['remember', '--text', 'a', '--text', 'b']).opt.text, 'b', 'other options: the last one');
});
