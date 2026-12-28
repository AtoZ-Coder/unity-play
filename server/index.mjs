// UNITY server for the MacBook. Start: npm start   At home without Resolume: npm run fake
import http from 'node:http';
import { createWriteStream, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt } from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';
import { Game } from './game.mjs';
import { createFakeLight, createResolume, listenArtNet } from './light.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), env = process.env, FAKE = process.argv.includes('--fake');
const PORT = +(env.PORT || 8080);
const CODE = env.SHOW_CODE || Array.from({ length: 5 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(31)]).join('');
const PAGE = `${env.PAGE_URL || 'https://atoz-coder.github.io/unity-play/'}?s=${CODE}`;
const SITE_ORIGINS = (env.SITE_ORIGINS || 'https://amatkk.github.io').split(',');
const DELAY = FAKE ? +(env.FAKE_DELAY || 0) : 0, LOSS = FAKE ? +(env.FAKE_LOSS || 0) : 0; // ms, 0..1

// ---------- log files ----------
const DIR = join(HERE, '..', 'logs', new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'));
mkdirSync(DIR, { recursive: true });
const file = (name) => { const f = createWriteStream(join(DIR, name), { flags: 'a' }); return (o) => f.write(`${JSON.stringify(o)}\n`); };
const logEvent = file('events.jsonl'), logMetric = file('metrics.jsonl'), logClient = file('clients.jsonl');

// ---------- light and game ----------
const pixels = new Set();
let frameNo = 0, drawn = null;
function onFrame(rgb) {
  const head = Buffer.alloc(4); head.writeUInt32LE(++frameNo);
  const msg = Buffer.concat([head, rgb]);
  for (const ws of pixels) if (ws.bufferedAmount < 4000) ws.send(msg); // slow browser skips frames
}
const light = FAKE ? createFakeLight(onFrame) : createResolume({ host: env.RESOLUME_HOST || '127.0.0.1', port: +(env.RESOLUME_PORT || 7000) });
const artnet = FAKE ? light.stats : listenArtNet({ host: env.ARTNET_HOST || '0.0.0.0', universe: +(env.ARTNET_UNIVERSE || 0) }, onFrame);
const game = new Game({
  state: FAKE ? 'live' : 'paused',
  onTrigger: (b, slot) => light.trigger(b, slot),
  onEvent: (type, data) => (type === 'report' ? logClient : logEvent)({ at: Date.now(), type, ...data }),
});

// ---------- phones ----------
const local = new Map(); // ws -> player id
function parse(raw) { if (raw.length > 1024) return null; try { return JSON.parse(raw); } catch { return null; } }
const later = (fn) => { if (LOSS && Math.random() < LOSS) return; if (DELAY) setTimeout(fn, DELAY); else fn(); };

let lastState = '';
function broadcastState(force) { // at most once per second, only when something changed
  const m = game.stateMessage(), s = JSON.stringify(m);
  if (s === lastState && !force) return;
  lastState = s;
  for (const ws of local.keys()) ws.send(s);
  for (const ws of pixels) ws.send(JSON.stringify({ ...m, url: PAGE }));
  relay.send('*', m);
}

// ---------- relay: the MacBook connects out, so no open ports ----------
const relay = {
  ws: null, ok: false, reconnects: 0, out: [], ids: new Map(), wait: 1000,
  send(c, m) { if (this.ok) this.out.push({ c, m }); },
  connect() {
    if (!env.RELAY_URL || !env.RELAY_KEY) { console.log('Relay: off (no RELAY_URL and RELAY_KEY in server/.env)'); return; }
    const ws = this.ws = new WebSocket(`${env.RELAY_URL.replace(/\/$/, '')}/host?s=${CODE}`, { headers: { Authorization: `Bearer ${env.RELAY_KEY}` }, handshakeTimeout: 5000 });
    let alive = true;
    const beat = setInterval(() => { if (!alive) return ws.terminate(); alive = false; if (ws.readyState === 1) ws.ping(); }, 5000);
    ws.on('pong', () => { alive = true; });
    ws.on('open', () => { this.ok = true; this.wait = 1000; console.log('Relay: connected'); broadcastState(true); });
    ws.on('message', (raw) => {
      let e; try { e = JSON.parse(raw); } catch { return; }
      if (e.gone) { this.ids.delete(e.c); return; }
      const answer = game.handle(e.m, this.ids.get(e.c));
      if (answer?.t === 'welcome' && !e.once) this.ids.set(e.c, answer.id);
      if (answer || e.once) this.out.push({ c: e.c, m: answer ?? { t: 'ok' } });
    });
    ws.on('error', (err) => console.error('Relay:', err.message));
    ws.on('close', () => {
      clearInterval(beat); this.ok = false; this.out = []; this.ids.clear(); this.reconnects++;
      setTimeout(() => this.connect(), this.wait); this.wait = Math.min(5000, this.wait * 2);
    });
  },
};
setInterval(() => { // answers leave in one bundle, that saves relay messages
  if (relay.ok && relay.out.length) relay.ws.send(JSON.stringify(relay.out.splice(0)));
}, 100);

// ---------- web ----------
const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host ?? '');
const ownOrigin = (req) => !req.headers.origin || /^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.origin);
const json = (res, o, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
const page = (res, path) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(readFileSync(path)); };

