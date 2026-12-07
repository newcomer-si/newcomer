import * as THREE from 'three';
import { animateWalk, paperPerson, type Look } from './person';
export type { Look } from './person';
import { LOOKS } from '../ui/looks';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addWindows, buildLeisure, hipRoof, type Leisure } from './places';
import { buildRoom, propTag, type Prop, type Room } from './room';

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
  /** Pyramid-roofed buildings: [wall height, roof height, ...footprint]. */
  pyramids?: number[][];
  rail: number[][];
  stations: { name: string; x: number; z: number }[];
  /** Names to show: tier 0 always, 1 at mid zoom, 2 close up. */
  labels?: { name: string; x: number; z: number; y: number; tier: number; street?: boolean }[];
  graph: { nodes: number[][]; edges: number[][] };
  /** Golf, playgrounds, courts and fields, tracks, pools (scripts/osm_leisure.py). */
  leisure?: Leisure[];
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




/** "Peachtree Street Northeast" → "Peachtree St NE", the way people say it. */
function shortStreet(n: string): string {
  return n
    .replace(/ Northeast$/, ' NE').replace(/ Northwest$/, ' NW').replace(/ Southeast$/, ' SE').replace(/ Southwest$/, ' SW')
    .replace(/\bStreet\b/, 'St').replace(/\bAvenue\b/, 'Ave').replace(/\bBoulevard\b/, 'Blvd').replace(/\bParkway\b/, 'Pkwy')
    .replace(/\bDrive\b/, 'Dr').replace(/\bRoad\b/, 'Rd').replace(/\bJunior\b/, 'Jr');
}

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
    group.add(bang);
  }
  group.position.set(s.x, 0, s.z);
  group.userData.id = s.id;
  return group;
}

/** Computer-run people (crowd, event person, people you meet) wear a hat, so a bare head means a real player. */
const mockHat = (i: number) => ({ hat: 1 + (i % 3), hatColor: LOOKS[(i * 3 + 1) % LOOKS.length]!.shirt });

