// Game rules. No network and no files in here, so it is easy to test.
import { randomBytes } from 'node:crypto';

export const SLOTS = 8;
export const COLORS = ['#F0997B', '#EF9F27', '#97C459', '#5DCAA5', '#85B7EB', '#7F77DD', '#C9A0F0', '#ED93B1'];
export const BUTTONS = [
  { b: 'chase', sk: 'VLNA HORE', en: 'CHASE', cool: 250 },
  { b: 'flash', sk: 'BLESK', en: 'FLASH', cool: 250 },
  { b: 'wave', sk: 'VŠETCI', en: 'WAVE', cool: 3000 },
];
const SLOT_GAP = 250, WAVE_GAP = 3000, HOLD_AFTER = 250, GONE = 15000, FORGET = 600000, MAX_PER_SECOND = 10;

export class Game {
  // onTrigger(button, slot) starts a clip. onEvent(type, data) goes to the log.
  constructor({ onTrigger, onEvent = () => {}, state = 'paused' }) {
    Object.assign(this, { onTrigger, onEvent, state });
    this.players = new Map();
    this.slots = Array.from({ length: SLOTS }, () => ({ last: -Infinity, next: null, timer: null, held: 0, holding: false, hold: null }));
    this.lastWave = -Infinity;
    this.count = { taps: 0, messages: 0, played: 0, merged: 0, dropped: 0, triggers: 0 };
  }

  active(now = Date.now()) { return [...this.players.values()].filter((p) => now - p.seen < GONE); }

  stateMessage() { return { t: 'state', state: this.state, players: this.active().length }; }

  setState(state) {
    this.state = state;
    if (state !== 'live') this.slots.forEach((s, i) => { clearTimeout(s.timer); s.timer = null; s.next = null; clearTimeout(s.hold); this.release(i + 1); });
    this.onEvent('state', { state });
  }

  // One message from a phone. id = the player's id if the connection already has one. Returns the answer or null.
  handle(msg, id) {
    if (!msg || typeof msg !== 'object') return this.drop('format');
    if (msg.t === 'join') return this.join(msg);
    const p = this.players.get(id);
    if (!p) { this.drop('unknown player'); return { t: 'rejoin' }; } // after a restart: the page joins again by itself
    const now = Date.now();
    p.seen = now;
    if (now - p.second >= 1000) { p.second = now; p.inSecond = 0; }
    if (++p.inSecond > MAX_PER_SECOND) return this.drop('too many messages');
    switch (msg.t) {
      case 'press': return this.press(p, msg, now);
      case 'ping': return { t: 'pong', n: msg.n };
      case 'report': this.report(p, msg); return null;
      default: return this.drop('unknown type');
    }
  }

  drop(why) { this.count.dropped++; this.onEvent('drop', { why }); return null; }

  join(msg) {
    const now = Date.now();
    for (const [id, p] of this.players) if (now - p.seen > FORGET) this.players.delete(id);
    // The first character of the id is the column. A phone keeps its colour even after a server restart.
    const old = typeof msg.id === 'string' && /^[1-8][a-f0-9]{8}$/.test(msg.id) ? msg.id : null;
    let p = old && this.players.get(old);
    if (!p) {
      const slot = old ? +old[0] : this.freeSlot(now);
      p = { id: old ?? slot + randomBytes(4).toString('hex'), slot, second: now, inSecond: 0, report: null };
      this.players.set(p.id, p);
    }
    p.seen = now;
    this.onEvent('join', { id: p.id, slot: p.slot, lang: String(msg.lang ?? '').slice(0, 5), w: +msg.w || 0, h: +msg.h || 0 });
    return { t: 'welcome', v: 1, id: p.id, slot: p.slot, color: COLORS[p.slot - 1], buttons: BUTTONS, state: this.state, players: this.active(now).length };
  }

  freeSlot(now) {
    const used = Array(SLOTS).fill(0);
    for (const p of this.active(now)) used[p.slot - 1]++;
    return used.indexOf(Math.min(...used)) + 1;
  }

  // k = taps per button since the last message, for example { chase: 3, wave: 1 }
  press(p, msg, now) {
    const pressed = BUTTONS.filter(({ b }) => msg.k?.[b] > 0);
    if (!pressed.length) return this.drop('unknown button');
    this.count.messages++;
    const r = {};
    for (const { b } of pressed) {
      const k = Math.min(50, Math.trunc(msg.k[b]) || 1);
      this.count.taps += k;
      r[b] = this.start(b, p.slot, now);
      this.onEvent('press', { id: p.id, slot: p.slot, b, k, r: r[b] });
    }
    return { t: 'ack', n: msg.n, r, ms: Math.max(0, this.lastWave + WAVE_GAP - now) };
  }

  start(b, slot, now) {
    if (this.state !== 'live') return 'off';
    if (b === 'wave') {
      if (now - this.lastWave < WAVE_GAP) return 'wait';
      this.lastWave = now;
      this.fire(b, 0); this.count.played++;
      return 'played';
    }
    const s = this.slots[slot - 1], left = s.last + SLOT_GAP - now;
    if (left <= 0 && !s.timer) {
      s.last = now;
      this.fire(b, slot); this.count.played++;
      return 'played';
    }
    s.next = b; // never a queue: only the newest press waits
    s.timer ??= setTimeout(() => { s.timer = null; s.last = Date.now(); this.fire(s.next, slot); }, Math.max(0, left));
    this.count.merged++;
    return 'merged';
  }

  fire(b, slot) {
    this.count.triggers++; this.onEvent('trigger', { b, slot }); this.onTrigger(b, slot);
    if (b !== 'chase') return;
    const s = this.slots[slot - 1]; // the chase replaced a HOLD clip on this layer: bring it back if a finger is still down
    s.holding = false; clearTimeout(s.hold);
    s.hold = setTimeout(() => { if (s.held && this.state === 'live') { s.holding = true; this.fire('hold', slot); } }, HOLD_AFTER);
  }

  release(slot) { const s = this.slots[slot - 1]; if (s.holding) { s.holding = false; this.fire('release', slot); } }

  // A note from the big screen (demo/). Tap = chase. Finger still down after 250 ms = hold, until the last finger on this tube is up.
  tone(slot, on) {
    const s = this.slots[slot - 1];
    if (!s) return this.drop('format');
    s.held = Math.max(0, s.held + (on ? 1 : -1));
    if (on) { this.count.taps++; this.start('chase', slot, Date.now()); } else if (!s.held) this.release(slot);
    return null;
  }

  report(p, m) {
    const num = (x) => (Number.isFinite(+x) ? +x : 0);
    p.report = { rtt50: num(m.rtt50), rtt95: num(m.rtt95), rttMax: num(m.rttMax), reconnects: num(m.reconnects) };
    this.onEvent('report', { id: p.id, ...p.report, taps: num(m.taps), sent: num(m.sent), acked: num(m.acked), errors: (Array.isArray(m.errors) ? m.errors : []).slice(0, 5).map((e) => String(e).slice(0, 200)) });
  }
}
