import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRoom } from './room.mjs';

const ws = () => Object.assign(new EventEmitter(), { readyState: 1, bufferedAmount: 0, got: [], send(t) { this.got.push(t); }, close() { this.closed = true; }, ping() {}, terminate() { this.emit('close'); } });

test('phones reach the screen, answers with an id reach only that phone', () => {
  const r = createRoom(), s = ws(), a = ws(), b = ws();
  r.join(s, true); r.join(a, false); r.join(b, false);
  a.emit('message', '{"t":"som","id":"aaaaaaaa"}'); b.emit('message', '{"t":"som","id":"bbbbbbbb"}');
  assert.equal(s.got.length, 2); assert.equal(b.got.length, 0); // phones never hear each other
  s.emit('message', '{"t":"vitaj","id":"aaaaaaaa"}'); s.emit('message', '{"t":"ludi","ludi":2}');
  assert.deepEqual([a.got.length, b.got.length], [2, 1]);
});

test('floods, garbage and dead phones are dropped', () => {
  const r = createRoom(), s = ws(), a = ws();
  r.join(s, true); r.join(a, false);
  a.emit('message', 'x'); a.emit('message', 'null'); a.emit('message', `{"t":"${'x'.repeat(400)}"}`);
  assert.equal(s.got.length, 0);
  for (let i = 0; i < 200; i++) a.emit('message', '{"t":"on"}');
  assert.ok(s.got.length <= 60);
  r.beat(); r.beat(); assert.equal(r.phones.size, 0);
});
