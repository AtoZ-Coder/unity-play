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
  const r = Array.from({ length: 8 }, (_, n) => Object.values(g.handle({ t: 'press', n, k: { [n === 7 ? 'flash' : 'chase']: 2 } }, id).r)[0]);
  assert.deepEqual(r, ['played', ...Array(7).fill('merged')]);
  await wait(600);
  assert.deepEqual(fired, [['chase', 1], ['flash', 1]]);
  assert.equal(g.count.taps, 16);
});

test('wave has one cooldown for the whole room', () => {
  const { g } = make(), a = g.handle({ t: 'join' }).id, b = g.handle({ t: 'join' }).id;
  assert.equal(g.handle({ t: 'press', n: 1, k: { wave: 1 } }, a).r.wave, 'played');
  const second = g.handle({ t: 'press', n: 1, k: { wave: 1 } }, b);
  assert.equal(second.r.wave, 'wait'); assert.ok(second.ms > 2500);
});

test('paused show fires nothing, also not a waiting press', async () => {
  const { g, fired } = make(), { id } = g.handle({ t: 'join' });
  g.handle({ t: 'press', n: 1, k: { chase: 1 } }, id); g.handle({ t: 'press', n: 2, k: { chase: 1 } }, id);
  g.setState('paused');
  assert.equal(g.handle({ t: 'press', n: 3, k: { chase: 1 } }, id).r.chase, 'off');
  await wait(400);
  assert.equal(fired.length, 1);
});

test('bad input and floods are dropped', () => {
  const { g } = make(), { id } = g.handle({ t: 'join' });
  assert.equal(g.handle(null), null);
  assert.equal(g.handle({ t: 'press', k: { chase: 1 } }, 'nobody').t, 'rejoin');
  assert.equal(g.handle({ t: 'press', k: { '/composition/disconnectall': 1 } }, id), null);
  const answers = Array.from({ length: 30 }, (_, n) => g.handle({ t: 'ping', n }, id)).filter(Boolean);
  assert.equal(answers.length, 9); // the bad button above was message 1 of 10
});

test('one person mashing all three buttons loses nothing', () => {
  const { g } = make(), { id } = g.handle({ t: 'join' });
  for (let i = 0; i < 6; i++) g.handle({ t: 'press', n: i, k: { chase: 3, flash: 2, wave: 1 } }, id); // the page sends at most 6 per second
  assert.equal(g.count.dropped, 0);
  assert.equal(g.count.taps, 36);
});

test('demo: tap = chase, hold = hold clip until the last finger is up', async () => {
  const { g, fired } = make();
  g.tone(3, true); g.tone(3, false);
  await wait(350);
  assert.deepEqual(fired, [['chase', 3]]);
  fired.length = 0;
  g.tone(3, true); await wait(300); g.tone(3, true); await wait(300); // second person on the same tube
  g.tone(3, false); assert.deepEqual(fired, [['chase', 3], ['hold', 3], ['chase', 3], ['hold', 3]]);
  g.tone(3, false); assert.deepEqual(fired.at(-1), ['release', 3]);
  g.tone(3, true); await wait(300); g.setState('paused'); assert.deepEqual(fired.at(-1), ['release', 3]);
  assert.equal(g.tone(9, true), null);
});
