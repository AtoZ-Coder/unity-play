// Simulated phones. node loadtest.mjs [phones=50] [taps per second=15] [seconds=20] [address=ws://localhost:8080/ws]
// For the relay: node loadtest.mjs 30 8 20 "wss://<relay>/ws?s=<show code>"   Mind the free daily limit.
import { WebSocket } from 'ws';
const [phones = 50, rate = 15, seconds = 20, url = 'ws://localhost:8080/ws'] = process.argv.slice(2);
const rtt = [], got = {}; let taps = 0, sent = 0, welcomes = 0, errors = 0;
for (let i = 0; i < +phones; i++) setTimeout(() => {
  const ws = new WebSocket(url, { origin: process.env.ORIGIN || 'https://atoz-coder.github.io' }), at = new Map(); let n = 0, k = 0;
  ws.on('error', () => errors++);
  ws.on('open', () => ws.send('{"t":"join","v":1}'));
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.t === 'welcome') {
      welcomes++;
      setInterval(() => { k++; taps++; }, 1000 / +rate);
      setInterval(() => { if (!k) return; at.set(++n, performance.now()); sent++; ws.send(JSON.stringify({ t: 'press', n, k: { [['chase', 'chase', 'flash', 'wave'][n % 4]]: k } })); k = 0; }, 500);
    }
    if (m.t === 'ack') { rtt.push(performance.now() - at.get(m.n)); for (const r of Object.values(m.r)) got[r] = (got[r] || 0) + 1; }
  });
}, i * 20);
setTimeout(() => {
  rtt.sort((a, b) => a - b); const p = (q) => Math.round(rtt[Math.floor(rtt.length * q)] ?? 0);
  console.log({ phones: +phones, welcomes, errors, taps, sent, answered: rtt.length, ...got, ms50: p(0.5), ms95: p(0.95), msMax: Math.round(rtt.at(-1) ?? 0) });
  process.exit();
}, +seconds * 1000 + +phones * 20);
