import * as THREE from 'three';
import { LOOKS } from '../ui/looks';
import { GOUACHE, Gouache, TREE_COLORS } from './gouache';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** The compact world file made by scripts/osm_to_world.py. Map data © OpenStreetMap contributors (ODbL). */
export interface World {
  attribution: string;
  origin: [number, number];
  buildings: number[][]; // [height, x1, z1, x2, z2, ...]
  roads: number[][]; // [width, x1, z1, ...]
  parks: number[][];
  /** University campuses (e.g. Georgia Tech), tinted on the ground. */
  campus?: number[][];
  water: number[][];
  rail: number[][];
  stations: { name: string; x: number; z: number }[];
  /** Names to show: tier 0 always, 1 at mid zoom, 2 close up. */
  labels?: { name: string; x: number; z: number; y: number; tier: number; street?: boolean }[];
  graph: { nodes: number[][]; edges: number[][] };
}

export interface Sign {
  id: string;
  label: string;
  emoji: string;
  x: number;
  z: number;
  event?: boolean;
  key?: number;
}

/** Paper colours per season: ground, park, roads, buildings (4 tints), creases. */
const PAPER = [
  { ground: 0xe9dcbf, campus: 0xe3cfa8, park: 0xdc9a4c, road: 0x9c948a, water: 0x6fa3c6, b: [0xf6ecd9, 0xe0a37c, 0xa9bfa0, 0x9db3c8], sky: 0xf1e2c8 }, // fall
  { ground: 0xf3f5f6, campus: 0xe8ecef, park: 0xe2eaee, road: 0xa3a9b0, water: 0x7fa8c6, b: [0xfbfbf9, 0xd7c7c0, 0xc5d1cc, 0xb9c8d8], sky: 0xe6edf2 }, // winter
  { ground: 0xe3edd3, campus: 0xd9e6c4, park: 0x9ed283, road: 0xa19c92, water: 0x79bde3, b: [0xfbf1f1, 0xf0b9c4, 0xc4dfae, 0xb3cbe6], sky: 0xf2efe0 }, // spring
  { ground: 0xd9e7c2, campus: 0xcfe0b3, park: 0x7fc266, road: 0x9e978c, water: 0x5fb0e3, b: [0xf8f0e1, 0xe8b48c, 0xb6d39f, 0xa9c4df], sky: 0xedf2e2 }, // summer
];

/** A soft paper grain, drawn once. */
function paperTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = 225 + Math.floor(Math.random() * 30);
    g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.35)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function shapeOf(flat: number[], from = 0): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = from; i < flat.length; i += 2) {
    // Shape (x, y) is rotated onto the ground later, so y = -z.
    if (i === from) s.moveTo(flat[i]!, -flat[i + 1]!);
    else s.lineTo(flat[i]!, -flat[i + 1]!);
  }
  return s;
}

/** A flat strip along a polyline: the streets. */
function ribbon(flat: number[], width: number, y: number): THREE.BufferGeometry | null {
  const pos: number[] = [];
  const h = width / 2;
  for (let i = 1; i + 3 < flat.length; i += 2) {
    const [x1, z1, x2, z2] = [flat[i]!, flat[i + 1]!, flat[i + 2]!, flat[i + 3]!];
    const len = Math.hypot(x2 - x1, z2 - z1) || 1;
    const nx = (-(z2 - z1) / len) * h, nz = ((x2 - x1) / len) * h;
    pos.push(x1 + nx, y, z1 + nz, x1 - nx, y, z1 - nz, x2 + nx, y, z2 + nz, x2 + nx, y, z2 + nz, x1 - nx, y, z1 - nz, x2 - nx, y, z2 - nz);
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export interface Look {
  shirt: string;
  pants: string;
  skin: string;
  hair: string;
  backpack?: string;
}

/** One face texture per skin tone: two eyes and a small smile, drawn on paper. */
const faces = new Map<string, THREE.CanvasTexture>();
function face(skin: string): THREE.CanvasTexture {
  let t = faces.get(skin);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = skin;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#1d1a18';
  g.beginPath();
  g.arc(21, 30, 4.5, 0, Math.PI * 2);
  g.arc(43, 30, 4.5, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#1d1a18';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(32, 40, 9, 0.2 * Math.PI, 0.8 * Math.PI);
  g.stroke();
  g.fillStyle = 'rgba(230,110,110,0.35)';
  g.fillRect(11, 38, 8, 5);
  g.fillRect(45, 38, 8, 5);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  faces.set(skin, t);
  return t;
}

/**
 * A papercraft person: folded-paper blocks for legs, shoes, torso, arms, head and hair, plus a face.
 * userData.limbs holds the pivots that swing when they walk. About 27 units tall (people are drawn a
 * little larger than life so you can find them in the city).
 */
function paperPerson(look: Look, edges = false): THREE.Group {
  const mat = (color: string) => new THREE.MeshLambertMaterial({ color, flatShading: true });
  const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.castShadow = true;
    if (edges) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color: 0x3a2f25, transparent: true, opacity: 0.5 })));
    return mesh;
  };
  const g = new THREE.Group();
  const pivot = (x: number, y: number) => {
    const p = new THREE.Group();
    p.position.set(x, y, 0);
    g.add(p);
    return p;
  };
  // Legs and shoes, hanging from the hips.
  const legs = [-2, 2].map((x) => {
    const hip = pivot(x, 11);
    const leg = box(3.2, 10, 3.2, mat(look.pants));
    leg.position.y = -5;
    const shoe = box(3.6, 1.8, 5, mat('#2b2622'));
    shoe.position.set(0, -10.2, 0.8);
    hip.add(leg, shoe);
    return hip;
  });
  const torso = box(8.4, 9.5, 4.8, mat(look.shirt));
  torso.position.y = 15.6;
  g.add(torso);
  // Arms and hands, hanging from the shoulders.
  const arms = [-5.6, 5.6].map((x) => {
    const sh = pivot(x, 19.6);
    const arm = box(2.6, 8.6, 2.6, mat(look.shirt));
    arm.position.y = -4.3;
    const hand = box(2.4, 2.2, 2.4, mat(look.skin));
    hand.position.y = -9.6;
    sh.add(arm, hand);
    return sh;
  });
  // Head: the face is drawn on the front side.
  const skin = mat(look.skin);
  const front = new THREE.MeshLambertMaterial({ map: face(look.skin) });
  const head = box(6.8, 6.8, 6.2, [skin, skin, skin, skin, front, skin]);
  head.position.y = 24.2;
  const hair = box(7.2, 2.4, 6.8, mat(look.hair));
  hair.position.y = 28;
  const back = box(7.2, 4.6, 1.4, mat(look.hair));
  back.position.set(0, 25.6, -3.4);
  g.add(head, hair, back);
  if (look.backpack) {
    const bag = box(6.4, 7.4, 3, mat(look.backpack));
    bag.position.set(0, 15.8, -3.9);
    g.add(bag);
  }
  g.userData.limbs = { legs, arms };
  return g;
}

