// UNITY server for the MacBook or a Raspberry Pi. Start: npm start   At home without Resolume: npm run fake
import http from 'node:http';
import { createReadStream, createWriteStream, mkdirSync, readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { hostname, networkInterfaces } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt } from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';
import { Game } from './game.mjs';
import { createFakeLight, createResolume, listenArtNet } from './light.mjs';
import { createRoom } from './room.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), env = process.env, FAKE = process.argv.includes('--fake');
const PORT = +(env.PORT || 8090); // not 8080, that is the web server of Resolume
const CODE = env.SHOW_CODE || Array.from({ length: 5 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(31)]).join('');
const PAGE = `https://atoz-coder.github.io/unity-play/?s=${CODE}`;
const SITE_ORIGIN = 'https://amatkk.github.io', SCREEN_ORIGINS = [SITE_ORIGIN, 'https://atoz-coder.github.io'];
const RESOLUME = env.RESOLUME_HOST || '127.0.0.1';
// Name or IP that phones use for this computer. Without PUBLIC_HOST: its first private address.
const publicName = () => env.PUBLIC_HOST || Object.values(networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a.address))?.address || 'localhost';
const publicHost = () => publicName() + (PORT === 80 ? '' : `:${PORT}`);

// ---------- log files ----------
const DIR = join(HERE, '..', 'logs', new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'));
mkdirSync(DIR, { recursive: true });
const file = (name) => { const f = createWriteStream(join(DIR, name), { flags: 'a' }); return (o) => f.write(`${JSON.stringify(o)}\n`); };
const logEvent = file('events.jsonl'), logMetric = file('metrics.jsonl'), logClient = file('clients.jsonl');

// ---------- light and game ----------
const pixels = new Set(), screens = new Set(); // portfolio site, big screen of demo/
let frameNo = 0, drawn = null;
function onFrame(rgb) {
  const head = Buffer.alloc(4); head.writeUInt32LE(++frameNo);
  const msg = Buffer.concat([head, rgb]);
  for (const ws of [...pixels, ...screens]) if (ws.bufferedAmount < 4000) ws.send(msg); // slow browser skips frames
}
const light = FAKE ? createFakeLight(onFrame) : createResolume(RESOLUME);
const artnet = FAKE ? light.stats : listenArtNet({ host: env.ARTNET_HOST || (RESOLUME === '127.0.0.1' ? RESOLUME : '0.0.0.0'), universe: +(env.ARTNET_UNIVERSE || 0) }, onFrame);
const game = new Game({
  state: FAKE ? 'live' : 'paused',
  onTrigger: (b, slot) => light.trigger(b, slot),
  onEvent: (type, data) => (type === 'report' ? logClient : logEvent)({ at: Date.now(), type, ...data }),
});

// ---------- phones ----------
const local = new Map(); // ws -> player id
function parse(raw) { if (raw.length > 1024) return null; try { return JSON.parse(raw); } catch { return null; } }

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
      if (answer?.t === 'welcome') this.ids.set(e.c, answer.id);
      if (answer) this.out.push({ c: e.c, m: answer });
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
const hostName = (req) => { try { return new URL(`http://${req.headers.host}`).hostname.replace(/^\[|\]$/g, ''); } catch { return ''; } };
const ourName = (name) => name === 'localhost' || isIP(name) > 0 || name === publicName() || name === `${hostname().toLowerCase().replace(/\.local$/, '')}.local`;
// Crew = this computer and the Resolume computer. Nobody else gets /admin or the big screen. The name check stops foreign web pages.
const isCrew = (req) => {
  const ip = (a) => (a ?? '').replace('::ffff:', ''), from = ip(req.socket.remoteAddress);
  return (from === ip(req.socket.localAddress) || from === RESOLUME) && ourName(hostName(req));
};
const ownOrigin = (req) => !req.headers.origin || req.headers.origin === `http://${req.headers.host}`;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.flac': 'audio/flac' };
function demoFile(res, path) {
  const name = path.endsWith('/') ? `${path}index.html` : path, type = TYPES[extname(name)];
  if (!type || !/^(\/[\w-][\w.-]*)+$/.test(name)) return json(res, { error: 'not found' }, 404);
  const f = createReadStream(join(HERE, '..', name));
  f.on('open', () => { res.writeHead(200, { 'Content-Type': type, 'Cache-Control': type.startsWith('text/html') ? 'no-store' : 'max-age=3600' }); f.pipe(res); });
  f.on('error', () => (res.headersSent ? res.destroy() : json(res, { error: 'not found' }, 404)));
}
const go = (res, to) => { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); res.end(); };
const json = (res, o, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
const page = (res, path) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(readFileSync(path)); };

const ACTIONS = {
  live() { game.setState('live'); }, pause() { game.setState('paused'); }, auto() { game.setState('auto'); light.auto(); },
  flash() { for (let s = 1; s <= 8; s++) light.trigger('flash', s); },
  mark() { logEvent({ at: Date.now(), type: 'MARK' }); },
};

