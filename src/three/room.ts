import * as THREE from 'three';
import type { Prop } from '../engine/day';

export type { Prop };

/**
 * Inside a place: a papercraft room seen from above, front wall cut away like a dollhouse.
 * Each room has named props (bed, desk, stove…); an activity names the prop it happens at, so
 * tapping the stove cooks and tapping the bed rests. Units match the paper people (about 17 tall).
 */

interface Piece { prop?: Prop; at: [number, number]; build: () => THREE.Object3D }
interface RoomDef { title: string; floor: number; wall: number; pieces: Piece[] }

export const W = 110, D = 70, H = 30;

const box = (w: number, h: number, d: number, color: number, x = 0, y = h / 2, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color, flatShading: true }));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
};
const group = (...os: THREE.Object3D[]) => new THREE.Group().add(...os);

// Furniture, folded from paper blocks.
const bed = () => group(box(18, 4, 26, 0x8a6a4a), box(17, 2.5, 25, 0xf4efe6, 0, 5), box(17, 1.2, 15, 0x7fa3c9, 0, 6.6, 4.5), box(12, 2, 5, 0xffffff, 0, 7, -9));
const desk = (screen = 0x2c3440) => group(box(20, 1.2, 10, 0xb08a62, 0, 8), ...[-9, 9].flatMap((x) => [box(1, 8, 1, 0x6b5440, x, 4, -4), box(1, 8, 1, 0x6b5440, x, 4, 4)]), box(7, 5, 0.6, screen, 0, 11.5, -2.5), box(4, 6, 4, 0x3b4a5e, 0, 3, 8));
const stove = () => group(box(28, 9, 10, 0xe9e2d4), box(8, 0.6, 8, 0x3a3a3a, -7, 9.3), box(3, 2, 3, 0xc8102e, -7, 10.6), box(8, 6, 1, 0xa9c4df, 6, 13, -4.6));
const sofa = () => group(box(22, 5, 9, 0x6f8f6a), box(22, 7, 3, 0x5d7a59, 0, 6, -4), box(3, 7, 9, 0x5d7a59, -11, 3.5), box(3, 7, 9, 0x5d7a59, 11, 3.5), box(16, 9, 1, 0x1f2430, 0, 4.5, 16), box(14, 7, 0.4, 0x5c7fa6, 0, 4.8, 15.6));
const shelf = (fill = [0xc8102e, 0x1d2b44, 0xe0a37c, 0x6f8f6a]) => {
  const g = group(box(24, 16, 6, 0x9b7a56));
  for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) g.add(box(2.8, 3.6, 4, fill[(r + i) % fill.length]!, -9 + i * 3.6, 3 + r * 5, 1.2));
  return g;
};
const counter = (top = 0xe9e2d4) => group(box(22, 9, 8, 0x9b7a56), box(23, 1, 9, top, 0, 9.5), box(5, 4, 1, 0x2c3440, 6, 12, 0));
const board = (face = 0xf8f6f0) => group(box(30, 16, 1, 0x6b5440, 0, 14), box(28, 14, 0.4, face, 0, 14, 0.7), box(6, 10, 4, 0x9b7a56, 0, 5, 10));
const office = () => group(box(16, 18, 1, 0xcfd8de, -8, 9, 0).rotateY(Math.PI / 2) as THREE.Object3D, desk(0x5c7fa6), box(3, 8, 3, 0x6f8f6a, 9, 4, -6));
const table = () => group(box(26, 1.2, 14, 0xb08a62, 0, 8), box(2, 8, 2, 0x6b5440, 0, 4), ...[-9, 0, 9].flatMap((x) => [box(4, 5, 4, 0x3b4a5e, x, 2.5, -10), box(4, 5, 4, 0x3b4a5e, x, 2.5, 10)]));
const stage = () => group(box(28, 3, 16, 0x5a2f2f), box(0.6, 12, 0.6, 0x222222, 0, 9), box(1.4, 1.4, 1.4, 0x222222, 0, 15.5), box(6, 9, 5, 0x1d2b44, -9, 7.5, -4), box(5, 7, 5, 0x1d2b44, 9, 6.5, -4));
const windowPiece = (sky = 0x9fc7e6) => group(box(30, 18, 1, 0xf4efe6, 0, 15), box(28, 16, 0.4, sky, 0, 15, 0.7), box(1, 16, 0.6, 0xf4efe6, 0, 15, 0.9));
const fridge = () => group(box(12, 20, 9, 0xdfe9ee), box(11, 0.4, 0.4, 0x8a9aa6, 0, 12, 4.6), ...[0xe0a37c, 0x6f8f6a, 0xc8102e].map((c, i) => box(3, 3, 2, c, -3 + i * 3, 6, 3.6)));
const bench = () => group(box(24, 1.5, 6, 0x5c7fa6, 0, 4.5), ...[-10, 10].map((x) => box(1.5, 4.5, 5, 0x3b4a5e, x, 2.25)));
const plant = () => group(box(4, 4, 4, 0xb8563f), new THREE.Mesh(new THREE.IcosahedronGeometry(4, 0), new THREE.MeshLambertMaterial({ color: 0x6f9a5a, flatShading: true })).translateY(8));
const rug = (color: number) => box(30, 0.3, 20, color, 0, 0.15);

