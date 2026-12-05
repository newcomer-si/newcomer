import * as THREE from 'three';

export interface Look {
  shirt: string;
  pants: string;
  skin: string;
  hair: string;
  backpack?: string;
  /** 0 short, 1 long, 2 bun. Omitted = picked from the colours, so a crowd varies. */
  hairStyle?: number;
  /** Build: about 0.9 slim to 1.1 broad. */
  build?: number;
  /** 0 masculine (broader shoulders), 1 feminine (narrower shoulders, a waist, fuller hips). */
  figure?: number;
  /** 0 trousers, 1 skirt, 2 dress (skirt in the shirt colour). */
  outfit?: number;
  /** 0 none, 1 baseball cap, 2 beanie, 3 sun hat. */
  hat?: number;
  hatColor?: string;
}

/**
 * One face texture per skin tone, wrapped on the head. Eyes, brows and a small smile sit at u ≈ 0.25,
 * which on a three.js sphere is the +z side, the way people face.
 */
const faces = new Map<string, THREE.CanvasTexture>();
function face(skin: string, lashes = false): THREE.CanvasTexture {
  let t = faces.get(skin + lashes);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = skin;
  g.fillRect(0, 0, 256, 128);
  const cx = 64;
  g.fillStyle = '#2a2220';
  g.beginPath();
  g.ellipse(cx - 9, 62, 2.6, 3.4, 0, 0, Math.PI * 2);
  g.ellipse(cx + 9, 62, 2.6, 3.4, 0, 0, Math.PI * 2);
  g.fill();
  if (lashes) {
    g.strokeStyle = '#2a2220';
    g.lineWidth = 1.4;
    g.beginPath();
    for (const ex of [cx - 9, cx + 9]) {
      const o = ex < cx ? -1 : 1;
      g.moveTo(ex + o * 2.2, 59.5);
      g.lineTo(ex + o * 4.2, 57.5);
    }
    g.stroke();
  }
  g.strokeStyle = 'rgba(42,34,32,0.7)';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(cx - 13, 54);
  g.quadraticCurveTo(cx - 9, 51.5, cx - 5, 53.5);
  g.moveTo(cx + 5, 53.5);
  g.quadraticCurveTo(cx + 9, 51.5, cx + 13, 54);
  g.stroke();
  g.strokeStyle = '#7a3b32';
  g.lineWidth = 1.8;
  g.beginPath();
  g.arc(cx, 70, 5, 0.25 * Math.PI, 0.75 * Math.PI);
  g.stroke();
  g.fillStyle = 'rgba(225,120,110,0.28)';
  g.beginPath();
  g.ellipse(cx - 15, 70, 4, 2.6, 0, 0, Math.PI * 2);
  g.ellipse(cx + 15, 70, 4, 2.6, 0, 0, Math.PI * 2);
  g.fill();
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  faces.set(skin + lashes, t);
  return t;
}