const server = http.createServer((req, res) => {
  let path; try { path = new URL(req.url, 'http://x').pathname; } catch { return json(res, { error: 'bad address' }, 400); }
  // Our router answers every name with this computer. A phone asking for a foreign page is looking for the Wi-Fi's start page.
  if (!ourName(hostName(req))) return go(res, `http://${publicHost()}/demo/m/?s=0UNITY`);
  if (path === '/demo' || (path === '/demo/' && req.headers.host !== publicHost())) return go(res, `http://${publicHost()}/demo/`); // the QR code copies this address, so never localhost
  if (path === '/demo/wifi.json') return json(res, { name: env.WIFI_NAME || null });
  if (path.startsWith('/demo/')) return demoFile(res, path);
  if (path === '/') return page(res, join(HERE, '..', 'index.html'));
  if (path.startsWith('/admin')) {
    if (!isCrew(req) || !ownOrigin(req)) return json(res, { error: 'only this computer and the Resolume computer' }, 403);
    if (path === '/admin') return page(res, join(HERE, 'admin.html'));
    if (path === '/admin/stats') return json(res, metrics);
    const act = path.slice(7);
    if (req.method === 'POST' && Object.hasOwn(ACTIONS, act)) { ACTIONS[act](); broadcastState(true); return json(res, { ok: true }); }
  }
  json(res, { error: 'not found' }, 404);
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
server.on('upgrade', (req, socket, head) => {
  let url; try { url = new URL(req.url, 'http://x'); } catch { socket.destroy(); return; }
  const path = url.pathname, isScreen = url.searchParams.get('r') === 'p';
  const allowed = path === '/ws'
    || (path === '/pixels' && isCrew(req) && (ownOrigin(req) || req.headers.origin === SITE_ORIGIN))
    || (path === '/room' && ownOrigin(req) && (!isScreen || isCrew(req)))
    || (path === '/screen' && isCrew(req) && (ownOrigin(req) || SCREEN_ORIGINS.includes(req.headers.origin)));
  if (!allowed) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
  wss.handleUpgrade(req, socket, head, (ws) => ({ '/ws': onPhone, '/pixels': onSite, '/screen': onScreen, '/room': () => room.join(ws, isScreen) })[path](ws));
});
function onPhone(ws) {
  local.set(ws, null);
  ws.on('message', (raw) => {
    const answer = game.handle(parse(raw), local.get(ws));
    if (answer?.t === 'welcome') local.set(ws, answer.id);
    if (answer && ws.readyState === 1) ws.send(JSON.stringify(answer));
  });
  ws.on('error', () => {}); ws.on('close', () => local.delete(ws));
}
// The big screen of demo/ tells us each note, so Resolume plays along.
const room = createRoom(), screen = { people: 0, music: false };
setInterval(() => room.beat(), 4000);
let started = false;
function onScreen(ws) {
  const held = Array(9).fill(0); // so a closed page leaves no light on
  screens.add(ws);
  ws.on('message', (raw) => {
    const m = parse(raw);
    if (m?.t === 'stav') {
      screen.people = +m.ludia || 0; screen.music = m.hra === true;
      if (screen.music && !started) { started = true; game.setState('live'); } // only the first time, later PAUSE on /admin wins
    } else if (m?.t === 'hudba' && m.bpm >= 20 && m.bpm <= 500) light.beat(+m.bpm);
    else if (Number.isInteger(m?.trubica) && m.trubica >= 1 && m.trubica <= 8) {
      if (Number.isFinite(m.v) && m.on !== false && game.state === 'live') light.scroll(m.trubica, Math.min(1, Math.max(0, (m.v + 3) / 6)));
      if (m.t === 'ton') { held[m.trubica] = Math.max(0, held[m.trubica] + (m.on ? 1 : -1)); game.tone(m.trubica, m.on === true); }
    }
  });
  ws.on('error', () => {});
  ws.on('close', () => { held.forEach((n, slot) => { while (n-- > 0) game.tone(slot, false); }); screens.delete(ws); if (!screens.size) { screen.people = 0; screen.music = false; } });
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
    site: pixels.size, siteDraw: drawn, screen: { on: screens.size, ...screen }, roomPhones: room.phones.size,
  };
  before = { ...c, frames: artnet.frames };
  logMetric(metrics); broadcastState();
}, 1000);

server.on('error', (e) => { console.error(`Port ${PORT}: ${e.message}`); process.exit(1); });
server.listen(PORT, () => {
  console.log(`${FAKE ? 'FAKE MODE, no Resolume\n' : ''}Buttons:  http://localhost:${PORT}/\nAdmin:    http://localhost:${PORT}/admin\nDemo:     http://${publicHost()}/demo/   (big screen, open it on this computer or on ${RESOLUME})\nQR code:  ${PAGE}\nLogs:     ${DIR}`);
  relay.connect();
});