/** Swing arms and legs while walking; stand still otherwise. */
function animateWalk(p: THREE.Object3D, t: number, moving: boolean): void {
  const limbs = p.userData.limbs as { legs: THREE.Group[]; arms: THREE.Group[] } | undefined;
  if (!limbs) return;
  const a = moving ? Math.sin(t * 11) * 0.6 : 0;
  limbs.legs[0]!.rotation.x = a;
  limbs.legs[1]!.rotation.x = -a;
  limbs.arms[0]!.rotation.x = -a * 0.8;
  limbs.arms[1]!.rotation.x = a * 0.8;
}



/** "Peachtree Street Northeast" → "Peachtree St NE", the way people say it. */
function shortStreet(n: string): string {
  return n
    .replace(/ Northeast$/, ' NE').replace(/ Northwest$/, ' NW').replace(/ Southeast$/, ' SE').replace(/ Southwest$/, ' SW')
    .replace(/\bStreet\b/, 'St').replace(/\bAvenue\b/, 'Ave').replace(/\bBoulevard\b/, 'Blvd').replace(/\bParkway\b/, 'Pkwy')
    .replace(/\bDrive\b/, 'Dr').replace(/\bRoad\b/, 'Rd').replace(/\bJunior\b/, 'Jr');
}

/** Layer for text (tags, signs): in gouache mode it's drawn after the paint, so it stays sharp. */
const TEXT = 1;

/** A paper name tag (buildings, parks) or inked street name, as a sprite that always faces you. */
function nameTag(text: string, street: boolean, tier: number): THREE.Sprite {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const px = 44;
  const font = street ? `italic 600 ${px}px "Fraunces", Georgia, serif` : `700 ${px}px "Plus Jakarta Sans", system-ui, sans-serif`;
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 36;
  c.width = w;
  c.height = 72;
  g.font = font;
  g.textBaseline = 'middle';
  if (street) {
    g.lineWidth = 10;
    g.strokeStyle = 'rgba(255,250,240,0.95)';
    g.strokeText(text, 18, 38);
    g.fillStyle = '#4a3f33';
  } else {
    g.fillStyle = tier === 0 ? '#1d2b44' : '#fffaf0';
    g.beginPath();
    g.roundRect(3, 6, w - 6, 60, 8);
    g.fill();
    g.strokeStyle = tier === 0 ? '#fffaf0' : '#1d2b44';
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = tier === 0 ? '#fffaf0' : '#1d2b44';
  }
  g.fillText(text, 18, 38);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.userData.aspect = w / 72;
  s.center.set(0.5, 0);
  s.layers.set(TEXT);
  return s;
}

/** A folded paper airplane: two wings and a keel. */
function paperPlane(): THREE.Mesh {
  const v = [0, 0, -30, -26, 0, 22, 0, 0, 22, 0, 0, -30, 0, 0, 22, 26, 0, 22, 0, 0, -30, 0, -9, 22, 0, 0, 22];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, flatShading: true }));
  m.castShadow = true;
  return m;
}

/** A signpost card with an emoji and a name, so places read from far away. */
function signpost(s: Sign): THREE.Group {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 200;
  const g = c.getContext('2d')!;
  g.fillStyle = s.event ? '#c8102e' : '#fffaf0';
  g.fillRect(0, 0, 512, 200);
  g.strokeStyle = s.event ? '#ffffff' : '#1d2b44';
  g.lineWidth = 10;
  g.strokeRect(8, 8, 496, 184);
  g.font = '96px serif';
  g.textBaseline = 'middle';
  g.fillText(s.emoji, 26, 104);
  g.fillStyle = s.event ? '#ffffff' : '#1d2b44';
  g.font = '700 52px "Fraunces", Georgia, serif';
  const label = s.key ? `${s.key}  ${s.label}` : s.label;
  // Shrink the label until it fits the card.
  let size = 56;
  do g.font = `700 ${size--}px "Fraunces", Georgia, serif`;
  while (g.measureText(label).width > 350 && size > 24);
  g.fillText(label, 140, 104);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.BoxGeometry(2.5, 70, 2.5), new THREE.MeshLambertMaterial({ color: 0x1d2b44 }));
  pole.position.y = 35;
  pole.castShadow = true;
  const card = new THREE.Mesh(new THREE.PlaneGeometry(110, 43), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  card.position.y = 90;
  card.name = 'card';
  card.layers.set(TEXT);
  group.add(pole, card);
  if (s.event) {
    // A big paper ❗ that bobs over today's event, so you can spot it from across the city.
    const b = document.createElement('canvas');
    b.width = b.height = 128;
    const bg = b.getContext('2d')!;
    bg.fillStyle = '#c8102e';
    bg.beginPath();
    bg.arc(64, 64, 58, 0, Math.PI * 2);
    bg.fill();
    bg.strokeStyle = '#fffaf0';
    bg.lineWidth = 8;
    bg.stroke();
    bg.fillStyle = '#fffaf0';
    bg.font = '900 92px "Plus Jakarta Sans", system-ui, sans-serif';
    bg.textAlign = 'center';
    bg.textBaseline = 'middle';
    bg.fillText('!', 64, 70);
    const bt = new THREE.CanvasTexture(b);
    bt.colorSpace = THREE.SRGBColorSpace;
    const bang = new THREE.Sprite(new THREE.SpriteMaterial({ map: bt, depthTest: false, transparent: true }));
    bang.scale.set(46, 46, 1);
    bang.position.y = 150;
    bang.renderOrder = 8;
    bang.name = 'bang';
    bang.layers.set(TEXT);
    group.add(bang);
  }
  group.position.set(s.x, 0, s.z);
  group.userData.id = s.id;
  return group;
}

