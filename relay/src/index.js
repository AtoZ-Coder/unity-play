// UNITY relay. Passes messages between phones and the MacBook. No game rules.
// Phones: /ws?s=CODE and /api/...?s=CODE   MacBook: /host?s=CODE with the secret HOST_KEY
import { DurableObject } from 'cloudflare:workers';

const MAX_PHONES = 100, MAX_LENGTH = 1024;
const PAUSED = JSON.stringify({ t: 'state', state: 'paused', players: 0 }), ENDED = JSON.stringify({ t: 'ended' });

async function sameKey(a, b) { // compares hashes, so the time says nothing about the key
  const h = async (x) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(x)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return x.every((v, i) => v === y[i]);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), code = url.searchParams.get('s') ?? '', origin = req.headers.get('Origin');
    const cors = { 'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN, 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (!/^[A-Z0-9]{4,12}$/.test(code)) return new Response('Missing show code', { status: 400, headers: cors });
    if (url.pathname === '/host') {
      if (!env.HOST_KEY || !(await sameKey(req.headers.get('Authorization') ?? '', `Bearer ${env.HOST_KEY}`))) return new Response('Wrong key', { status: 401 });
    } else if (url.pathname !== '/ws' && !url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    else if (origin !== env.ALLOWED_ORIGIN) return new Response('Wrong origin', { status: 403 });
    const res = await env.SHOW.get(env.SHOW.idFromName(code)).fetch(req);
    if (res.webSocket) return res;
    return new Response(res.body, { status: res.status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  },
};

export class Show extends DurableObject { // one per show code
  waiting = new Map(); // web requests waiting for the MacBook

  host() { return this.ctx.getWebSockets('host').find((w) => w.readyState === 1); }
  phones() { return this.ctx.getWebSockets('phone'); }

  async fetch(req) {
    const { pathname } = new URL(req.url), ws = req.headers.get('Upgrade') === 'websocket';
    if (pathname === '/host') {
      if (!ws) return new Response('WebSocket only', { status: 426 });
      for (const old of this.ctx.getWebSockets('host')) old.close(1000, 'replaced');
      await this.ctx.storage.delete('ended');
      return this.accept('host', {});
    }
    const ended = await this.ctx.storage.get('ended');
    if (pathname === '/ws') {
      if (!ws) return new Response('WebSocket only', { status: 426 });
      const full = this.phones().length >= MAX_PHONES, id = crypto.randomUUID().slice(0, 8);
      return this.accept('phone', { c: id }, ended ? ENDED : full ? '{"t":"full"}' : this.host() ? null : PAUSED, ended || full);
    }
    if (ended) return new Response(ENDED);
    const host = this.host();
    if (!host) return new Response(PAUSED);
    const type = pathname.slice(5), c = `h${crypto.randomUUID().slice(0, 8)}`;
    let m = { t: 'state', id: new URL(req.url).searchParams.get('id') };
    if (req.method === 'POST') {
      const raw = await req.text();
      if (raw.length > MAX_LENGTH || !['join', 'press', 'report'].includes(type)) return new Response('{"error":"bad request"}', { status: 400 });
      try { m = { ...JSON.parse(raw), t: type }; } catch { return new Response('{"error":"bad request"}', { status: 400 }); }
    }
    const answer = await new Promise((done) => {
      this.waiting.set(c, done);
      setTimeout(() => done(null), 1000);
      host.send(JSON.stringify({ c, m, once: true }));
    });
    this.waiting.delete(c);
    return new Response(JSON.stringify(answer ?? (type === 'press' ? { t: 'ack', n: m.n, r: 'off' } : JSON.parse(PAUSED))));
  }

  accept(tag, data, first, close) {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [tag]);
    server.serializeAttachment(data); // survives when Cloudflare puts the object to sleep
    if (first) server.send(first);
    if (close) server.close(1000, 'bye');
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string') return;
    if (this.ctx.getTags(ws).includes('phone')) {
      if (raw.length > MAX_LENGTH) return;
      let m; try { m = JSON.parse(raw); } catch { return; }
      const host = this.host(), { c } = ws.deserializeAttachment();
      if (host) host.send(JSON.stringify({ c, m })); else ws.send(PAUSED);
      return;
    }
    const data = JSON.parse(raw);
    if (data.end) {
      await this.ctx.storage.put('ended', true);
      for (const p of this.phones()) { p.send(ENDED); p.close(1000, 'ended'); }
      return;
    }
    const byId = new Map(this.phones().map((p) => [p.deserializeAttachment().c, p]));
    for (const { c, m } of data) {
      const text = JSON.stringify(m);
      if (c === '*') { for (const p of byId.values()) this.say(p, text); } else if (this.waiting.has(c)) this.waiting.get(c)(m);
      else if (byId.has(c)) this.say(byId.get(c), text);
    }
  }

  say(ws, text) { try { ws.send(text); } catch { /* phone left */ } }

  webSocketClose(ws) {
    if (this.ctx.getTags(ws).includes('host')) { if (!this.host()) for (const p of this.phones()) this.say(p, PAUSED); return; }
    this.host()?.send(JSON.stringify({ c: ws.deserializeAttachment().c, gone: true }));
  }

  webSocketError(ws) { this.webSocketClose(ws); }
}
