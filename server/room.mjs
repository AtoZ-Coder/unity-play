// Local room for demo/: phones talk to the big screen through this server.
// Does the same job as the public MQTT server, without internet. No game rules in here.
const MAX_PHONES = 200, MAX_PER_SECOND = 60, MAX_LENGTH = 300;
const parse = (raw) => { try { const m = JSON.parse(raw); return m && typeof m === 'object' ? m : null; } catch { return null; } };

export function createRoom() {
  const screens = new Set(), phones = new Map(); // phones: ws -> { id, second, n }
  const say = (ws, text) => { if (ws.readyState === 1 && ws.bufferedAmount < 20000) ws.send(text); };
  const everyone = () => [...screens, ...phones.keys()];

  function fromPhone(ws, raw) {
    const p = phones.get(ws), now = Date.now();
    if (!p || raw.length > MAX_LENGTH) return;
    if (now - p.second >= 1000) { p.second = now; p.n = 0; }
    if (++p.n > MAX_PER_SECOND) return;
    const m = parse(raw);
    if (!m) return;
    if (typeof m.id === 'string') p.id = m.id;
    for (const s of screens) say(s, JSON.stringify(m));
  }
  function fromScreen(raw) { // with an id: only for that phone, saves a lot of Wi-Fi with many phones
    const m = parse(raw);
    if (m) for (const [ws, p] of phones) if (!m.id || p.id === m.id) say(ws, JSON.stringify(m));
  }

  return {
    screens, phones,
    join(ws, isScreen) {
      if (!isScreen && phones.size >= MAX_PHONES) { ws.close(1013, 'full'); return; }
      if (isScreen) screens.add(ws); else phones.set(ws, { id: null, second: 0, n: 0 });
      ws.alive = true;
      ws.on('pong', () => { ws.alive = true; });
      ws.on('message', (raw) => (isScreen ? fromScreen(raw) : fromPhone(ws, raw)));
      ws.on('error', () => {});
      ws.on('close', () => { screens.delete(ws); phones.delete(ws); });
    },
    // Call every few seconds. Drops dead connections; the empty message tells the page that the server lives.
    beat() {
      for (const ws of everyone()) {
        if (!ws.alive) { ws.terminate(); continue; }
        ws.alive = false; ws.ping(); say(ws, '{}');
      }
    },
  };
}
