import { rand } from '../engine/rng';
import type { City, Place } from '../engine/types';

const NS = 'http://www.w3.org/2000/svg';
/** World size of every map, in SVG units. City data uses a 0..100 × 0..70 grid, so ×10. */
export const W = 1000;
export const H = 700;

export const PLACE_EMOJI: Record<Place, string> = {
  campus: '🎓',
  home: '🏠',
  work: '💼',
  market: '🥟',
  airport: '✈️',
  downtown: '🏙️',
};

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

function text(x: number, y: number, s: string, cls: string): SVGTextElement {
  const t = svg('text', { x, y, class: cls, 'text-anchor': 'middle' });
  t.textContent = s;
  return t;
}

/** A postage stamp: perforated white edge, inked frame, emoji, and a name label under it. */
function tile(x: number, y: number, emoji: string, name: string, size: number, cls: string, k = 1, labelAbove = false): SVGGElement {
  const g = svg('g', { class: cls, transform: `translate(${x} ${y}) scale(${k})` });
  const h = size / 2;
  g.append(
    svg('rect', { x: -h + 3, y: -h + 5, width: size, height: size, class: 'tile-shadow' }),
    svg('rect', { x: -h, y: -h, width: size, height: size, class: 'tile' }),
    // Perforations: dots in the map's own colour bite into the stamp's edge.
    svg('rect', { x: -h, y: -h, width: size, height: size, class: 'perf', 'stroke-dasharray': `0 ${size / 7}` }),
    svg('rect', { x: -h + size * 0.12, y: -h + size * 0.12, width: size * 0.76, height: size * 0.76, class: 'frame' }),
    text(0, size * 0.17, emoji, 'tile-emoji'),
  );
  const w = name.length * (size > 50 ? 8.4 : 7.2) + 20;
  const py = labelAbove ? -h - 8 - (size > 50 ? 26 : 22) : h + 8;
  g.append(svg('rect', { x: -w / 2, y: py, width: w, height: size > 50 ? 26 : 22, rx: 4, class: 'tag' }), text(0, py + (size > 50 ? 18 : 15.5), name, size > 50 ? 'pill-text big' : 'pill-text'));
  return g;
}

export const SEASON_CLASS = ['fall', 'winter', 'spring', 'summer'] as const;

/** A hidden consequence made visible: a stitched red line from the choice to where it caught up with you. */
export interface Thread {
  from: Place | null;
  to: Place;
}

function threadPath(city: City, t: Thread): string {
  const a = city.places[t.from ?? 'airport'], b = city.places[t.to];
  const [x1, y1, x2, y2] = [a.x * 10, a.y * 10, b.x * 10, b.y * 10];
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  // Bow the line sideways; a loop if both ends are the same place.
  const bow = len < 5 ? 0 : Math.min(160, len * 0.35);
  const mx = (x1 + x2) / 2 - ((y2 - y1) / len) * bow, my = (y1 + y2) / 2 + ((x2 - x1) / len) * bow;
  return len < 5 ? `M${x1} ${y1} c 90 -120 -90 -120 0 0` : `M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}`;
}

function hash(s: string): number {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h | 0;
}

