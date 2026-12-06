import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** A sports or play place from OpenStreetMap: k = golf | play | pitch | track | pool, s = sport, p = flat x,z outline. */
export interface Leisure {
  k: 'golf' | 'play' | 'pitch' | 'track' | 'pool';
  s: string;
  p: number[];
}

type Pt = [number, number];
const pts = (flat: number[]): Pt[] => flat.reduce<Pt[]>((a, v, i) => (i % 2 ? a : [...a, [v, flat[i + 1]!]]), []);
const centroid = (ps: Pt[]): Pt => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
const area = (ps: Pt[]) => Math.abs(ps.reduce((s, a, i) => { const b = ps[(i + 1) % ps.length]!; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
const inset = (ps: Pt[], k: number): Pt[] => { const [cx, cz] = centroid(ps); return ps.map(([x, z]) => [cx + (x - cx) * k, cz + (z - cz) * k]); };

/** The long axis of an outline: direction of its longest edge, plus half-length and half-width along it. */
function axis(ps: Pt[]): { c: Pt; dir: Pt; len: number; wid: number } {
  let best = 0, dir: Pt = [1, 0];
  ps.forEach((a, i) => {
    const b = ps[(i + 1) % ps.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > best) (best = l), (dir = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]);
  });
  const c = centroid(ps);
  let len = 0, wid = 0;
  for (const [x, z] of ps) {
    const dx = x - c[0], dz = z - c[1];
    len = Math.max(len, Math.abs(dx * dir[0] + dz * dir[1]));
    wid = Math.max(wid, Math.abs(-dx * dir[1] + dz * dir[0]));
  }
  return { c, dir, len, wid };
}

function inside(x: number, z: number, ps: Pt[]): boolean {
  let ok = false;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const [xi, zi] = ps[i]!, [xj, zj] = ps[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ok = !ok;
  }
  return ok;
}

const flatShape = (ps: Pt[], y: number) => {
  const s = new THREE.Shape(ps.map(([x, z]) => new THREE.Vector2(x, -z)));
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, y, 0);
};
/** A box placed in the world, turned to face `dir`. */
const block = (w: number, h: number, d: number, x: number, y: number, z: number, dir: Pt = [1, 0]) =>
  new THREE.BoxGeometry(w, h, d).rotateY(-Math.atan2(dir[1], dir[0])).translate(x, y, z);
const along = (c: Pt, dir: Pt, t: number, s = 0): Pt => [c[0] + dir[0] * t - dir[1] * s, c[1] + dir[1] * t + dir[0] * s];

/**
 * Surface heights. Parks are slabs 0.6 thick, and OSM nests places (a field inside a track inside a
 * park), so each layer sits clearly above the one below it. Otherwise they flicker into each other.
 * A pitch sits under the track, so a field drawn as big as its track doesn't paint over the lanes.
 */
const Y = { golf: 0.8, pitch: 0.9, play: 1.0, track: 1.1, infield: 1.3, court: 1.5, pool: 1.8 };
const LINE = 0.15;

const SURFACE: Record<string, number> = {
  tennis: 0x5f9a72, pickleball: 0x5f9a72, basketball: 0xd29a62, beachvolleyball: 0xe8d39c, volleyball: 0xd29a62,
  skateboard: 0xb9b6ae, boules: 0xe2cf9e, baseball: 0x86b86b, softball: 0x86b86b,
};

/**
 * Sports and play places, drawn as what they are: courts with lines and a net, fields with goals,
 * hoops, red running tracks, blue pools, playgrounds with a slide, swings and a climbing frame, and the
 * golf course with greens, flags and sand. Everything is merged into a handful of meshes.
 */
export function buildLeisure(list: Leisure[]): THREE.Group {
  const parts = new Map<number, THREE.BufferGeometry[]>();
  const add = (color: number, g: THREE.BufferGeometry) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute('uv');
    (parts.get(color) ?? parts.set(color, []).get(color)!).push(ng);
  };
  const lines: number[] = [];
  const loop = (ps: Pt[], y: number) => ps.forEach((a, i) => { const b = ps[(i + 1) % ps.length]!; lines.push(a[0], y, a[1], b[0], y, b[1]); });
  const seg = (a: Pt, b: Pt, y: number) => lines.push(a[0], y, a[1], b[0], y, b[1]);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  for (const l of list) {
    const ps = pts(l.p);
    if (ps.length < 3) continue;
    const ax = axis(ps);
    if (l.k === 'pool') {
      add(0x5cb8e6, flatShape(ps, Y.pool));
      loop(ps, Y.pool + LINE);
      if (l.s === 'swimming' && ax.wid > 6) for (let s = -ax.wid + 2.5; s < ax.wid - 1; s += 2.5) seg(along(ax.c, ax.dir, -ax.len * 0.9, s), along(ax.c, ax.dir, ax.len * 0.9, s), Y.pool + LINE);
    } else if (l.k === 'track') {
      add(0xb8563f, flatShape(ps, Y.track));
      add(0x86b86b, flatShape(inset(ps, 0.74), Y.infield));
      for (const k of [0.82, 0.9, 0.97]) loop(inset(ps, k), Y.track + LINE);
    } else if (l.k === 'pitch') {
      const surf = SURFACE[l.s] ?? 0x7fb069;
      add(surf, flatShape(ps, Y.pitch));
      if (l.s === 'tennis' || l.s === 'pickleball') add(0x4d7aa6, flatShape(inset(ps, 0.72), Y.court));
      loop(inset(ps, 0.9), Y.court + LINE);
      seg(along(ax.c, ax.dir, 0, -ax.wid * 0.9), along(ax.c, ax.dir, 0, ax.wid * 0.9), Y.court + LINE);
      if (/tennis|pickleball|volleyball/.test(l.s)) {
        add(0xf4f1ea, block(0.25, 1.1, ax.wid * 2, ax.c[0], 0.85, ax.c[1], ax.dir));
      } else if (l.s === 'basketball') {
        for (const e of [-1, 1]) {
          const [x, z] = along(ax.c, ax.dir, e * ax.len * 0.88);
          add(0x4a4a4a, block(0.3, 4, 0.3, x, 2, z));
          const [bx, bz] = along(ax.c, ax.dir, e * ax.len * 0.84);
          add(0xf4f1ea, block(0.2, 1.4, 2, bx, 3.8, bz, ax.dir));
          const [rx, rz] = along(ax.c, ax.dir, e * ax.len * 0.8);
          add(0xe0662f, new THREE.TorusGeometry(0.5, 0.08, 4, 10).rotateX(Math.PI / 2).translate(rx, 3.3, rz));
        }
      } else if (/soccer|football|multi|athletics|rugby|^$/.test(l.s) && ax.len > 12) {
        loop([along(ax.c, ax.dir, -3, -3), along(ax.c, ax.dir, 3, -3), along(ax.c, ax.dir, 3, 3), along(ax.c, ax.dir, -3, 3)], Y.court + LINE);
        for (const e of [-1, 1]) {
          const t = e * ax.len * 0.9;
          for (const s of [-3.6, 3.6]) {
            const [x, z] = along(ax.c, ax.dir, t, s);
            add(0xf4f1ea, block(0.35, 2.6, 0.35, x, 1.3, z));
          }
          const [x, z] = along(ax.c, ax.dir, t);
          add(0xf4f1ea, block(0.35, 0.35, 7.6, x, 2.6, z, ax.dir));
        }
      } else if (l.s === 'baseball' || l.s === 'softball') {
        const [x, z] = along(ax.c, ax.dir, -ax.len * 0.25);
        add(0xc99a66, new THREE.CircleGeometry(Math.min(ax.wid, ax.len) * 0.45, 4).rotateX(-Math.PI / 2).rotateY(Math.PI / 4).translate(x, Y.court, z));
      }
    } else if (l.k === 'play') {
      add(0xe6c48c, flatShape(ps, Y.play));
      const s = Math.max(0.6, Math.min(1.4, Math.sqrt(area(ps)) / 25));
      const [cx, cz] = ax.c;
      const d = ax.dir;
      // Slide: ladder tower, platform and a sloped red chute.
      const [sx, sz] = along(ax.c, d, -4 * s, -2 * s);
      add(0x3f7cc0, block(2 * s, 0.3, 2 * s, sx, 3 * s, sz, d));
      for (const [a, b] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) {
        const [px, pz] = along([sx, sz], d, a! * s, b! * s);
        add(0xe0b84a, block(0.25, 3 * s, 0.25, px, 1.5 * s, pz));
      }
      const chute = new THREE.BoxGeometry(5 * s, 0.25, 1.4 * s).rotateZ(-0.55);
      const [hx, hz] = along([sx, sz], d, 2.6 * s);
      add(0xd94a3d, chute.rotateY(-Math.atan2(d[1], d[0])).translate(hx, 1.6 * s, hz));
      // Swings: an A-frame bar with two seats.
      const [wx, wz] = along(ax.c, d, 4 * s, 2 * s);
      add(0x3f7cc0, block(6 * s, 0.3, 0.3, wx, 3.6 * s, wz, d));
      for (const e of [-1, 1]) for (const f of [-1, 1]) {
        const [px, pz] = along([wx, wz], d, e * 3 * s, f * 0.9 * s);
        add(0x3f7cc0, block(0.25, 3.7 * s, 0.25, px, 1.8 * s, pz));
      }
      for (const e of [-1, 1]) {
        const [px, pz] = along([wx, wz], d, e * 1.2 * s);
        add(0xd94a3d, block(0.9 * s, 0.15, 0.6 * s, px, 1.1 * s, pz, d));
        add(0x6b6b6b, block(0.06, 2.4 * s, 0.06, px, 2.3 * s, pz));
      }
      // A little climbing dome.
      add(0xe0b84a, new THREE.SphereGeometry(1.8 * s, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2).translate(cx + d[1] * 4 * s, Y.play, cz - d[0] * 4 * s));
    } else if (l.k === 'golf') {
      add(0x8cc56b, flatShape(ps, Y.golf));
      // Greens with flags, and sand bunkers, scattered inside the real course outline.
      const x0 = Math.min(...ps.map((p) => p[0])), x1 = Math.max(...ps.map((p) => p[0]));
      const z0 = Math.min(...ps.map((p) => p[1])), z1 = Math.max(...ps.map((p) => p[1]));
      const spot = (): Pt | null => {
        for (let i = 0; i < 40; i++) {
          const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
          if (inside(x, z, ps)) return [x, z];
        }
        return null;
      };
      const holes = Math.max(1, Math.min(6, Math.round(area(ps) / 6000)));
      for (let h = 0; h < holes; h++) {
        const g = spot();
        if (!g) continue;
        add(0xa6db86, new THREE.CircleGeometry(7, 14).rotateX(-Math.PI / 2).translate(g[0], Y.golf + 0.2, g[1]));
        add(0xf4f1ea, block(0.25, 6, 0.25, g[0], 3, g[1]));
        const flag = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 6, 0, 0, 4.6, 0, 2.4, 5.3, 0], 3));
        flag.computeVertexNormals();
        add(0xd94a3d, flag.translate(g[0], 0, g[1]));
      }
      for (let b = 0; b < holes * 2; b++) {
        const g = spot();
        if (g) add(0xecdcaa, new THREE.CircleGeometry(4 + rnd() * 3, 10).scale(1.5, 1, 1).rotateX(-Math.PI / 2).rotateY(rnd() * Math.PI).translate(g[0], Y.golf + 0.1, g[1]));
      }
    }
  }

  const group = new THREE.Group();
  for (const [color, gs] of parts) {
    const m = new THREE.Mesh(mergeGeometries(gs), new THREE.MeshLambertMaterial({ color, flatShading: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    m.receiveShadow = true;
    m.castShadow = gs.length < 400;
    group.add(m);
  }
  if (lines.length) {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })));
  }
  return group;
}

