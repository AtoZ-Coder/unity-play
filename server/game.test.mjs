import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from './game.mjs';

const make = (state = 'live') => { const fired = []; return { fired, g: new Game({ state, onTrigger: (b, s) => fired.push([b, s]) }) }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('players spread over the 8 columns', () => {
  const { g } = make();
  const slots = Array.from({ length: 10 }, () => g.handle({ t: 'join' }).slot);
  assert.deepEqual(slots, [1, 2, 3, 4, 5, 6, 7, 8, 1, 2]);
});

test('same id keeps its column, also after a restart', () => {
  const a = make().g; a.handle({ t: 'join' }); const w = a.handle({ t: 'join' });
  assert.equal(w.slot, 2);
  assert.equal(a.handle({ t: 'join', id: w.id }).id, w.id);
  assert.equal(make().g.handle({ t: 'join', id: w.id }).slot, 2);
});

test('fast presses: one now, one follow-up, never a queue', async () => {
  const { g, fired } = make(), { id } = g.handle({ t: 'join' });
  const r = Array.from({ length: 8 }, (_, n) => g.handle({ t: 'press', n, b: n === 7 ? 'flash' : 'chase', k: 2 }, id).r);
  assert.deepEqual(r, ['played', ...Array(7).fill('merged')]);
  await wait(600);
  assert.deepEqual(fired, [['chase', 1], ['flash', 1]]);
  assert.equal(g.count.taps, 16);
});

test('wave has one cooldown for the whole room', () => {
  const { g } = make(), a = g.handle({ t: 'join' }).id, b = g.handle({ t: 'join' }).id;
  assert.equal(g.handle({ t: 'press', n: 1, b: 'wave' }, a).r, 'played');
  const second = g.handle({ t: 'press', n: 1, b: 'wave' }, b);
  assert.equal(second.r, 'wait'); assert.ok(second.ms > 2500);
});

test('paused show fires nothing, also not a waiting press', async () => {
  const { g, fired } = make(), { id } = g.handle({ t: 'join' });
  g.handle({ t: 'press', n: 1, b: 'chase' }, id); g.handle({ t: 'press', n: 2, b: 'chase' }, id);
  g.setState('paused');
  assert.equal(g.handle({ t: 'press', n: 3, b: 'chase' }, id).r, 'off');
  await wait(400);
  assert.equal(fired.length, 1);
});

test('bad input and floods are dropped', () => {
  const { g } = make(), { id } = g.handle({ t: 'join' });
  assert.equal(g.handle(null), null);
  assert.equal(g.handle({ t: 'press', b: 'chase' }, 'nobody').t, 'rejoin');
  assert.equal(g.handle({ t: 'press', b: '/composition/disconnectall' }, id), null);
  const answers = Array.from({ length: 30 }, (_, n) => g.handle({ t: 'ping', n }, id)).filter(Boolean);
  assert.equal(answers.length, 19); // the bad button above was message 1 of 20
});

test('one person mashing all three buttons loses nothing', () => {
  const { g } = make(), { id } = g.handle({ t: 'join' });
  for (let i = 0; i < 5; i++) for (const b of ['chase', 'flash', 'wave']) g.handle({ t: 'press', n: 1, b, k: 1 }, id); // 5 messages per button per second
  assert.equal(g.count.dropped, 0);
  assert.equal(g.count.taps, 15);
});
