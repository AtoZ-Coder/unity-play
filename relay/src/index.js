// UNITY relay. Passes messages between phones and the MacBook. No game rules.
// Phones: /ws?s=CODE   MacBook: /host?s=CODE with the secret HOST_KEY
import { DurableObject } from 'cloudflare:workers';

const MAX_PHONES = 100, MAX_LENGTH = 1024;
const PAUSED = JSON.stringify({ t: 'state', state: 'paused', players: 0 });

async function sameKey(a, b) { // compares hashes, so the time says nothing about the key
  const h = async (x) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(x)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return x.every((v, i) => v === y[i]);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), code = url.searchParams.get('s') ?? '';
    if (!/^[A-Z0-9]{4,12}$/.test(code)) return new Response('Missing show code', { status: 400 });
    if (url.pathname === '/host') {
      if (!env.HOST_KEY || !(await sameKey(req.headers.get('Authorization') ?? '', `Bearer ${env.HOST_KEY}`))) return new Response('Wrong key', { status: 401 });
    } else if (url.pathname !== '/ws') return new Response('Not found', { status: 404 });
    else if (req.headers.get('Origin') !== env.ALLOWED_ORIGIN) return new Response('Wrong origin', { status: 403 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 });
    return env.SHOW.get(env.SHOW.idFromName(code)).fetch(req);
  },
};

export class Show extends DurableObject { // one per show code
  host() { return this.ctx.getWebSockets('host').find((w) => w.readyState === 1); }
  phones() { return this.ctx.getWebSockets('phone'); }

  fetch(req) {
    if (new URL(req.url).pathname === '/host') {
      for (const old of this.ctx.getWebSockets('host')) old.close(1000, 'replaced');
      return this.accept('host', {});
    }
    const full = this.phones().length >= MAX_PHONES;
    return this.accept('phone', { c: crypto.randomUUID() }, full ? '{"t":"full"}' : this.host() ? null : PAUSED, full);
  }

  accept(tag, data, first, close) {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [tag]);
    server.serializeAttachment(data); // survives when Cloudflare puts the object to sleep
    if (first) server.send(first);
    if (close) server.close(1000, 'bye');
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, raw) {
    if (typeof raw !== 'string') return;
    if (this.ctx.getTags(ws).includes('phone')) {
      if (raw.length > MAX_LENGTH) return;
      let m; try { m = JSON.parse(raw); } catch { return; }
      const host = this.host(), { c } = ws.deserializeAttachment();
      if (host) host.send(JSON.stringify({ c, m })); else ws.send(PAUSED);
      return;
    }
    const byId = new Map(this.phones().map((p) => [p.deserializeAttachment().c, p]));
    for (const { c, m } of JSON.parse(raw)) {
      const text = JSON.stringify(m);
      if (c === '*') { for (const p of byId.values()) this.say(p, text); } else if (byId.has(c)) this.say(byId.get(c), text);
    }
  }

  say(ws, text) { try { ws.send(text); } catch { /* phone left */ } }

  webSocketClose(ws) {
    if (this.ctx.getTags(ws).includes('host')) { if (!this.host()) for (const p of this.phones()) this.say(p, PAUSED); return; }
    this.host()?.send(JSON.stringify({ c: ws.deserializeAttachment().c, gone: true }));
  }

  webSocketError(ws) { this.webSocketClose(ws); }
}