/**
 * A hip roof for a small building: each wall edge slopes up to a ridge point over the middle.
 * Footprint is the flat x,z outline (as in the world file); h = wall height.
 */
export function hipRoof(flat: number[], h: number, height?: number): THREE.BufferGeometry | null {
  const ps = pts(flat);
  if (ps.length < 3 || (!height && ps.length > 8)) return null;
  const a = axis(ps);
  const rise = height ?? Math.min(4.5, Math.max(1.6, a.wid * 0.7));
  const [cx, cz] = a.c;
  const v: number[] = [];
  ps.forEach((p, i) => {
    const q = ps[(i + 1) % ps.length]!;
    // Eaves stick out a little past the walls.
    const eave = height ? 1 : 1.06; // a real pyramid has no eaves
    const e = (r: Pt): Pt => [cx + (r[0] - cx) * eave, cz + (r[1] - cz) * eave];
    const [px, pz] = e(p), [qx, qz] = e(q);
    v.push(px, h, pz, qx, h, qz, cx, h + rise, cz);
  });
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Windows on walls: rows of slightly darker paper panes, by floor (every 3.4 m) and bay (every 3 m).
 * Patches a building material so it draws them from world position; roofs and the ground floor stay plain.
 */
export function addWindows(mat: THREE.MeshLambertMaterial): void {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nvarying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normalize(mat3(modelMatrix) * normal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nvarying vec3 vWN;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (abs(vWN.y) < 0.5 && vWP.y > 2.4) {
          float along = abs(vWN.x) > abs(vWN.z) ? vWP.z : vWP.x;
          float fl = fract(vWP.y / 3.4), bay = fract(along / 3.0);
          float pane = step(0.32, fl) * step(fl, 0.82) * step(0.22, bay) * step(bay, 0.78);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.5, 0.6), pane * 0.45);
        }`,
      );
  };
}
