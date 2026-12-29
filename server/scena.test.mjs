import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const window = {};
new Function('window', readFileSync(new URL('../demo/scena.js', import.meta.url), 'utf8'))(window);
const { PASOV, N, PALETA, volnyPas, pas, farby } = window.UNITY_SCENA, all = Array.from({ length: PASOV }, (_, i) => i);

test('every person gets a free strip of their own, never the same one twice in a row', () => {
  const when = Array(PASOV).fill(0), got = new Set();
  for (let i = 0; i < PASOV; i++) { const p = volnyPas(when, null, all); assert.equal(when[p], 0); when[p] = Infinity; got.add(p); }
  assert.equal(got.size, 30);
  when[4] = 900; when[7] = 500;
  assert.equal(volnyPas(when, null, all), 7); // nothing free: the one let go first
  assert.equal(volnyPas(when, 7, all), 4);
  assert.ok(all.includes(volnyPas(Array(PASOV).fill(Infinity), 3, all))); // more people than strips: share
});

test('strips stay inside the picture', () => {
  for (const i of all) for (const z of [-1, 0, 1]) for (const [x, y] of pas(i, 240, 135, z)) assert.ok(x > 0 && x < 240 && y > 0 && y < 140);
});

test('one number gives the same pixel colours on the screen and on the phone', () => {
  for (const seed of [0, 7, 999999999]) {
    const a = farby(seed); assert.deepEqual(a, farby(seed));
    for (const list of [a.pixely, a.ziara]) { assert.equal(list.length, N + 1); assert.ok(list.every((c) => PALETA[c])); }
    assert.ok(new Set(a.pixely).size > 2);
  }
  assert.notDeepEqual(farby(1).pixely, farby(2).pixely);
});