export class City3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(35, 1, 5, 9000);
  readonly controls: MapControls;
  private mats: { ground: THREE.MeshLambertMaterial; campus: THREE.MeshLambertMaterial; park: THREE.MeshLambertMaterial; road: THREE.MeshLambertMaterial; water: THREE.MeshLambertMaterial; b: THREE.MeshLambertMaterial[] };
  /** You: navy shirt and a red backpack (you're a student, at least at first). */
  private me: THREE.Group = paperPerson({ shirt: '#1d2b44', pants: '#3b4a5e', skin: '#f2d2b4', hair: '#1a1411', backpack: '#c8102e' }, true);
  /** A glowing ring and a YOU tag, so you can always find yourself. */
  private meRing = new THREE.Mesh(new THREE.RingGeometry(8, 10.5, 40), new THREE.MeshBasicMaterial({ color: 0xc8102e, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  private meTag = nameTag('YOU', false, 0);
  /** Paper people and cars on the real streets, near wherever you're looking. */
  private crowd: { obj: THREE.Object3D; from: number; to: number; t: number; speed: number; car: boolean }[] = [];
  private npc = paperPerson({ shirt: '#c8102e', pants: '#2d2f36', skin: '#d9a57c', hair: '#2a1a12' }, true);
  private guest: THREE.Group | null = null;
  private crowns: THREE.InstancedMesh<THREE.IcosahedronGeometry, THREE.MeshLambertMaterial> | null = null;
  /** Other real players, gliding toward where the server last saw them. */
  private others = new Map<string, { obj: THREE.Group; tag: THREE.Sprite; to: THREE.Vector3; moving: boolean; off: [number, number] }>();
  private signs = new THREE.Group();
  private adj: number[][] = [];
  private path: THREE.Vector3[] = [];
  private pathT = 0;
  private pathLen = 0;
  private speed = 0;
  private done: (() => void) | null = null;
  private follow = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private tags: { sprite: THREE.Sprite; tier: number; base: number }[] = [];
  private flyRun: { from: THREE.Vector3; fromTarget: THREE.Vector3; to: THREE.Vector3; t: number; resolve: () => void } | null = null;
  private pin: THREE.Mesh | null = null;
  private introRun: { plane: THREE.Mesh; to: THREE.Vector3; t: number; resolve: () => void } | null = null;
  private style: 'paper' | 'gouache' = 'paper';
  private gouache: Gouache | null = null;
  private season = 0;
  onSign: (id: string) => void = () => {};
  onFrame: () => void = () => {};

  constructor(private host: HTMLElement, private world: World) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.append(this.renderer.domElement);
    const grain = paperTexture();
    grain.repeat.set(60, 60);
    this.mats = {
      ground: new THREE.MeshLambertMaterial({ map: grain }),
      campus: new THREE.MeshLambertMaterial({ map: grain }),
      park: new THREE.MeshLambertMaterial({ map: grain }),
      road: new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
      water: new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
      b: [0, 1, 2, 3].map(() => new THREE.MeshLambertMaterial({ flatShading: true })),
    };
    this.build();
    this.scene.add(new THREE.HemisphereLight(0xfffaf0, 0xb8a888, 1.6));
    const sun = new THREE.DirectionalLight(0xfff3dd, 2.2);
    sun.position.set(-600, 900, 400);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -1400, right: 1400, top: 1400, bottom: -1400, far: 3000 });
    this.scene.add(sun);
    this.scene.add(this.me, this.npc, this.signs);
    this.meRing.rotation.x = -Math.PI / 2;
    this.meTag.scale.set(26 * this.meTag.userData.aspect, 26, 1);
    (this.meTag.material as THREE.SpriteMaterial).depthTest = false;
    this.meTag.renderOrder = 10;
    this.scene.add(this.meRing, this.meTag);
    this.populate();
    this.npc.visible = false;
    this.camera.layers.enableAll();
    this.raycaster.layers.enableAll();
    this.camera.position.set(0, 700, 700);
    this.controls = new MapControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, maxPolarAngle: 1.25, minDistance: 60, maxDistance: 2600, screenSpacePanning: false });
    this.setSeason(0);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.renderer.domElement.addEventListener('pointerup', (e) => this.tap(e));
    this.renderer.domElement.addEventListener('pointerdown', (e) => (this.downAt = [e.clientX, e.clientY]));
    this.renderer.setAnimationLoop(() => this.frame());
  }

  private downAt: [number, number] = [0, 0];

  /**
   * Trees: scattered inside the real parks and along smaller streets (OSM has no individual trees here,
   * so these are placed, not mapped). Seeded, so the same trees stand in the same spots every visit.
   */
  private plantTrees(): void {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const spots: [number, number][] = [];
    const inside = (x: number, z: number, p: number[]) => {
      let ok = false;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
        if (p[i + 1]! > z !== p[j + 1]! > z && x < ((p[j]! - p[i]!) * (z - p[i + 1]!)) / (p[j + 1]! - p[i + 1]!) + p[i]!) ok = !ok;
      return ok;
    };
    for (const p of this.world.parks) {
      const xs = p.filter((_, i) => i % 2 === 0), zs = p.filter((_, i) => i % 2 === 1);
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      const want = Math.min(400, Math.round(((x1 - x0) * (z1 - z0)) / 700));
      for (let k = 0, tries = 0; k < want && tries < want * 4; tries++) {
        const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
        if (inside(x, z, p)) (spots.push([x, z]), k++);
      }
    }
    // Street trees: every ~28 m along narrower streets, on one side.
    for (const r of this.world.roads) {
      const width = r[0]!;
      if (width > 8 || spots.length > 6000) continue;
      for (let i = 1; i + 3 < r.length; i += 2) {
        const ax = r[i]!, az = r[i + 1]!, bx = r[i + 2]!, bz = r[i + 3]!;
        const len = Math.hypot(bx - ax, bz - az);
        const nx = -(bz - az) / (len || 1), nz = (bx - ax) / (len || 1);
        for (let t = 14; t < len; t += 28) {
          if (rnd() < 0.35) continue;
          const side = rnd() < 0.5 ? 1 : -1;
          spots.push([ax + ((bx - ax) * t) / len + nx * side * (width / 2 + 3), az + ((bz - az) * t) / len + nz * side * (width / 2 + 3)]);
        }
      }
    }
    const n = spots.length;
    const trunks = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 9, 1.2).translate(0, 4.5, 0), new THREE.MeshLambertMaterial({ color: 0x7a5a3e }), n);
    const crownGeo = new THREE.IcosahedronGeometry(1, 0).scale(5, 10, 5).translate(0, 15, 0);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshLambertMaterial({ flatShading: true }), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    spots.forEach(([x, z], i) => {
      const k = 0.7 + rnd() * 0.7;
      v.set(x, 0, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
      sc.set(k, k * (0.85 + rnd() * 0.5), k);
      m.compose(v, q, sc);
      trunks.setMatrixAt(i, m);
      crowns.setMatrixAt(i, m);
      crowns.setColorAt(i, new THREE.Color(0xffffff));
    });
    trunks.castShadow = crowns.castShadow = true;
    this.scene.add(trunks, crowns);
    this.crowns = crowns;
  }

  /** Recolour the tree crowns for the season (bare and small in winter). */
  private dressTrees(season: number): void {
    const crowns = this.crowns;
    if (!crowns) return;
    const pal = TREE_COLORS[season % 4]!;
    const c = new THREE.Color();
    for (let i = 0; i < crowns.count; i++) crowns.setColorAt(i, c.setHex(pal[(i * 7) % pal.length]!));
    crowns.instanceColor!.needsUpdate = true;
  }

  private build(): void {
    const w = this.world;
    const all = w.buildings.flatMap((b) => b.slice(1));
    const xs = all.filter((_, i) => i % 2 === 0), zs = all.filter((_, i) => i % 2 === 1);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 + 1600, z1 - z0 + 1600), this.mats.ground);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    ground.receiveShadow = true;
    this.scene.add(ground);

    const flatOnGround = (polys: number[][], y: number, mat: THREE.Material, depth = 0) => {
      const gs = polys.filter((p) => p.length >= 6).map((p) => {
        const g = depth ? new THREE.ExtrudeGeometry(shapeOf(p), { depth, bevelEnabled: false }) : new THREE.ShapeGeometry(shapeOf(p));
        g.rotateX(-Math.PI / 2);
        g.translate(0, y, 0);
        return g;
      });
      if (!gs.length) return;
      const m = new THREE.Mesh(mergeGeometries(gs), mat);
      m.receiveShadow = true;
      this.scene.add(m);
    };
    flatOnGround(w.campus ?? [], 0.01, this.mats.campus);
    flatOnGround(w.parks, 0.02, this.mats.park, 0.6);
    flatOnGround(w.water, 0.05, this.mats.water);
    this.plantTrees();

    const roads = w.roads.map((r) => ribbon(r, r[0]!, 0.12)).filter((g): g is THREE.BufferGeometry => !!g);
    if (roads.length) {
      const m = new THREE.Mesh(mergeGeometries(roads), this.mats.road);
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // Buildings: real footprints and heights, four paper tints, creased edges.
    const buckets: THREE.BufferGeometry[][] = [[], [], [], []];
    const edges: THREE.BufferGeometry[] = [];
    w.buildings.forEach((b, i) => {
      if (b.length < 7) return;
      const g = new THREE.ExtrudeGeometry(shapeOf(b, 1), { depth: b[0]!, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      buckets[i % 4]!.push(g);
      edges.push(new THREE.EdgesGeometry(g, 30));
    });
    buckets.forEach((gs, i) => {
      if (!gs.length) return;
      const m = new THREE.Mesh(mergeGeometries(gs), this.mats.b[i]!);
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
    });
    if (edges.length) this.scene.add(new THREE.LineSegments(mergeGeometries(edges), new THREE.LineBasicMaterial({ color: 0x5c5040, transparent: true, opacity: 0.45 })));

    // Names: landmarks, parks, MARTA stations, and main streets.
    const named = [...(w.labels ?? []), ...w.stations.map((st) => ({ name: `🚇 ${st.name}`, x: st.x, z: st.z, y: 14, tier: 1, street: false }))];
    for (const l of named) {
      const sprite = nameTag(l.street ? shortStreet(l.name) : l.name, !!l.street, l.tier);
      sprite.position.set(l.x, l.y, l.z);
      const base = l.street ? 13 : [26, 17, 13][l.tier] ?? 13;
      this.tags.push({ sprite, tier: l.tier, base });
      this.scene.add(sprite);
    }

    this.tags.sort((a, b) => a.tier - b.tier);

    // The walkable street graph.
    this.adj = w.graph.nodes.map(() => []);
    for (const [a, b] of w.graph.edges) {
      this.adj[a!]!.push(b!);
      this.adj[b!]!.push(a!);
    }
  }

  setSeason(season: number): void {
    this.season = season;
    const p = (this.style === 'gouache' ? GOUACHE : PAPER)[season % 4]!;
    this.mats.ground.color.set(p.ground);
    this.mats.campus.color.set(p.campus);
    this.mats.park.color.set(p.park);
    this.mats.road.color.set(p.road);
    this.mats.water.color.set(p.water);
    this.mats.b.forEach((m, i) => m.color.set(p.b[i]!));
    this.dressTrees(season);
    this.scene.background = new THREE.Color(p.sky);
    this.scene.fog = this.style === 'gouache' ? new THREE.Fog(p.sky, 2800, 5600) : new THREE.Fog(p.sky, 1800, 4200);
  }

  /** Papercraft (crisp folds) or gouache picture book (painted). */
  setStyle(style: 'paper' | 'gouache'): void {
    this.style = style;
    if (style === 'gouache' && !this.gouache) this.gouache = new Gouache(this.renderer, this.scene, this.camera);
    this.setSeason(this.season);
    this.resize();
  }

  /** One frame: straight render, or paint the city and then draw the text layer crisp on top. */
  private draw(): void {
    if (this.style !== 'gouache' || !this.gouache) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    // Centre the picture on you, the way an illustration centres its subject.
    const v = this.me.position.clone().project(this.camera);
    this.gouache.setFocus((v.x + 1) / 2, (v.y + 1) / 2);
    this.camera.layers.set(0);
    this.gouache.render();
    this.camera.layers.set(TEXT);
    const auto = this.renderer.autoClear;
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    // A colour background makes three.js clear the screen, which would wipe the paint.
    const bg = this.scene.background;
    this.scene.background = null;
    this.renderer.render(this.scene, this.camera);
    this.scene.background = bg;
    this.renderer.autoClear = auto;
    this.camera.layers.enableAll();
  }

  /** Time of day: 0 morning, 1 afternoon, 2 evening. */
  setTimeOfDay(t: number): void {
    this.renderer.toneMappingExposure = [1.05, 1, 0.7][t] ?? 1;
    this.renderer.toneMapping = t === 2 ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  }

  setSigns(signs: Sign[]): void {
    this.signs.clear();
    for (const s of signs) this.signs.add(signpost(s));
  }

  /** Someone waiting for you at this season's event. */
  showNpc(x: number, z: number, visible = true): void {
    this.npc.visible = visible;
    this.npc.position.set(x + 22, 0, z + 12);
  }

  /** The person you meet at a place (a moment), in their own look. null = nobody. */
  showGuest(x: number, z: number, look: Look | null): void {
    if (this.guest) this.scene.remove(this.guest);
    this.guest = look ? paperPerson(look, true) : null;
    if (!this.guest) return;
    this.guest.position.set(x + 22, 0, z + 12);
    this.scene.add(this.guest);
  }

  /** Dress yourself: a new paper you, standing where the old one stood. */
  setMeLook(look: Look): void {
    const next = paperPerson(look, true);
    next.position.copy(this.me.position);
    next.rotation.copy(this.me.rotation);
    this.scene.remove(this.me);
    this.me = next;
    this.scene.add(next);
  }

  placeMe(x: number, z: number): void {
    // Stand beside the sign, not under it, so the YOU tag stays clear.
    this.me.position.set(x - 26, 0, z + 14);
    this.path = [];
  }

  /** Point the camera at a spot, keeping its current angle. */
  focus(x: number, z: number, distance?: number): void {
    const off = this.camera.position.clone().sub(this.controls.target);
    if (distance) off.setLength(distance);
    this.follow.set(x, 0, z);
    this.controls.target.copy(this.follow);
    this.camera.position.copy(this.follow).add(off);
  }

  /** Walk (or ride, or drive) along the real streets. Resolves on arrival. */
  travel(x: number, z: number, seconds: number): Promise<void> {
    x -= 26;
    z += 14;
    const route = this.route(this.me.position.x, this.me.position.z, x, z);
    this.path = [this.me.position.clone(), ...route, new THREE.Vector3(x, 0, z)];
    this.pathLen = this.path.slice(1).reduce((n, p, i) => n + p.distanceTo(this.path[i]!), 0);
    this.pathT = 0;
    this.speed = this.pathLen / Math.max(0.3, seconds);
    return new Promise((r) => (this.done = r));
  }

  /** A* over the street graph between the nodes nearest to each end. */
  private route(ax: number, az: number, bx: number, bz: number): THREE.Vector3[] {
    const nodes = this.world.graph.nodes;
    if (!nodes.length) return [];
    const near = (x: number, z: number) => {
      let best = 0, d = Infinity;
      nodes.forEach(([nx, nz], i) => {
        const dd = (nx! - x) ** 2 + (nz! - z) ** 2;
        if (dd < d) [best, d] = [i, dd];
      });
      return best;
    };
    const start = near(ax, az), goal = near(bx, bz);
    const h = (i: number) => Math.hypot(nodes[i]![0]! - nodes[goal]![0]!, nodes[i]![1]! - nodes[goal]![1]!);
    const g = new Map<number, number>([[start, 0]]);
    const from = new Map<number, number>();
    const open = new Set([start]);
    while (open.size) {
      let cur = -1, best = Infinity;
      for (const n of open) {
        const f = g.get(n)! + h(n);
        if (f < best) [cur, best] = [n, f];
      }
      if (cur === goal) break;
      open.delete(cur);
      for (const nb of this.adj[cur]!) {
        const cost = g.get(cur)! + Math.hypot(nodes[nb]![0]! - nodes[cur]![0]!, nodes[nb]![1]! - nodes[cur]![1]!);
        if (cost < (g.get(nb) ?? Infinity)) {
          g.set(nb, cost);
          from.set(nb, cur);
          open.add(nb);
        }
      }
    }
    if (!from.has(goal) && start !== goal) return [];
    const out: THREE.Vector3[] = [];
    for (let n: number | undefined = goal; n !== undefined; n = from.get(n)) out.unshift(new THREE.Vector3(nodes[n]![0], 0, nodes[n]![1]));
    return out;
  }

  /** Screen position of a point in the world, for speech bubbles. */
  project(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: ((v.x + 1) / 2) * r.width + r.left, y: ((1 - v.y) / 2) * r.height + r.top, visible: v.z < 1 };
  }

  /**
   * Arrival: a paper airplane flies in from the east over the whole city, lands at (x, z), and the
   * camera comes down with it; then you pop up out of the paper like a pop-up book. Tap to skip.
   */
  intro(x: number, z: number): Promise<void> {
    const plane = paperPlane();
    this.scene.add(plane);
    this.controls.enabled = false;
    this.me.scale.set(1, 0.01, 1);
    this.me.position.set(x, 0, z);
    return new Promise((resolve) => {
      this.introRun = { plane, to: new THREE.Vector3(x, 0, z), t: 0, resolve };
      const skip = () => this.introRun && (this.introRun.t = Math.max(this.introRun.t, 0.98));
      this.renderer.domElement.addEventListener('pointerdown', skip, { once: true });
    });
  }

  private introFrame(dt: number): void {
    const r = this.introRun!;
    r.t = Math.min(1, r.t + dt / 6.5);
    const t = r.t;
    const to = r.to;
    // The flight: a gentle curve from high in the east, down to the landing spot.
    const fly = Math.min(1, t / 0.72);
    const e = 1 - (1 - fly) ** 2;
    const a = new THREE.Vector3(to.x + 3200, 1500, to.z - 2200);
    const c = new THREE.Vector3(to.x + 600, 700, to.z + 900);
    const p = a.clone().multiplyScalar((1 - e) ** 2).add(c.clone().multiplyScalar(2 * e * (1 - e))).add(to.clone().setY(30).multiplyScalar(e * e));
    const ahead = Math.min(1, e + 0.02);
    const q = a.clone().multiplyScalar((1 - ahead) ** 2).add(c.clone().multiplyScalar(2 * ahead * (1 - ahead))).add(to.clone().setY(30).multiplyScalar(ahead * ahead));
    r.plane.position.copy(p);
    r.plane.lookAt(q);
    r.plane.rotateZ(Math.sin(t * 9) * 0.25 * (1 - fly));
    r.plane.visible = fly < 1;
    // The camera: start over the whole city, then come down behind the plane, then settle on you.
    const overview = new THREE.Vector3(to.x + 900, 3600, to.z + 3000);
    const chase = p.clone().add(new THREE.Vector3(260, 260, 420));
    const rest = to.clone().add(new THREE.Vector3(0, 520, 560));
    const cam = t < 0.25 ? overview.clone().lerp(chase, t / 0.25) : t < 0.72 ? chase : chase.clone().lerp(rest, Math.min(1, (t - 0.72) / 0.2));
    this.camera.position.copy(cam);
    this.controls.target.copy(t < 0.72 ? p.clone().lerp(to, 0.3) : to);
    this.camera.lookAt(this.controls.target);
    // Pop-up: you rise out of the page after the landing, with a little overshoot.
    const pop = Math.max(0, Math.min(1, (t - 0.8) / 0.2));
    this.me.scale.set(1, Math.max(0.01, pop < 1 ? Math.sin(pop * Math.PI * 0.75) / Math.sin(Math.PI * 0.75) : 1), 1);
    if (t >= 1) {
      this.scene.remove(r.plane);
      this.me.scale.set(1, 1, 1);
      this.controls.enabled = true;
      this.introRun = null;
      r.resolve();
    }
  }

  /** Paper pedestrians and cars that wander the real street graph. They're the city, not other players. */
  private populate(): void {
    const carColors = [0xc8102e, 0x1f4e9e, 0xf2c230, 0xfbfbf5, 0x3f8f5a];
    const nodes = this.world.graph.nodes;
    if (!nodes.length) return;
    for (let i = 0; i < 70; i++) {
      const car = i % 7 === 0;
      let obj: THREE.Object3D;
      if (car) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 20), new THREE.MeshLambertMaterial({ color: carColors[i % carColors.length], flatShading: true }));
        body.position.y = 3.5;
        const roof = new THREE.Mesh(new THREE.BoxGeometry(8, 3.5, 10), new THREE.MeshLambertMaterial({ color: 0xfffaf0, flatShading: true }));
        roof.position.y = 7.5;
        obj = new THREE.Group().add(body, roof);
        body.castShadow = true;
      } else {
        obj = paperPerson({ ...LOOKS[i % LOOKS.length]!, backpack: i % 3 === 0 ? '#e8dfcf' : undefined });
        obj.scale.setScalar(0.9);
      }
      const from = Math.floor(Math.random() * nodes.length);
      this.crowd.push({ obj, from, to: this.adj[from]?.[0] ?? from, t: Math.random(), speed: car ? 45 : 9 + Math.random() * 6, car });
      this.scene.add(obj);
    }
  }

  private moveCrowd(dt: number, yaw: number): void {
    const nodes = this.world.graph.nodes;
    const c = this.controls.target;
    for (const p of this.crowd) {
      const a = nodes[p.from]!, b = nodes[p.to]!;
      const len = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) || 1;
      p.t += (p.speed * dt) / len;
      if (p.t >= 1) {
        // Next street segment: anywhere but straight back, if possible.
        const next = (this.adj[p.to] ?? []).filter((n) => n !== p.from);
        p.from = p.to;
        p.to = next.length ? next[Math.floor(Math.random() * next.length)]! : p.from;
        p.t = 0;
      }
      const x = a[0]! + (b[0]! - a[0]!) * p.t, z = a[1]! + (b[1]! - a[1]!) * p.t;
      // Far from where you're looking? Reappear nearby, so the streets around you stay busy.
      if (Math.hypot(x - c.x, z - c.z) > 900) {
        let best = p.from, d = Infinity;
        for (let k = 0; k < 12; k++) {
          const n = Math.floor(Math.random() * nodes.length);
          const dd = Math.hypot(nodes[n]![0]! - c.x - (Math.random() - 0.5) * 900, nodes[n]![1]! - c.z - (Math.random() - 0.5) * 900);
          if (dd < d) [best, d] = [n, dd];
        }
        p.from = best;
        p.to = this.adj[best]?.[0] ?? best;
        p.t = 0;
        continue;
      }
      // Walk on the sidewalk side; cars keep to the right of the road.
      const side = p.car ? 3 : 7;
      const nx = -(b[1]! - a[1]!) / len, nz = (b[0]! - a[0]!) / len;
      p.obj.position.set(x + nx * side, 0, z + nz * side);
      // Everyone faces the way they're going.
      p.obj.rotation.y = Math.atan2(b[0]! - a[0]!, b[1]! - a[1]!);
      if (!p.car) animateWalk(p.obj, performance.now() / 1000 + p.from, true);
      void yaw;
    }
  }

  /** Everything with a name, for search: landmarks, campuses, streets, MARTA stations. */
  searchIndex(): { name: string; x: number; z: number; kind: 'landmark' | 'street' | 'station' }[] {
    const w = this.world;
    return [
      ...(w.labels ?? []).map((l) => ({ name: l.street ? shortStreet(l.name) : l.name, x: l.x, z: l.z, kind: (l.street ? 'street' : 'landmark') as 'street' | 'landmark' })),
      ...w.stations.map((s) => ({ name: `${s.name} station`, x: s.x, z: s.z, kind: 'station' as const })),
    ];
  }

  /** Fly there: rise, cross the city, and come down on the spot. A pin drops where you land. */
  flyTo(x: number, z: number): Promise<void> {
    this.introRun = null;
    const target = new THREE.Vector3(x, 0, z);
    const offset = new THREE.Vector3(0, 420, 460);
    return new Promise((resolve) => {
      this.flyRun = { from: this.camera.position.clone(), fromTarget: this.controls.target.clone(), to: target, t: 0, resolve };
      this.controls.enabled = false;
      if (!this.pin) {
        const g = new THREE.ConeGeometry(9, 26, 16);
        g.rotateX(Math.PI);
        g.translate(0, 13, 0);
        this.pin = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xc8102e }));
        this.pin.castShadow = true;
        this.scene.add(this.pin);
      }
      this.pin.position.set(x, 400, z);
      this.pin.userData.offset = offset;
    });
  }

  private flyFrame(dt: number): void {
    const f = this.flyRun!;
    f.t = Math.min(1, f.t + dt / 1.8);
    const e = f.t < 0.5 ? 2 * f.t * f.t : 1 - (-2 * f.t + 2) ** 2 / 2;
    const target = f.fromTarget.clone().lerp(f.to, e);
    const end = f.to.clone().add(this.pin!.userData.offset as THREE.Vector3);
    const cam = f.from.clone().lerp(end, e);
    cam.y += Math.sin(Math.PI * e) * (600 + f.fromTarget.distanceTo(f.to) * 0.35); // the arc
    this.camera.position.copy(cam);
    this.controls.target.copy(target);
    this.camera.lookAt(target);
    // The pin falls in the last part of the flight and lands with a small bounce.
    const drop = Math.max(0, (f.t - 0.55) / 0.45);
    this.pin!.position.y = drop < 1 ? 400 * (1 - drop) ** 2 + Math.abs(Math.sin(drop * Math.PI * 2)) * 12 * (1 - drop) : 0;
    if (f.t >= 1) {
      this.controls.enabled = true;
      this.flyRun = null;
      f.resolve();
    }
  }

  get meAt(): { x: number; z: number } {
    return { x: this.me.position.x, z: this.me.position.z };
  }

  /** Where you are right now, for other players to see. */
  get meNow(): { x: number; z: number; moving: boolean } {
    return { x: this.me.position.x, z: this.me.position.z, moving: this.path.length > 1 && !!this.done };
  }

  /** Show (or move) another player: a paper person in their own look, with their name over their head. */
  setOther(id: string, name: string, look: Look, x: number, z: number, moving: boolean): void {
    let o = this.others.get(id);
    if (!o) {
      const obj = paperPerson(look, true);
      obj.position.set(x, 0, z);
      const tag = nameTag(name || 'Newcomer', false, 0);
      tag.scale.set(20 * tag.userData.aspect, 20, 1);
      (tag.material as THREE.SpriteMaterial).depthTest = false;
      tag.renderOrder = 9;
      this.scene.add(obj, tag);
      // Everyone at a place stands on the same spot, so each player gets their own spot around it.
      let h = 0;
      for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
      const a = (Math.abs(h) % 360) * (Math.PI / 180);
      o = { obj, tag, to: new THREE.Vector3(), moving, off: [Math.cos(a) * 18, Math.sin(a) * 18] };
      this.others.set(id, o);
    }
    o.to.set(x + o.off[0], 0, z + o.off[1]);
    o.moving = moving;
  }

  removeOther(id: string): void {
    const o = this.others.get(id);
    if (!o) return;
    this.scene.remove(o.obj, o.tag);
    this.others.delete(id);
  }

  private moveOthers(dt: number, t: number, yaw: number): void {
    for (const o of this.others.values()) {
      const p = o.obj.position;
      const dx = o.to.x - p.x, dz = o.to.z - p.z;
      const far = Math.hypot(dx, dz);
      if (far > 400) p.copy(o.to); // they took the train: jump, don't slide across town
      else p.lerp(o.to, 1 - Math.exp(-dt * 6));
      const walking = o.moving || far > 1;
      o.obj.rotation.y = walking && far > 0.5 ? Math.atan2(dx, dz) : yaw;
      animateWalk(o.obj, t, walking);
      o.tag.position.set(p.x, 32, p.z);
    }
  }

  private tap(e: PointerEvent): void {
    if (Math.hypot(e.clientX - this.downAt[0], e.clientY - this.downAt[1]) > 8) return;
    const r = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const hit = this.raycaster.intersectObjects(this.signs.children, true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && !o.userData.id) o = o.parent;
    if (o) this.onSign(o.userData.id as string);
  }

  private last = performance.now();

  private frame(): void {
    const now = performance.now();
    const t = now / 1000;
    // Time-based, so a trip takes the same seconds on a slow phone as on a fast laptop.
    const dt = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    if (this.flyRun) {
      this.flyFrame(dt);
      this.updateTags();
      this.draw();
      this.onFrame();
      return;
    }
    if (this.introRun) {
      this.introFrame(dt);
      this.draw();
      return;
    }
    if (this.path.length > 1 && this.done) {
      this.pathT = Math.min(this.pathLen, this.pathT + this.speed * dt);
      let d = this.pathT;
      for (let i = 1; i < this.path.length; i++) {
        const seg = this.path[i]!.distanceTo(this.path[i - 1]!);
        if (d <= seg || i === this.path.length - 1) {
          this.me.position.lerpVectors(this.path[i - 1]!, this.path[i]!, seg ? Math.min(1, d / seg) : 1);
          this.me.rotation.y = Math.atan2(this.path[i]!.x - this.path[i - 1]!.x, this.path[i]!.z - this.path[i - 1]!.z);
          break;
        }
        d -= seg;
      }
      this.me.position.y = Math.abs(Math.sin(t * 14)) * 1.5;
      // The camera follows you.
      const off = this.camera.position.clone().sub(this.controls.target);
      this.controls.target.lerp(this.me.position, 0.12);
      this.camera.position.copy(this.controls.target).add(off);
      if (this.pathT >= this.pathLen) {
        this.me.position.y = 0;
        this.path = [];
        const d2 = this.done;
        this.done = null;
        d2();
      }
    }
    // Cutouts and sign cards turn to face you, like paper standees.
    const yaw = Math.atan2(this.camera.position.x - this.controls.target.x, this.camera.position.z - this.controls.target.z);
    this.moveCrowd(dt, yaw);
    this.moveOthers(dt, t, yaw);
    this.meRing.position.set(this.me.position.x, 0.6, this.me.position.z);
    const pulse = 1 + Math.sin(t * 4) * 0.12;
    this.meRing.scale.set(pulse, pulse, 1);
    this.meTag.position.set(this.me.position.x, 36 + this.me.position.y, this.me.position.z);
    const walking = this.path.length > 1 && !!this.done;
    if (!walking) this.me.rotation.y = yaw; // stand facing the camera
    animateWalk(this.me, t, walking);
    this.npc.rotation.y = yaw;
    for (const s of this.signs.children) {
      s.rotation.y = yaw;
      const bang = s.getObjectByName('bang');
      if (bang) bang.position.y = 150 + Math.abs(Math.sin(t * 3)) * 14;
    }
    if (this.guest) {
      this.guest.rotation.y = yaw;
      this.guest.position.y = Math.abs(Math.sin(t * 3 + 1)) * 0.8;
    }
    this.npc.position.y = Math.abs(Math.sin(t * 3)) * 0.8;
    this.controls.update();
    this.updateTags();
    this.draw();
    this.onFrame();
  }

  /**
   * More names as you zoom in; landmark tags grow when you're far away so they stay readable.
   * Tags that would overlap on screen are hidden, most important first.
   */
  private updateTags(): void {
    const dist = this.camera.position.distanceTo(this.controls.target);
    const tx = this.controls.target.x, tz = this.controls.target.z;
    const r = this.renderer.domElement.getBoundingClientRect();
    const taken: [number, number, number, number][] = [];
    const v = new THREE.Vector3();
    for (const t of this.tags) {
      const p = t.sprite.position;
      const near = Math.hypot(p.x - tx, p.z - tz);
      let show = t.tier === 0 ? true : t.tier === 1 ? dist < 1700 && near < 1900 : dist < 900 && near < 750;
      // Sized by its own distance, so a tag reads about the same on screen near or far.
      const own = Math.min(t.tier === 0 ? 2.5 : 1.6, Math.max(0.6, this.camera.position.distanceTo(p) / 800));
      const h = t.base * own;
      if (show) {
        // Rough screen box: project the anchor and the tag's size.
        v.copy(p).project(this.camera);
        if (v.z > 1) show = false;
        else {
          const sx = ((v.x + 1) / 2) * r.width, sy = ((1 - v.y) / 2) * r.height;
          const pxPerUnit = r.height / (2 * Math.tan(((this.camera.fov / 2) * Math.PI) / 180) * Math.max(1, this.camera.position.distanceTo(p)));
          const hh = h * pxPerUnit, ww = hh * t.sprite.userData.aspect;
          const box: [number, number, number, number] = [sx - ww / 2, sy - hh, sx + ww / 2, sy];
          if (taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) show = false;
          else taken.push(box);
        }
      }
      t.sprite.visible = show;
      if (show) t.sprite.scale.set(h * t.sprite.userData.aspect, h, 1);
    }
  }

  private resize(): void {
    const w = this.host.clientWidth || window.innerWidth, h = this.host.clientHeight || window.innerHeight;
    // The paint filter is per pixel, so it runs at a slightly lower resolution on big screens.
    const ratio = Math.min(window.devicePixelRatio, this.style === 'gouache' ? 1.5 : 2);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h);
    this.gouache?.setSize(w, h, ratio);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