const ACTIONS = {
  live() { game.setState('live'); }, pause() { game.setState('paused'); }, auto() { game.setState('auto'); light.auto(); },
  flash() { for (let s = 1; s <= 8; s++) light.trigger('flash', s); },
  mark() { logEvent({ at: Date.now(), type: 'MARK' }); },
  end() { game.setState('paused'); if (relay.ok) relay.ws.send(JSON.stringify({ end: true })); },
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), path = url.pathname;
  if (path === '/') return page(res, join(HERE, '..', 'index.html'));
  if (path.startsWith('/admin')) {
    if (!isLocal(req) || !ownOrigin(req)) return json(res, { error: 'this MacBook only' }, 403);
    if (path === '/admin') return page(res, join(HERE, 'admin.html'));
    if (path === '/admin/stats') return json(res, metrics);
    const act = path.slice(7);
    if (req.method === 'POST' && Object.hasOwn(ACTIONS, act)) { ACTIONS[act](); broadcastState(true); return json(res, { ok: true }); }
  }
  if (path === '/api/state') return later(() => json(res, game.handle({ t: 'state', id: url.searchParams.get('id') }) ?? game.stateMessage()));
  if (req.method === 'POST' && ['/api/join', '/api/press', '/api/report'].includes(path)) {
    let raw = '';
    for await (const part of req) { raw += part; if (raw.length > 1024) return json(res, { error: 'too long' }, 413); }
    const m = parse(raw);
    return later(() => json(res, (m && game.handle({ ...m, t: path.slice(5) })) || { t: 'ok' }));
  }
  json(res, { error: 'not found' }, 404);
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
server.on('upgrade', (req, socket, head) => {
  const path = new URL(req.url, 'http://x').pathname;
  const allowed = path === '/ws' || (path === '/pixels' && isLocal(req) && (ownOrigin(req) || SITE_ORIGINS.includes(req.headers.origin)));
  if (!allowed) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
  wss.handleUpgrade(req, socket, head, (ws) => (path === '/ws' ? onPhone(ws) : onSite(ws)));
});
function onPhone(ws) {
  local.set(ws, null);
  ws.on('message', (raw) => later(() => {
    const answer = game.handle(parse(raw), local.get(ws));
    if (answer?.t === 'welcome') local.set(ws, answer.id);
    if (answer && ws.readyState === 1) ws.send(JSON.stringify(answer));
  }));
  ws.on('error', () => {}); ws.on('close', () => local.delete(ws));
}
function onSite(ws) {
  pixels.add(ws);
  ws.send(JSON.stringify({ ...game.stateMessage(), url: PAGE }));
  ws.on('message', (raw) => { const m = parse(raw); if (m?.t === 'drawn') drawn = { fps: +m.fps || 0, behind: frameNo - (+m.seq || 0) }; });
  ws.on('error', () => {}); ws.on('close', () => { pixels.delete(ws); drawn = null; });
}

// ---------- numbers, once per second ----------
let metrics = {}, before = { ...game.count, frames: 0 }, peak = 0;
setInterval(() => {
  const now = Date.now(), players = game.active(now), c = game.count, reports = players.map((p) => p.report).filter(Boolean);
  const taps = c.taps - before.taps; peak = Math.max(peak, taps);
  metrics = {
    at: now, state: game.state, code: CODE, url: PAGE, fake: FAKE,
    players: players.length, columns: Array.from({ length: 8 }, (_, i) => players.filter((p) => p.slot === i + 1).length),
    tapsPerSecond: taps, tapsPeak: peak, ...c, triggersPerSecond: c.triggers - before.triggers,
    rtt50: Math.max(0, ...reports.map((r) => r.rtt50)), rtt95: Math.max(0, ...reports.map((r) => r.rtt95)), // the worst phone
    relay: relay.ok, relayReconnects: relay.reconnects,
    artnet: artnet.on, artnetFps: artnet.frames - before.frames, artnetAge: artnet.last ? now - artnet.last : null, universes: artnet.universes,
    site: pixels.size, siteDraw: drawn,
  };
  before = { ...c, frames: artnet.frames };
  logMetric(metrics); broadcastState();
}, 1000);

server.on('error', (e) => { console.error(`Port ${PORT}: ${e.message}`); process.exit(1); });
server.listen(PORT, () => {
  console.log(`${FAKE ? 'FAKE MODE, no Resolume\n' : ''}Buttons:  http://localhost:${PORT}/\nAdmin:    http://localhost:${PORT}/admin\nQR code:  ${PAGE}\nLogs:     ${DIR}`);
  relay.connect();
});
