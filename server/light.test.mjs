import test from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import { setTimeout as wait } from 'node:timers/promises';
import { FRAME, listenArtNet } from './light.mjs';

test('3 universes become one picture of 30 strips, others are ignored', async (t) => {
  const got = [], udp = dgram.createSocket('udp4');
  const stats = listenArtNet({ host: '127.0.0.1', universe: 5, port: 16454 }, (f) => got.push(f));
  t.after(() => { udp.close(); stats.close(); });
  const send = (u, value) => { const m = Buffer.alloc(18 + 512, value); m.write('Art-Net\0', 0, 'latin1'); m.writeUInt16LE(0x5000, 8); m.writeUInt16LE(u, 14); m.writeUInt16BE(512, 16); udp.send(m, 16454, '127.0.0.1'); };
  await wait(50);
  [4, 5, 6, 7, 8].forEach((u) => send(u, u));
  await wait(60);
  const f = got.at(-1);
  assert.equal(f.length, FRAME);
  assert.deepEqual([f[0], f[479], f[480], f[959], f[960], f[1439]], [5, 5, 6, 6, 7, 7]); // strips 1-10, 11-20, 21-30
});
