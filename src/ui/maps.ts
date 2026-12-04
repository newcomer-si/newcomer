import type { City, Place } from '../engine/types';

const NS = 'http://www.w3.org/2000/svg';

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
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

const project = (lon: number, lat: number): [number, number] => [(lon + 125) * 16.3, (50 - lat) * 20.6];

export interface Pin {
  id: string;
  city: City;
  label: string;
  dim: boolean;
}

/** Offer pins on the US. The map is wayfinding only; every pin is also a button in the list below it. */
export function usMap(pins: Pin[], selected: string | null, onPick: (id: string) => void): SVGSVGElement {
  const root = svg('svg', { viewBox: '0 0 960 540', class: 'map us-map', role: 'img', 'aria-label': 'Map of the United States with your offers' });
  root.append(svg('path', { d: 'M' + US.map((p) => project(...p).map((n) => n.toFixed(1)).join(',')).join('L') + 'Z', class: 'land' }));
  for (const pin of pins) {
    const [x, y] = project(pin.city.lon, pin.city.lat);
    const g = svg('g', { class: `pin${pin.dim ? ' dim' : ''}${pin.id === selected ? ' on' : ''}`, 'aria-hidden': 'true' });
    g.append(svg('circle', { cx: x, cy: y, r: pin.id === selected ? 16 : 11 }));
    const t = svg('text', { x: x + (pin.city.lon < -100 ? 22 : -22), y: y + 6, 'text-anchor': pin.city.lon < -100 ? 'start' : 'end' });
    t.textContent = pin.label;
    g.append(t);
    g.addEventListener('click', () => onPick(pin.id));
    root.append(g);
  }
  return root;
}

/** The city as a game board. `active` glows; `visited` get a pin (used on the recap). */
export function cityMap(city: City, active: Place | null, visited: Place[] = []): SVGSVGElement {
  const root = svg('svg', { viewBox: '0 0 100 70', class: 'map city-map', role: 'img', 'aria-label': `Map of ${city.name}` });
  root.append(svg('rect', { x: 0, y: 0, width: 100, height: 70, class: 'ground' }), svg('path', { d: city.water, class: 'water' }));
  const home = city.places.home;
  for (const p of Object.values(city.places)) if (p !== home) root.append(svg('line', { x1: home.x, y1: home.y, x2: p.x, y2: p.y, class: 'road' }));
  for (const [id, p] of Object.entries(city.places) as [Place, City['places'][Place]][]) {
    const on = id === active;
    const g = svg('g', { class: `place${on ? ' on' : ''}${visited.includes(id) ? ' visited' : ''}` });
    if (on) g.append(svg('circle', { cx: p.x, cy: p.y, r: 5.5, class: 'glow' }));
    g.append(svg('circle', { cx: p.x, cy: p.y, r: on ? 2.6 : 1.8 }));
    const right = p.x < 70;
    const t = svg('text', { x: p.x + (right ? 3.5 : -3.5), y: p.y + 1.2, 'text-anchor': right ? 'start' : 'end' });
    t.textContent = p.name.split(' · ')[1] ?? p.name;
    g.append(t);
    root.append(g);
  }
  return root;
}