/** Shapes and paints are shared by everyone, so a busy street stays cheap to draw. */
const cap = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 2, 7);
const lathe = (pts: number[][]) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 9).scale(1, 1, 0.62);
const SHAPES = {
  thigh: cap(1.3, 4.4).translate(0, -3.0, 0),
  shin: cap(1.05, 4.6).translate(0, -3.0, 0),
  shoe: cap(0.95, 2.0).rotateX(Math.PI / 2).scale(1, 0.75, 1).translate(0, -0.5, 0.6),
  hips: new THREE.SphereGeometry(2.55, 9, 6).scale(1, 0.7, 0.66),
  // Waist to rounded shoulders, flattened front to back.
  torso: lathe([[0, 0], [2.35, 0], [2.55, 1.8], [2.95, 4.6], [3.2, 6.9], [2.9, 8.2], [1.9, 8.9], [0.9, 9.1]]),
  // Feminine: fuller at the hip, in at the waist, narrower, softer shoulders.
  torsoF: lathe([[0, 0], [2.55, 0], [2.3, 1.6], [2.05, 3.4], [2.5, 5.5], [2.75, 6.9], [2.45, 8.1], [1.65, 8.8], [0.8, 9.0]]),
  skirt: new THREE.CylinderGeometry(2.1, 3.3, 5.6, 11, 1, true).translate(0, -2.8, 0),
  neck: new THREE.CylinderGeometry(0.75, 0.85, 1.6, 7),
  upperArm: cap(0.9, 3.2).translate(0, -2.4, 0),
  forearm: cap(0.78, 3.0).translate(0, -2.2, 0),
  hand: new THREE.SphereGeometry(0.82, 7, 5).scale(0.85, 1.1, 0.8),
  head: new THREE.SphereGeometry(2.3, 14, 10).scale(0.95, 1.1, 1),
  // Hugs the skull (no crown above it), so it reads as hair rather than a hat.
  hairCap: new THREE.SphereGeometry(2.38, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.98, 1.1, 1.03),
  hairLong: cap(2.1, 3.2).scale(1, 1, 0.55),
  bun: new THREE.SphereGeometry(1.05, 8, 6),
  // Hats sit on the head (centre at the head joint; the top of the head is at y ≈ 2.5).
  capCrown: new THREE.SphereGeometry(2.5, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.78, 1.04),
  capBrim: new THREE.CylinderGeometry(1.7, 1.7, 0.18, 12, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 1.2),
  beanie: new THREE.SphereGeometry(2.55, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(1, 1.08, 1.04),
  beanieCuff: new THREE.TorusGeometry(2.42, 0.32, 5, 16).rotateX(Math.PI / 2),
  pom: new THREE.SphereGeometry(0.6, 7, 5),
  sunCrown: new THREE.CylinderGeometry(1.9, 2.35, 1.7, 12),
  sunBrim: new THREE.CylinderGeometry(3.9, 3.9, 0.16, 16),
  pack: cap(2.2, 2.6).scale(1.05, 1, 0.55),
};
const paints = new Map<string, THREE.Material>();
const paint = (color: string) => {
  let m = paints.get(color);
  if (!m) paints.set(color, (m = new THREE.MeshLambertMaterial({ color, flatShading: true })));
  return m;
};
const headPaint = (skin: string, lashes: boolean) => {
  let m = paints.get(`face:${skin}:${lashes}`);
  if (!m) paints.set(`face:${skin}:${lashes}`, (m = new THREE.MeshLambertMaterial({ map: face(skin, lashes), side: THREE.FrontSide })));
  return m;
};
const skirtPaint = (color: string) => {
  let m = paints.get(`skirt:${color}`);
  if (!m) paints.set(`skirt:${color}`, (m = new THREE.MeshLambertMaterial({ color, flatShading: true, side: THREE.DoubleSide })));
  return m;
};
const crease = new THREE.LineBasicMaterial({ color: 0x3a2f25, transparent: true, opacity: 0.28 });
const creases = new Map<THREE.BufferGeometry, THREE.EdgesGeometry>();

interface Limbs {
  legs: { hip: THREE.Group; knee: THREE.Group }[];
  arms: { shoulder: THREE.Group; elbow: THREE.Group }[];
  body: THREE.Group;
  head: THREE.Group;
}

/**
 * A papercraft person with human proportions: hips, a tapered torso, neck and an egg-shaped head;
 * legs that bend at the knee and arms that bend at the elbow; hands, shoes and three hairstyles.
 * Folded-paper facets rather than blocks. About 28 units tall (a little larger than life so you can
 * find people in the city). userData.limbs holds the joints that move when they walk.
 */
export function paperPerson(look: Look, edges = false): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Group(); // bobs and sways as a whole
  g.add(body);
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    if (edges && geo !== SHAPES.head) {
      let e = creases.get(geo);
      if (!e) creases.set(geo, (e = new THREE.EdgesGeometry(geo, 40)));
      m.add(new THREE.LineSegments(e, crease));
    }
    parent.add(m);
    return m;
  };
  const joint = (parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const j = new THREE.Group();
    j.position.set(x, y, z);
    parent.add(j);
    return j;
  };
  const w = look.build ?? 1;
  const fem = look.figure === 1;
  const outfit = look.outfit ?? 0;
  const pants = paint(look.pants), shirt = paint(look.shirt), skin = paint(look.skin), hair = paint(look.hair);
  // Under a skirt or dress the legs are bare.
  const legPaint = outfit ? skin : pants;

  // Legs: hip, knee, ankle.
  const legs = [-1.35, 1.35].map((x) => {
    const hip = joint(body, x * w * (fem ? 0.95 : 1), 13.6);
    part(SHAPES.thigh, legPaint, hip);
    const knee = joint(hip, 0, -6.6);
    part(SHAPES.shin, legPaint, knee);
    part(SHAPES.shoe, paint('#3a302a'), joint(knee, 0, -6.4));
    return { hip, knee };
  });
  part(SHAPES.hips, outfit === 2 ? shirt : pants, body, 0, 13.8).scale.x = w * (fem ? 1.1 : 1);
  part(fem ? SHAPES.torsoF : SHAPES.torso, shirt, body, 0, 13.4).scale.set(w, 1, w);
  if (outfit) part(SHAPES.skirt, skirtPaint(outfit === 2 ? look.shirt : look.pants), body, 0, 14.6).scale.set(w, 1, w * 0.8);
  part(SHAPES.neck, skin, body, 0, 23.0);

  // Head and hair. The hair cap sits back on the head, leaving the face clear.
  const head = joint(body, 0, 25.9);
  part(SHAPES.head, headPaint(look.skin, fem), head);
  let h = 0;
  for (const c of look.hair + look.shirt) h = (h * 31 + c.charCodeAt(0)) | 0;
  // Left to chance, women mostly wear long hair or a bun and men mostly short hair; not always.
  const style = look.hairStyle ?? (fem ? [1, 1, 2, 1, 2, 0][Math.abs(h) % 6]! : [0, 0, 0, 0, 1, 2][Math.abs(h) % 6]!);
  // Tilted back: the hairline sits up on the forehead and the back covers the nape.
  part(SHAPES.hairCap, hair, head, 0, 0.05, -0.05).rotation.x = -0.5;
  if (style === 1) part(SHAPES.hairLong, hair, head, 0, -2.2, -1.35);
  if (style === 2) part(SHAPES.bun, hair, head, 0, 2.2, -1.7);
  if (look.hat) {
    const hatPaint = paint(look.hatColor ?? '#c8102e');
    if (look.hat === 1) {
      part(SHAPES.capCrown, hatPaint, head, 0, 0.75, -0.05);
      part(SHAPES.capBrim, hatPaint, head, 0, 0.85, 1.9).rotation.x = 0.12;
    } else if (look.hat === 2) {
      part(SHAPES.beanie, hatPaint, head, 0, 0.45, -0.05);
      part(SHAPES.beanieCuff, hatPaint, head, 0, 0.65, -0.05);
      part(SHAPES.pom, paint('#f4f1ea'), head, 0, 3.25, -0.1);
    } else {
      part(SHAPES.sunCrown, hatPaint, head, 0, 2.35, -0.05);
      part(SHAPES.sunBrim, hatPaint, head, 0, 1.55, -0.05);
    }
  }

  // Arms: shoulder, elbow, hand, hanging a little away from the body.
  const arms = [-1, 1].map((s) => {
    const shoulder = joint(body, s * (fem ? 2.75 : 3.15) * w, 21.4);
    shoulder.rotation.z = s * 0.1;
    part(SHAPES.upperArm, shirt, shoulder).scale.set(fem ? 0.88 : 1, 1, fem ? 0.88 : 1);
    const elbow = joint(shoulder, 0, -4.7);
    part(SHAPES.forearm, shirt, elbow);
    part(SHAPES.hand, skin, elbow, 0, -4.6);
    return { shoulder, elbow };
  });
  if (look.backpack) part(SHAPES.pack, paint(look.backpack), body, 0, 18.2, -2.6 * w);
  const limbs: Limbs = { legs, arms, body, head };
  g.userData.limbs = limbs;
  return g;
}