/** Procedural city: road grid, blocks with buildings or parks, water on top, then landmarks and the game's places. */
export function cityWorld(city: City, active: Place | null, season: number, visited: Place[] = [], threads: Thread[] = [], event: Place | null = null): SVGSVGElement {
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: `world-svg city ${SEASON_CLASS[season % 4]}`, role: 'img', 'aria-label': `Map of ${city.name}` });
  let seed = hash(city.id);
  const r = () => {
    const [v, s] = rand(seed);
    seed = s;
    return v;
  };
  root.append(svg('rect', { width: W, height: H, class: 'land' }));

  const xs = [0];
  while (xs[xs.length - 1]! < W) xs.push(xs[xs.length - 1]! + 120 + r() * 60);
  const ys = [0];
  while (ys[ys.length - 1]! < H) ys.push(ys[ys.length - 1]! + 100 + r() * 50);
  const blocks = svg('g');
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      const x0 = xs[i]! + 12, y0 = ys[j]! + 12, bw = xs[i + 1]! - xs[i]! - 24, bh = ys[j + 1]! - ys[j]! - 24;
      const kind = r();
      if (kind < 0.22) {
        blocks.append(svg('rect', { x: x0, y: y0, width: bw, height: bh, rx: 6, class: 'park' }));
        for (let k = 0; k < 6; k++) blocks.append(svg('circle', { cx: x0 + 10 + r() * (bw - 20), cy: y0 + 10 + r() * (bh - 20), r: 7 + r() * 6, class: `tree t${k % 3}` }));
      } else {
        blocks.append(svg('rect', { x: x0, y: y0, width: bw, height: bh, rx: 6, class: 'lot' }));
        const n = 2 + Math.floor(r() * 4);
        for (let k = 0; k < n; k++) {
          const w = 18 + r() * 34, h = 16 + r() * 28;
          const x = x0 + 4 + r() * Math.max(1, bw - w - 8), y = y0 + 4 + r() * Math.max(1, bh - h - 8);
          blocks.append(svg('rect', { x: x + 3, y: y + 4, width: w, height: h, rx: 3, class: 'bldg-shadow' }), svg('rect', { x, y, width: w, height: h, rx: 3, class: `bldg b${Math.floor(r() * 4)}` }));
        }
        if (r() < 0.5) blocks.append(svg('circle', { cx: x0 + r() * bw, cy: y0 + bh, r: 6 + r() * 4, class: `tree t${j % 3}` }));
      }
    }
  }
  const roads = svg('g', { class: 'roads' });
  for (const x of xs) roads.append(svg('line', { x1: x, y1: 0, x2: x, y2: H }));
  for (const y of ys) roads.append(svg('line', { x1: 0, y1: y, x2: W, y2: y }));
  const cars = svg('g');
  for (let k = 0; k < 14; k++) {
    const vertical = r() < 0.5;
    const line = vertical ? xs[1 + Math.floor(r() * (xs.length - 2))]! : ys[1 + Math.floor(r() * (ys.length - 2))]!;
    const at = r() * (vertical ? H : W);
    const [cx, cy] = vertical ? [line - 4, at] : [at, line - 4];
    cars.append(svg('rect', { x: cx, y: cy, width: vertical ? 8 : 14, height: vertical ? 14 : 8, rx: 2, class: `car c${k % 3}` }));
  }
  root.append(roads, blocks, cars);
  const water = svg('path', { d: city.water, transform: 'scale(10)', class: 'water', 'fill-rule': 'evenodd' });
  root.append(svg('path', { d: city.water, transform: 'scale(10)', class: 'shore', 'fill-rule': 'evenodd' }), water);

  const stitches = svg('g', { class: 'threads' });
  for (const t of threads) {
    const d = threadPath(city, t);
    stitches.append(svg('path', { d, class: 'thread-under' }), svg('path', { d, class: 'thread' }));
  }

  for (const l of city.landmarks) root.append(tile(l.x * 10, l.y * 10, l.emoji, l.name, 40, 'landmark'));
  root.append(stitches);
  for (const [id, p] of Object.entries(city.places) as [Place, City['places'][Place]][]) {
    const on = id === active;
    const g = tile(p.x * 10, p.y * 10, PLACE_EMOJI[id], p.name.split(' · ')[1] ?? p.name, 56, `place${on ? ' on' : ''}${visited.includes(id) ? ' visited' : ''}`);
    if (on) g.prepend(svg('circle', { cx: 0, cy: 0, r: 52, class: 'ring' }));
    if (id === event) {
      // This season's event waits here.
      g.append(svg('circle', { cx: 30, cy: -30, r: 17, class: 'event-dot' }), text(30, -23, '!', 'event-mark'));
    }
    g.setAttribute('data-place', id);
    root.append(g);
  }
  return root;
}

// Hand-traced outline of the lower 48 (lon, lat), clockwise from Cape Flattery. Original work; simplified on purpose.
const US: [number, number][] = [
  [-124.7, 48.4], [-123.0, 49.0], [-95.2, 49.0], [-95.15, 49.38], [-94.8, 48.8], [-91.5, 48.1], [-89.6, 48.0],
  [-90.0, 46.6], [-87.5, 46.5], [-84.6, 46.5], [-84.4, 46.0], [-82.5, 45.3], [-82.4, 43.0], [-83.0, 42.3],
  [-81.0, 42.2], [-79.0, 42.8], [-79.0, 43.3], [-76.3, 43.5], [-75.0, 44.9], [-71.5, 45.0], [-70.0, 46.7],
  [-69.2, 47.45], [-68.0, 47.3], [-67.8, 45.7], [-67.0, 44.8], [-68.8, 44.4], [-70.2, 43.7], [-70.8, 42.9],
  [-71.0, 42.3], [-70.0, 41.8], [-70.6, 41.5], [-71.9, 41.3], [-73.6, 41.0], [-74.0, 40.6], [-74.0, 40.0],
  [-74.9, 38.9], [-75.1, 38.3], [-75.6, 37.5], [-76.0, 37.0], [-75.5, 35.7], [-75.5, 35.2], [-76.5, 34.7],
  [-77.9, 33.9], [-79.2, 33.2], [-80.0, 32.6], [-81.1, 31.9], [-81.4, 30.4], [-80.6, 28.4], [-80.1, 26.7],
  [-80.4, 25.2], [-81.1, 25.1], [-81.8, 26.1], [-82.6, 27.6], [-82.6, 28.8], [-83.6, 29.9], [-84.4, 30.0],
  [-85.4, 29.7], [-86.5, 30.4], [-88.1, 30.6], [-89.6, 30.2], [-89.2, 29.2], [-90.2, 29.1], [-91.5, 29.5],
  [-93.8, 29.7], [-94.8, 29.3], [-96.6, 28.1], [-97.4, 27.0], [-97.2, 25.95], [-99.1, 26.4], [-99.5, 27.5],
  [-100.3, 28.3], [-101.0, 29.8], [-102.4, 29.8], [-103.1, 29.0], [-104.5, 29.6], [-106.5, 31.8], [-108.2, 31.8],
  [-108.2, 31.33], [-111.1, 31.33], [-114.8, 32.5], [-117.1, 32.5], [-118.5, 34.0], [-120.6, 34.5],
  [-121.9, 36.6], [-122.5, 37.7], [-123.0, 38.0], [-123.8, 39.8], [-124.4, 40.4], [-124.1, 41.9], [-124.5, 42.8],
  [-124.0, 46.2], [-124.1, 47.0],
];
/** Lon/lat → the same 1000×700 world, with ocean margins. */
export const project = (lon: number, lat: number): [number, number] => [40 + (lon + 125) * 15.4, 70 + (50 - lat) * 19.6];