export class City3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(35, 1, 5, 9000);
  readonly controls: MapControls;
  private mats: { ground: THREE.MeshLambertMaterial; campus: THREE.MeshLambertMaterial; park: THREE.MeshLambertMaterial; road: THREE.MeshLambertMaterial; water: THREE.MeshLambertMaterial; b: THREE.MeshLambertMaterial[]; roof: THREE.MeshLambertMaterial[] };
  /** You: navy shirt and a red backpack (you're a student, at least at first). */
  private me: THREE.Group = paperPerson({ shirt: '#1d2b44', pants: '#3b4a5e', skin: '#f2d2b4', hair: '#1a1411', backpack: '#c8102e' }, true);
  /** A glowing ring and a YOU tag, so you can always find yourself. */
  private meRing = new THREE.Mesh(new THREE.RingGeometry(8, 10.5, 40), new THREE.MeshBasicMaterial({ color: 0xc8102e, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  private meTag = nameTag('YOU', false, 0);
  /** Paper people and cars on the real streets, near wherever you're looking. */
  private crowd: { obj: THREE.Object3D; from: number; to: number; t: number; speed: number; car: boolean }[] = [];
  private npc = paperPerson({ shirt: '#c8102e', pants: '#2d2f36', skin: '#d9a57c', hair: '#2a1a12', ...mockHat(3) }, true);
  private guest: THREE.Group | null = null;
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
  /** Inside a place: the room you're in, its prop tags, and the street camera to go back to. */
  private room: (Room & { kind: string }) | null = null;
  private roomTags = new THREE.Group();
  /** Where the camera and you were on the street, to step back out to. */
  private street: { pos: THREE.Vector3; target: THREE.Vector3; me: THREE.Vector3 } | null = null;
  /** Tapped a prop (or its tag) inside a room, or the door ('door'). */
  onProp: (prop: Prop | 'door') => void = () => {};
  onSign: (id: string) => void = () => {};
  /** Tapped the ground (not a sign) while free to walk. */
  onGround: (x: number, z: number) => void = () => {};
  /** Stopped walking with the keys. */
  onStop: (x: number, z: number) => void = () => {};
  /** True while you're free to walk around (not mid-trip or mid-conversation). */
  freeRoam = false;
  onFrame: () => void = () => {};

  constructor(private host: HTMLElement, private world: World) {
    // Log depth: flat paper layers (ponds, parks, fields) stay apart even kilometres from the camera.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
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
      b: [0, 1, 2, 3].map(() => {
        const m = new THREE.MeshLambertMaterial({ flatShading: true });
        addWindows(m);
        return m;
      }),
      roof: [0, 1].map(() => new THREE.MeshLambertMaterial({ flatShading: true, side: THREE.DoubleSide })),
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
    this.camera.position.set(0, 700, 700);
    this.controls = new MapControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, maxPolarAngle: 1.25, minDistance: 60, maxDistance: 2600, screenSpacePanning: false });
    this.setSeason(0);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.renderer.domElement.addEventListener('pointerup', (e) => this.tap(e));
    const typing = (e: KeyboardEvent) => (e.target as HTMLElement | null)?.tagName === 'INPUT';
    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if (typing(e) || !/^(w|a|s|d|arrow(up|down|left|right))$/.test(key)) return;
      this.keysDown.add(key);
      if (this.freeRoam) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keysDown.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keysDown.clear());
    this.renderer.domElement.addEventListener('pointerdown', (e) => (this.downAt = [e.clientX, e.clientY]));
    this.renderer.setAnimationLoop(() => this.frame());
  }

  private downAt: [number, number] = [0, 0];

  private build(): void {
    const w = this.world;
    // A loop, not Math.min(...all): a big city has more corners than a call can take as arguments.
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const b of w.buildings) {
      for (let i = 1; i < b.length; i += 2) {
        x0 = Math.min(x0, b[i]!), x1 = Math.max(x1, b[i]!);
        z0 = Math.min(z0, b[i + 1]!), z1 = Math.max(z1, b[i + 1]!);
      }
    }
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
    flatOnGround(w.campus ?? [], 0.08, this.mats.campus);
    flatOnGround(w.parks, 0.02, this.mats.park, 0.6);
    flatOnGround(w.water, 0.7, this.mats.water); // above a park's 0.6 slab: ponds sit in parks
    if (w.leisure) this.scene.add(buildLeisure(w.leisure));

    const roads = w.roads.map((r) => ribbon(r, r[0]!, 0.12)).filter((g): g is THREE.BufferGeometry => !!g);
    if (roads.length) {
      const m = new THREE.Mesh(mergeGeometries(roads), this.mats.road);
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // Buildings: real footprints and heights, four paper tints, creased edges.
    const buckets: THREE.BufferGeometry[][] = [[], [], [], []];
    const edges: THREE.BufferGeometry[] = [];
    const roofs: THREE.BufferGeometry[][] = [[], []];
    w.buildings.forEach((b, i) => {
      if (b.length < 7) return;
      const g = new THREE.ExtrudeGeometry(shapeOf(b, 1), { depth: b[0]!, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      buckets[i % 4]!.push(g);
      edges.push(new THREE.EdgesGeometry(g, 30));
      // Houses and small low buildings get a pitched roof, so a street of homes reads as homes.
      const xs = b.filter((_, k) => k % 2 === 1), zs = b.filter((_, k) => k > 0 && k % 2 === 0);
      const footprint = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs));
      if (b[0]! <= 14 && footprint < 600) {
        const roof = hipRoof(b.slice(1), b[0]!);
        if (roof) roofs[i % 2]!.push(roof);
      }
    });
    // Pyramid roofs from the map's roof shape (the Memphis Pyramid is all roof).
    const pyramids = (w.pyramids ?? []).map((p) => hipRoof(p.slice(2), p[0]!, p[1]!)).filter((g): g is THREE.BufferGeometry => !!g);
    if (pyramids.length) {
      const m = new THREE.Mesh(mergeGeometries(pyramids), this.mats.b[3]!);
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
    }
    roofs.forEach((gs, i) => {
      if (!gs.length) return;
      const m = new THREE.Mesh(mergeGeometries(gs), this.mats.roof[i]!);
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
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

  private season = 0;

  setSeason(season: number): void {
    this.season = season;
    const p = PAPER[season % 4]!;
    this.mats.ground.color.set(p.ground);
    this.mats.campus.color.set(p.campus);
    this.mats.park.color.set(p.park);
    this.mats.road.color.set(p.road);
    this.mats.water.color.set(p.water);
    this.mats.b.forEach((m, i) => m.color.set(p.b[i]!));
    // Terracotta and slate roofs; snow on them in winter.
    this.mats.roof.forEach((m, i) => m.color.set(season % 4 === 1 ? [0xf4f3ef, 0xe9ebec][i]! : [0xc0735a, 0x7d8894][i]!));
    this.scene.background = new THREE.Color(p.sky);
    this.scene.fog = new THREE.Fog(p.sky, 1800, 4200);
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
    this.guest = look ? paperPerson({ ...look, ...mockHat(look.shirt.length + look.hair.charCodeAt(1)) }, true) : null;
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

  /** Rooms sit far off the map, so the city never shows through the walls. */
  private static ROOM_AT = new THREE.Vector3(60000, 0, 60000);

  get inRoom(): boolean {
    return !!this.room;
  }

  /**
   * Step inside a place: a papercraft room, front wall cut away. Tags float over the props you can
   * use right now. Same place again just refreshes the tags.
   */
  enterRoom(kind: string, tags: { prop: Prop; text: string; accent?: boolean }[], door = true): boolean {
    if (this.room?.kind !== kind) {
      this.leaveRoom();
      const r = buildRoom(kind, City3D.ROOM_AT);
      if (!r) return false;
      this.room = { ...r, kind };
      this.scene.add(r.group, this.roomTags);
      this.street = { pos: this.camera.position.clone(), target: this.controls.target.clone(), me: this.me.position.clone() };
      const o = City3D.ROOM_AT;
      this.me.position.set(o.x + r.door[0], 0, o.z + r.door[1]);
      this.me.rotation.y = -Math.PI / 2;
      this.path = [];
      this.controls.target.set(o.x, 6, o.z + 4);
      this.camera.position.set(o.x, 130, o.z + 150);
      Object.assign(this.controls, { minDistance: 50, maxDistance: 240 });
      this.scene.fog = null;
    }
    this.roomTags.clear();
    const o = City3D.ROOM_AT;
    for (const t of tags) {
      const at = this.room!.props.get(t.prop);
      if (!at) continue;
      const tag = propTag(t.text, !!t.accent);
      tag.position.set(o.x + at.x, 28, o.z + at.z + 4);
      tag.userData.prop = t.prop;
      this.roomTags.add(tag);
    }
    if (door) {
      const tag = propTag('🚪 Leave', false);
      tag.position.set(o.x + this.room!.door[0] + 4, 24, o.z + this.room!.door[1]);
      tag.userData.prop = 'door';
      this.roomTags.add(tag);
    }
    return true;
  }

  /** Back out to the street, with the camera where it was. */
  leaveRoom(): void {
    if (!this.room) return;
    this.scene.remove(this.room.group, this.roomTags);
    this.room = null;
    this.path = [];
    Object.assign(this.controls, { minDistance: 60, maxDistance: 2600 });
    if (this.street) {
      this.camera.position.copy(this.street.pos);
      this.controls.target.copy(this.street.target);
      // Back out the door onto the street. Otherwise you'd stay in the room, far off the map, and the
      // next walk would start (and the camera would follow you) out there.
      this.me.position.copy(this.street.me);
    }
    this.street = null;
    this.setSeason(this.season);
  }

  /** Where the person you meet stands inside, in world coordinates. */
  roomGuest(): { x: number; z: number } | null {
    if (!this.room) return null;
    return { x: City3D.ROOM_AT.x + this.room.guest[0], z: City3D.ROOM_AT.z + this.room.guest[1] };
  }

  /** Walk across the room to use a prop (or to the door). Resolves on arrival. */
  walkToProp(prop: Prop | 'door'): Promise<void> {
    const r = this.room;
    if (!r) return Promise.resolve();
    const at = prop === 'door' ? r.door : r.props.get(prop)?.stand;
    if (!at) return Promise.resolve();
    return this.walkInside(at[0], at[1]);
  }

  private walkInside(lx: number, lz: number): Promise<void> {
    const o = City3D.ROOM_AT;
    const to = new THREE.Vector3(o.x + Math.max(-50, Math.min(50, lx)), 0, o.z + Math.max(-28, Math.min(31, lz)));
    this.path = [this.me.position.clone(), to];
    this.pathLen = this.path[0]!.distanceTo(to);
    this.pathT = 0;
    this.speed = 45;
    this.done?.();
    return new Promise((res) => (this.done = res));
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
    // A binary heap of [f, node]: Memphis runs 40 km out to Collierville, too many nodes to scan each step.
    const heap: [number, number][] = [[h(start), start]];
    const push = (e: [number, number]) => {
      let i = heap.push(e) - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p]![0] <= e[0]) break;
        [heap[i], heap[p]] = [heap[p]!, heap[i]!];
        i = p;
      }
    };
    const pop = (): [number, number] => {
      const top = heap[0]!, last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ; ) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
          if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
          if (m === i) break;
          [heap[i], heap[m]] = [heap[m]!, heap[i]!];
          i = m;
        }
      }
      return top;
    };
    while (heap.length) {
      const [f, cur] = pop();
      if (cur === goal) break;
      if (f > g.get(cur)! + h(cur) + 1e-6) continue; // a stale entry
      for (const nb of this.adj[cur]!) {
        const cost = g.get(cur)! + Math.hypot(nodes[nb]![0]! - nodes[cur]![0]!, nodes[nb]![1]! - nodes[cur]![1]!);
        if (cost < (g.get(nb) ?? Infinity)) {
          g.set(nb, cost);
          from.set(nb, cur);
          push([cost + h(nb), nb]);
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
        // About half the crowd are women, in trousers, skirts or dresses. Everyone computer-run wears a hat; real players don't.
        const fem = (i + Math.floor(i / LOOKS.length)) % 2;
        obj = paperPerson({ ...LOOKS[i % LOOKS.length]!, backpack: i % 3 === 0 ? '#e8dfcf' : undefined, figure: fem, outfit: fem ? (i >> 1) % 3 : 0, build: 0.92 + ((i * 7) % 5) * 0.04, ...mockHat(i) });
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
    if (this.room) {
      // Inside: a tag, or the prop under it, or the floor to walk across.
      const hits = this.raycaster.intersectObjects([...this.roomTags.children, this.room.group], true);
      for (const h of hits) {
        if (h.object.userData.prop) return this.onProp(h.object.userData.prop as Prop | 'door');
        const near = [...this.room.props].find(([, p]) => Math.hypot(h.point.x - City3D.ROOM_AT.x - p.x, h.point.z - City3D.ROOM_AT.z - p.z) < 13 && h.point.y > 1);
        if (near && this.roomTags.children.some((t) => t.userData.prop === near[0])) return this.onProp(near[0]);
      }
      const floor = this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
      if (floor) void this.walkInside(floor.x - City3D.ROOM_AT.x, floor.z - City3D.ROOM_AT.z);
      return;
    }
    const hit = this.raycaster.intersectObjects(this.signs.children, true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && !o.userData.id) o = o.parent;
    if (o) return this.onSign(o.userData.id as string);
    // Not a sign: walk to the spot on the ground.
    const at = this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (at && this.freeRoam) this.onGround(at.x, at.z);
  }

  /** Walk to any spot along the streets, at a walking pace (a long walk is sped up a little). */
  walkTo(x: number, z: number): Promise<void> {
    const route = this.route(this.me.position.x, this.me.position.z, x, z);
    this.path = [this.me.position.clone(), ...route, new THREE.Vector3(x, 0, z)];
    this.pathLen = this.path.slice(1).reduce((n, p, i) => n + p.distanceTo(this.path[i]!), 0);
    this.pathT = 0;
    this.speed = Math.max(90, this.pathLen / 10);
    this.done?.();
    return new Promise((r) => (this.done = r));
  }

  /** WASD / arrow keys: walk directly, relative to where the camera looks. */
  private keysDown = new Set<string>();
  private keyWalking = false;
  private stepKeys(dt: number): void {
    const k = this.keysDown;
    const f = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
    const s = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    const moving = this.freeRoam && (f !== 0 || s !== 0);
    if (moving) {
      if (this.path.length) {
        this.path = [];
        const d = this.done;
        this.done = null;
        d?.();
      }
      const fwd = this.controls.target.clone().sub(this.camera.position).setY(0).normalize();
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const v = fwd.multiplyScalar(f).add(right.multiplyScalar(s)).normalize().multiplyScalar(80 * dt);
      this.me.position.add(v);
      this.me.rotation.y = Math.atan2(v.x, v.z);
      const off = this.camera.position.clone().sub(this.controls.target);
      this.controls.target.lerp(this.me.position, 0.15);
      this.camera.position.copy(this.controls.target).add(off);
    }
    if (this.keyWalking && !moving) this.onStop(this.me.position.x, this.me.position.z);
    this.keyWalking = moving;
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
      this.renderer.render(this.scene, this.camera);
      this.onFrame();
      return;
    }
    if (this.introRun) {
      this.introFrame(dt);
      this.renderer.render(this.scene, this.camera);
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
      // The camera follows you.
      const off = this.camera.position.clone().sub(this.controls.target);
      if (!this.room) this.controls.target.lerp(this.me.position, 0.12); // indoors the whole room stays in view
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
    this.stepKeys(dt);
    this.moveCrowd(dt, yaw);
    this.moveOthers(dt, t, yaw);
    this.meRing.position.set(this.me.position.x, 0.6, this.me.position.z);
    // Indoors the camera is close: a smaller ring and YOU tag.
    const small = this.room ? 0.3 : 1;
    const pulse = (1 + Math.sin(t * 4) * 0.12) * small;
    this.meRing.scale.set(pulse, pulse, 1);
    this.meTag.scale.set(26 * small * this.meTag.userData.aspect, 26 * small, 1);
    this.meTag.position.set(this.me.position.x, (this.room ? 24 : 36) + this.me.position.y, this.me.position.z);
    const walking = (this.path.length > 1 && !!this.done) || this.keyWalking;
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
    this.renderer.render(this.scene, this.camera);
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
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Two lives, two cities: the one you're not playing stops drawing and hides, but stays built. */
  pause(): void {
    this.renderer.setAnimationLoop(null);
    this.freeRoam = false;
    this.keysDown.clear();
    this.renderer.domElement.style.display = 'none';
  }

  resume(): void {
    this.renderer.domElement.style.display = '';
    this.last = performance.now();
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