const ROOMS: Record<string, RoomDef> = {
  home: { title: 'Your apartment', floor: 0xc9a77c, wall: 0xf1e6d2, pieces: [
    { prop: 'bed', at: [-36, -18], build: bed },
    { prop: 'desk', at: [-2, -26], build: () => desk() },
    { prop: 'stove', at: [34, -27], build: stove },
    { prop: 'sofa', at: [10, 2], build: sofa },
    { at: [10, 6], build: () => rug(0xd9b38c) },
    { at: [-48, 22], build: plant },
  ] },
  campus: { title: 'Library and classrooms', floor: 0xb89a74, wall: 0xe9e1d0, pieces: [
    { prop: 'shelf', at: [-40, -28], build: () => shelf() },
    { prop: 'board', at: [4, -32], build: () => board() },
    { prop: 'counter', at: [38, -22], build: () => counter() },
    { prop: 'office', at: [40, 14], build: office },
    { prop: 'desk', at: [-26, 6], build: () => desk() },
    { at: [0, 8], build: () => desk() },
    { at: [-26, 22], build: () => desk() },
  ] },
  work: { title: 'The office', floor: 0x9aa3ab, wall: 0xe4e8ea, pieces: [
    { prop: 'desk', at: [-32, -22], build: () => desk(0x5c7fa6) },
    { at: [-8, -22], build: () => desk(0x5c7fa6) },
    { prop: 'table', at: [22, -10], build: table },
    { prop: 'counter', at: [-36, 18], build: () => counter(0xc8102e) },
    { at: [44, 22], build: plant },
    { at: [44, -28], build: plant },
  ] },
  market: { title: 'The market', floor: 0xd8ccb4, wall: 0xf2ece0, pieces: [
    { prop: 'shelf', at: [-30, -6], build: () => shelf([0xe8b48c, 0xc8102e, 0xf2c94c, 0x6f9a5a]) },
    { at: [0, -6], build: () => shelf([0xf2c94c, 0x6f9a5a, 0xe0a37c, 0x5c7fa6]) },
    { prop: 'fridge', at: [-44, -28], build: fridge },
    { prop: 'stove', at: [24, -27], build: stove },
    { prop: 'counter', at: [34, 18], build: () => counter(0xc8102e) },
  ] },
  downtown: { title: 'A café downtown', floor: 0x8a6a4a, wall: 0xe6d6bc, pieces: [
    { prop: 'counter', at: [-34, -24], build: () => counter(0x2c3440) },
    { prop: 'stage', at: [28, -22], build: stage },
    { prop: 'board', at: [-4, -32], build: () => board(0xd9e7c2) },
    { prop: 'table', at: [-18, 12], build: table },
    { at: [26, 16], build: table },
  ] },
  hospital: { title: 'The hospital', floor: 0xdfe7ea, wall: 0xf4f7f8, pieces: [
    { prop: 'bed', at: [-34, -20], build: bed },
    { at: [-8, -20], build: bed },
    { prop: 'counter', at: [34, 16], build: () => counter(0x7fa3c9) },
    { prop: 'board', at: [26, -32], build: () => board(0xe4f3ea) },
    { prop: 'desk', at: [-30, 16], build: () => desk(0x5c7fa6) },
    { at: [46, -26], build: plant },
  ] },
  teashop: { title: 'Your bubble tea shop', floor: 0xe8d2b8, wall: 0xfbefe2, pieces: [
    { prop: 'counter', at: [-20, -24], build: () => counter(0xf2a7c3) },
    { prop: 'fridge', at: [-46, -28], build: fridge },
    { prop: 'board', at: [10, -32], build: () => board(0xfff1db) },
    { prop: 'table', at: [20, 12], build: table },
    { at: [-30, 18], build: bench },
    { at: [46, 24], build: plant },
  ] },
  iso: { title: 'International Student Office', floor: 0xd9dfe4, wall: 0xf3f4ef, pieces: [
    { prop: 'counter', at: [-30, -24], build: () => counter(0x1f4e9e) },
    { prop: 'board', at: [10, -32], build: () => board(0xeef3fa) },
    { prop: 'bench', at: [24, 14], build: bench },
    { at: [-20, 14], build: bench },
    { at: [44, -26], build: plant },
  ] },
  hall: { title: 'Fellowship hall', floor: 0xb08a62, wall: 0xf1e6d2, pieces: [
    { prop: 'table', at: [-20, -4], build: table },
    { at: [16, -4], build: table },
    { prop: 'stage', at: [30, -26], build: stage },
    { at: [-38, -28], build: () => counter(0xe9e2d4) },
    { at: [44, 22], build: plant },
  ] },
  // Six to a room: three bunks (two beds stacked), one long desk, and a hot plate that isn't allowed.
  dorm: { title: 'Dorm room, six beds', floor: 0xcfc3ad, wall: 0xe9eef0, pieces: [
    { prop: 'bed', at: [-38, -20], build: () => group(bed(), bed().translateY(14)) },
    { at: [-14, -20], build: () => group(bed(), bed().translateY(14)) },
    { at: [10, -20], build: () => group(bed(), bed().translateY(14)) },
    { prop: 'desk', at: [36, -26], build: () => desk() },
    { prop: 'sofa', at: [20, 14], build: () => group(box(26, 4, 8, 0x8a6a4a, 0, 2), box(4, 6, 4, 0x3b4a5e, -8, 3, 8), box(4, 6, 4, 0x3b4a5e, 8, 3, 8)) },
    { at: [-36, 20], build: () => box(14, 1, 6, 0x9fc7e6, 0, 0.5) },
  ] },
  cram: { title: '考研 cram school', floor: 0xd6d2c8, wall: 0xf6f3ea, pieces: [
    { prop: 'board', at: [0, -32], build: () => board(0xf8f6f0) },
    { prop: 'desk', at: [-30, 0], build: () => desk() },
    ...[-10, 10, 30].map((x) => ({ at: [x, 0] as [number, number], build: () => desk() })),
    ...[-30, -10, 10, 30].map((x) => ({ at: [x, 20] as [number, number], build: () => desk() })),
  ] },
  corner: { title: 'People’s Park', floor: 0x9ed283, wall: 0xdfe9d2, pieces: [
    { prop: 'board', at: [-20, -26], build: () => group(...[-10, 0, 10].map((x) => box(8, 0.6, 8, [0xc8102e, 0x1f4e9e, 0xf2c94c][(x / 10 + 1) | 0]!, x, 12))) },
    { at: [16, -26], build: () => group(...[-10, 0, 10].map((x) => box(8, 0.6, 8, [0x6f8f6a, 0xc8102e, 0x1d2b44][(x / 10 + 1) | 0]!, x, 12))) },
    { prop: 'bench', at: [24, 16], build: bench },
    { at: [-26, 16], build: bench },
    { at: [44, -28], build: plant },
    { at: [-46, 26], build: plant },
  ] },
  station: { title: 'Shanghai Railway Station', floor: 0xcfd3d6, wall: 0xeef0f1, pieces: [
    { prop: 'bench', at: [-24, 10], build: bench },
    { at: [10, 10], build: bench },
    { prop: 'board', at: [20, -32], build: () => board(0x1d2b44) },
    { prop: 'counter', at: [-30, -22], build: () => counter(0xc8102e) },
    { at: [44, 24], build: plant },
  ] },
  airport: { title: 'Arrivals hall', floor: 0xcfd3d6, wall: 0xeef0f1, pieces: [
    { prop: 'window', at: [-14, -34], build: () => windowPiece() },
    { prop: 'counter', at: [34, -20], build: () => counter(0x5c7fa6) },
    { prop: 'board', at: [24, -32], build: () => board(0x1d2b44) },
    { prop: 'bench', at: [-26, 8], build: bench },
    { at: [0, 8], build: bench },
  ] },
};