const DECOR: [string, number, number][] = [
  ['🏔️', -110, 44], ['🌵', -112, 34], ['🌽', -95, 42], ['🗽', -74.2, 41.6], ['🌲', -121, 46], ['🎰', -115.5, 37.2],
  ['🤠', -101, 33.5], ['🍑', -84, 32.8], ['🏜️', -107, 36.5], ['🌾', -99, 39.5], ['🦬', -103, 45.5], ['🍊', -81.5, 28.3],
];

export interface Pin {
  id: string;
  city: City;
  label: string;
  dim: boolean;
}

/** Offer pins on the US. Wayfinding only; every pin is also a button in the sheet. */
export function usWorld(pins: Pin[], selected: string | null, onPick: (id: string) => void): SVGSVGElement {
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'world-svg us', role: 'img', 'aria-label': 'Map of the United States with your offers' });
  root.append(svg('rect', { width: W, height: H, class: 'ocean' }));
  for (let k = 0; k < 18; k++) root.append(svg('path', { d: `M${(k * 137) % 960} ${(k * 251) % 680} q8 -6 16 0 t16 0`, class: 'wave' }));
  const d = 'M' + US.map((p) => project(...p).map((n) => n.toFixed(1)).join(',')).join('L') + 'Z';
  root.append(svg('path', { d, class: 'us-shadow', transform: 'translate(6 10)' }), svg('path', { d, class: 'us-land' }));
  for (const [e, lon, lat] of DECOR) {
    const [x, y] = project(lon, lat);
    root.append(text(x, y, e, 'decor'));
  }
  for (const pin of pins) {
    const [x, y] = project(pin.city.lon, pin.city.lat);
    // If another pin sits just below, put this label on top so they don't collide.
    const crowded = pins.some((o) => {
      const [ox, oy] = project(o.city.lon, o.city.lat);
      return o !== pin && Math.abs(ox - x) < 160 && oy > y && oy - y < 220;
    });
    const g = tile(x, y, pin.dim ? '🔒' : pin.city.emoji, pin.label, 60, `pin${pin.dim ? ' dim' : ''}${pin.id === selected ? ' on' : ''}`, 1.9, crowded);
    if (pin.id === selected) g.prepend(svg('circle', { cx: 0, cy: 0, r: 56, class: 'ring' }));
    g.setAttribute('aria-hidden', 'true');
    g.addEventListener('click', () => onPick(pin.id));
    root.append(g);
  }
  return root;
}

/** Fit the whole world inside the band between the HUD and the sheet (used for the US map). */
export function fit(world: HTMLElement, top: number, bottom: number): void {
  const vw = window.innerWidth;
  const h = Math.max(120, bottom - top);
  const s = Math.min(vw / W, h / H) * 1.04;
  world.style.transform = `translate(${(vw - W * s) / 2}px, ${top + (h - H * s) / 2}px) scale(${s})`;
}

/** Point the camera at (x, y) in world units, scaled to cover the viewport, keeping the focus above the sheet. */
export function aim(world: HTMLElement, x: number, y: number, zoom: number, focusY = 0.32): void {
  const vw = window.innerWidth, vh = window.innerHeight;
  const s = Math.max(vw / W, vh / H) * zoom;
  const tx = Math.min(0, Math.max(vw - W * s, vw / 2 - x * s));
  // The bottom of the map may rise to just above the sheet, so places near the bottom edge stay reachable.
  const ty = Math.min(0, Math.max(Math.min(vh - H * s, vh * 0.45 - H * s), vh * focusY - y * s));
  world.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
  view = { tx, ty, s };
}

/** The last camera transform, to turn a tap on the screen into a point on the map. */
export let view = { tx: 0, ty: 0, s: 1 };
export const toWorld = (cx: number, cy: number): [number, number] => [(cx - view.tx) / view.s, (cy - view.ty) / view.s];
