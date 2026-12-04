import type { City3D } from '../three/city3d';
import { decode, encode, loadMe, toLook } from '../ui/looks';

/** The presence relay (relay/worker.js). Empty = play alone; the game works the same either way. */
const RELAY = (import.meta.env.VITE_RELAY_URL as string | undefined) ?? '';

type Msg =
  | { t: 'hello'; id: string; players: { id: string; x: number; z: number; m: boolean; n: string; l: number }[] }
  | { t: 'p'; id: string; x: number; z: number; m: boolean; n: string; l: number }
  | { t: 'bye'; id: string };

/**
 * See other players walking the same city. Sends where you are ~4×/s while you move and every 5 s
 * while you stand; reconnects with backoff. Returns a function that disconnects.
 */
export function joinCity(city: string, scene: City3D): () => void {
  if (!RELAY) return () => {};
  let ws: WebSocket | null = null;
  let stopped = false;
  let retry = 1000;
  let last = { x: NaN, z: NaN, at: 0 };
  const seen = new Set<string>();

  const connect = () => {
    if (stopped) return;
    ws = new WebSocket(`${RELAY.replace(/^http/, 'ws').replace(/\/$/, '')}/city/${city}`);
    ws.onopen = () => {
      retry = 1000;
      last = { x: NaN, z: NaN, at: 0 };
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data as string) as Msg;
      const show = (p: { id: string; x: number; z: number; m: boolean; n: string; l: number }) => {
        seen.add(p.id);
        scene.setOther(p.id, p.n, toLook(decode(p.l)), p.x, p.z, p.m);
      };
      if (m.t === 'hello') m.players.forEach(show);
      else if (m.t === 'p') show(m);
      else if (m.t === 'bye') {
        seen.delete(m.id);
        scene.removeOther(m.id);
      }
    };
    ws.onclose = () => {
      for (const id of seen) scene.removeOther(id);
      seen.clear();
      if (stopped) return;
      setTimeout(connect, retry);
      retry = Math.min(30000, retry * 2);
    };
  };

  const tick = setInterval(() => {
    if (ws?.readyState !== WebSocket.OPEN || document.hidden) return;
    const now = performance.now();
    const p = scene.meNow;
    const moved = Math.hypot(p.x - last.x, p.z - last.z) > 0.5 || Number.isNaN(last.x);
    if (!moved && now - last.at < 5000) return;
    const me = loadMe(); // read each time, so a new outfit shows up for others right away
    ws.send(JSON.stringify({ x: p.x, z: p.z, m: p.moving, n: me.name, l: encode(me) }));
    last = { x: p.x, z: p.z, at: now };
  }, 250);

  connect();
  return () => {
    stopped = true;
    clearInterval(tick);
    ws?.close();
  };
}
