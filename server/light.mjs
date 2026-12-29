// OSC out to Resolume, Art-Net in from Resolume, and a fake light for testing at home.
import dgram from 'node:dgram';
import { COLORS, SLOTS } from './game.mjs';

// The picture: 30 strips x 16 pixels, strip by strip, pixel 1 at the bottom, RGB. On Art-Net 10 strips per universe, so 3 universes.
export const STRIPS = 30, PIXELS = 16, FRAME = STRIPS * PIXELS * 3, PART = 10 * PIXELS * 3;

const pad = (s) => { const b = Buffer.from(`${s}\0`); return Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]); };
const float = (x) => { const b = Buffer.alloc(4); b.writeFloatBE(x); return b; };
function oscMessage(address, value) {
  const v = Buffer.alloc(4); v.writeInt32BE(value);
  return Buffer.concat([pad(address), pad(',i'), v]);
}
const oscFloat = (address, value) => Buffer.concat([pad(address), pad(',f'), float(value)]); // 0..1
const oscAbsolute = (address, value) => Buffer.concat([pad(address), pad(',sf'), pad('a'), float(value)]); // real units, for example BPM

export function createResolume(host) {
  const udp = dgram.createSocket('udp4');
  udp.on('error', (e) => console.error('OSC:', e.message));
  const send = (m) => udp.send(m, 7000, host);
  const clip = (layer, n) => send(oscMessage(`/composition/layers/${layer}/clips/${n}/connect`, 1));
  return {
    trigger(b, slot) {
      if (b === 'wave') clip(9, 1);
      else if (b === 'release') { for (const v of [1, 0]) send(oscMessage(`/composition/layers/${slot}/clear`, v)); } // 0 lets the button go, else it works only once
      else clip(slot, { chase: 1, flash: 2, hold: 3 }[b]);
    },
    scroll(slot, v) { send(oscFloat(`/composition/layers/${slot}/dashboard/link1`, v)); },
    beat(bpm) { send(oscAbsolute('/composition/tempocontroller/tempo', bpm)); for (const v of [1, 0]) send(oscMessage('/composition/tempocontroller/resync', v)); },
    auto() { clip(11, 1); },
  };
}

// Joins the 3 universes, the first one is `universe`, and calls onFrame(1440 bytes), at most 100 times per second.
export function listenArtNet({ host, universe, port = 6454 }, onFrame) {
  const frame = Buffer.alloc(FRAME), seen = Array(FRAME / PART).fill(0);
  let waiting = false;
  function flush() {
    waiting = false;
    seen.forEach((at, i) => { if (Date.now() - at > 2000) frame.fill(0, i * PART, (i + 1) * PART); }); // a universe that went silent goes black
    stats.frames++; stats.last = Date.now();
    onFrame(Buffer.from(frame));
  }
  const stats = { on: false, frames: 0, last: 0, universes: [], close: () => udp.close() };
  const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true }); // Resolume on the same computer may hold the port too
  udp.on('message', (m, from) => {
    if (m.length < 18 || m.toString('latin1', 0, 8) !== 'Art-Net\0' || m.readUInt16LE(8) !== 0x5000) return;
    const u = m.readUInt16LE(14), part = u - universe, ours = part >= 0 && part < seen.length;
    if (!stats.universes.includes(u)) { stats.universes.push(u); console.log(`Art-Net: universe ${u} from ${from.address}${ours ? '' : ' (ignored)'}`); }
    if (!ours) return;
    m.copy(frame, part * PART, 18, 18 + Math.min(PART, m.readUInt16BE(16)));
    seen[part] = Date.now();
    if (!waiting) { waiting = true; setTimeout(flush, 10); } // the other universes of the same picture arrive meanwhile
  });
  udp.on('error', (e) => { stats.on = false; console.error(`Art-Net OFF: ${e.message}. Another program uses port 6454, see README.`); });
  udp.bind(port, host, () => { stats.on = true; console.log(`Art-Net: listening on ${host}:${port}, universes ${universe} to ${universe + seen.length - 1}`); });
  return stats;
}

// Draws the clips itself, so the page and demo mode work without Resolume.
export function createFakeLight(onFrame) {
  let pulses = [];
  const held = new Set();
  const rgb = COLORS.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  const stats = { on: true, frames: 0, last: 0, universes: ['fake'] };
  setInterval(() => {
    const now = Date.now(), frame = Buffer.alloc(FRAME);
    pulses = pulses.filter((p) => now - p.at < 2500);
    for (let s = 0; s < STRIPS; s++) for (let y = 0; y < PIXELS; y++) {
      const c = Math.floor(s * SLOTS / STRIPS); // the tube below this strip
      let k = held.has(c + 1) ? 0.8 : 0.05;
      for (const p of pulses) {
        if (p.slot && p.slot !== c + 1) continue;
        const t = (now - p.at) / 1000;
        if (p.b === 'flash') k = Math.max(k, 1 - t / 0.4);
        else { const d = t * 16 - PIXELS - y; if (d >= 0) k = Math.max(k, 1 - d / 6); } // first second = tubes on the floor
      }
      rgb[c].forEach((v, i) => { frame[(s * PIXELS + y) * 3 + i] = v * k; });
    }
    stats.frames++; stats.last = now;
    onFrame(frame);
  }, 25);
  return { stats, trigger(b, slot) { if (b === 'hold') held.add(slot); else if (b === 'release') held.delete(slot); else pulses.push({ b, slot, at: Date.now() }); }, scroll() {}, beat() {}, auto() { for (let s = 1; s <= SLOTS; s++) setTimeout(() => pulses.push({ b: 'chase', slot: s, at: Date.now() }), s * 300); } };
}
