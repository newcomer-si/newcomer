/**
 * Newcomer presence relay: who's walking where, per city. No accounts, no chat, nothing stored.
 *
 * One Durable Object per city holds the open WebSockets (hibernating, so an empty city costs nothing).
 * Client → relay: {x, z, m, n, l}  (position in world meters, moving?, display name, look index)
 * Relay → client: {t:'hello', id, players:[...]} once, then {t:'p', id, ...} and {t:'bye', id}.
 *
 * Runs on the Cloudflare Workers free plan at newcomer-relay.<account>.workers.dev.
 */

const ORIGINS = [/^https:\/\/newcomer-si\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
const MAX_PLAYERS = 100;
const MIN_GAP_MS = 90; // at most ~10 updates a second per player

const num = (v) => (Number.isFinite(+v) ? Math.max(-20000, Math.min(20000, Math.round(+v * 10) / 10)) : 0);

export class Room {
  constructor(state) {
    this.state = state;
  }

  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected a websocket', { status: 426 });
    const open = this.state.getWebSockets();
    if (open.length >= MAX_PLAYERS) return new Response('city is full', { status: 503 });
    const [client, server] = Object.values(new WebSocketPair());
    const id = crypto.randomUUID().slice(0, 8);
    this.state.acceptWebSocket(server);
    server.serializeAttachment({ id, at: 0, p: null });
    const players = open.map((ws) => ws.deserializeAttachment()).filter((a) => a && a.p).map((a) => ({ id: a.id, ...a.p }));
    server.send(JSON.stringify({ t: 'hello', id, players }));
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > 300) return;
    let m;
    try {
      m = JSON.parse(msg);
    } catch {
      return;
    }
    const a = ws.deserializeAttachment();
    const now = Date.now();
    if (!a || now - a.at < MIN_GAP_MS) return;
    a.at = now;
    a.p = { x: num(m.x), z: num(m.z), m: !!m.m, n: String(m.n ?? '').replace(/[^\p{L}\p{N} .'-]/gu, '').slice(0, 16), l: (Number(m.l) | 0) & 0x3fffff };
    ws.serializeAttachment(a);
    this.broadcast(ws, { t: 'p', id: a.id, ...a.p });
  }

  webSocketClose(ws) {
    this.leave(ws);
  }

  webSocketError(ws) {
    this.leave(ws);
  }

  leave(ws) {
    const a = ws.deserializeAttachment();
    if (a) this.broadcast(ws, { t: 'bye', id: a.id });
  }

  broadcast(from, data) {
    const out = JSON.stringify(data);
    for (const ws of this.state.getWebSockets()) {
      if (ws === from) continue;
      try {
        ws.send(out);
      } catch {
        // closing; its own close event says goodbye
      }
    }
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const city = /^\/city\/([a-z-]{1,24})$/.exec(url.pathname)?.[1];
    if (!city) return new Response('Newcomer presence relay. Map data © OpenStreetMap contributors.', { headers: { 'content-type': 'text/plain' } });
    const origin = req.headers.get('Origin') ?? '';
    if (!ORIGINS.some((r) => r.test(origin))) return new Response('forbidden', { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(city)).fetch(req);
  },
};