/**
 * Walking: hips swing, the knee folds as the leg comes through, arms swing opposite with a soft elbow,
 * and the body rises on each step. Standing: weight settled, arms relaxed, a slow look around.
 */
export function animateWalk(p: THREE.Object3D, t: number, moving: boolean): void {
  const l = p.userData.limbs as Limbs | undefined;
  if (!l) return;
  const ph = t * 9;
  l.legs.forEach((leg, i) => {
    const a = ph + i * Math.PI;
    leg.hip.rotation.x = moving ? -Math.sin(a) * 0.5 : 0;
    leg.knee.rotation.x = moving ? Math.max(0, Math.cos(a)) * 0.85 : 0.04;
  });
  l.arms.forEach((arm, i) => {
    const s = Math.sin(ph + i * Math.PI);
    arm.shoulder.rotation.x = moving ? s * 0.45 : 0.02;
    arm.elbow.rotation.x = moving ? -0.25 - Math.max(0, s) * 0.35 : -0.12;
  });
  l.body.position.y = moving ? Math.abs(Math.cos(ph)) * 0.55 : Math.sin(t * 1.6) * 0.08;
  l.body.rotation.y = moving ? Math.sin(ph) * 0.06 : 0;
  l.head.rotation.y = moving ? -Math.sin(ph) * 0.05 : Math.sin(t * 0.5) * 0.12;
}