/** Does this place's room have that prop? (Content check: every activity must have somewhere to happen.) */
export const roomHas = (kind: string, prop: Prop) => !!ROOMS[kind]?.pieces.some((p) => p.prop === prop);

/** Where you stand to use a prop: just in front of it, toward the open side of the room. */
const stand = (at: [number, number]): [number, number] => [at[0], Math.min(D / 2 - 6, at[1] + 12)];

export interface Room {
  group: THREE.Group;
  title: string;
  /** Props in the room, with where to stand to use each. */
  props: Map<Prop, { x: number; z: number; stand: [number, number] }>;
  door: [number, number];
  guest: [number, number];
}

export function buildRoom(kind: string, origin: THREE.Vector3): Room | null {
  const def = ROOMS[kind];
  if (!def) return null;
  const g = new THREE.Group();
  g.position.copy(origin);
  g.add(box(W, 1, D, def.floor, 0, -0.5));
  // Three walls; the front one is cut away so the camera can look in.
  g.add(box(W, H, 1.5, def.wall, 0, H / 2, -D / 2), box(1.5, H, D, def.wall, -W / 2, H / 2), box(1.5, H, D, def.wall, W / 2, H / 2));
  g.add(box(W + 2, 1.5, 2, 0x9b7a56, 0, H, -D / 2), box(2, 1.5, D, 0x9b7a56, -W / 2, H), box(2, 1.5, D, 0x9b7a56, W / 2, H));
  // The door out, in the right wall near the front.
  const door: [number, number] = [W / 2 - 4, D / 2 - 10];
  g.add(box(1, 20, 12, 0x7a5a3c, W / 2 - 1, 10, door[1]));
  const props = new Map<Prop, { x: number; z: number; stand: [number, number] }>();
  for (const p of def.pieces) {
    const o = p.build();
    o.position.set(p.at[0], 0, p.at[1]);
    g.add(o);
    if (p.prop) props.set(p.prop, { x: p.at[0], z: p.at[1], stand: stand(p.at) });
  }
  return { group: g, title: def.title, props, door: [door[0] - 6, door[1]], guest: [6, 20] };
}

/** A small tag over a prop: emoji and what you can do there. Tap it (or the prop) to do it. */
export function propTag(text: string, accent: boolean): THREE.Sprite {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const px = 40;
  g.font = `700 ${px}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + 44;
  c.width = w;
  c.height = 72;
  g.font = `700 ${px}px "Plus Jakarta Sans", system-ui, sans-serif`;
  g.fillStyle = accent ? '#c8102e' : '#fffaf0';
  g.strokeStyle = '#1d2b44';
  g.lineWidth = 4;
  g.beginPath();
  g.roundRect(2, 2, w - 4, 68, 30);
  g.fill();
  g.stroke();
  g.fillStyle = accent ? '#fff' : '#1d2b44';
  g.textBaseline = 'middle';
  g.fillText(text, 22, 38);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  s.renderOrder = 12;
  s.scale.set((5 * w) / 72, 5, 1);
  return s;
}
