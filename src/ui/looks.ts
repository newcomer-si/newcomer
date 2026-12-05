import type { Look } from '../three/city3d';

/** Paper colours you can dress in. Each list has at most 8, so a whole look packs into 12 bits for other players. */
export const SHIRTS = ['#1d2b44', '#c8102e', '#2f6f5e', '#d98a3d', '#6b5ca5', '#c25b7a', '#3f7cc0', '#e0b84a'];
export const SKINS = ['#f3d7c0', '#f2d2b4', '#e2b893', '#c68e62', '#a8714c', '#8d5a3b', '#6e4630'];
export const HAIRS = ['#1a1411', '#2b1b10', '#7a4a24', '#d9b46a', '#9a9a9a', '#b0302a'];
/** The last one is "no backpack". */
export const PACKS = ['#c8102e', '#1d2b44', '#e8dfcf', '#2f6f5e', '#e0b84a', ''];

/** The crowd's looks (and the people you meet). */
export const LOOKS: Look[] = [
  { shirt: '#2f6f5e', pants: '#2d3a4a', skin: '#f1cfae', hair: '#1c1410' },
  { shirt: '#d98a3d', pants: '#3b3f46', skin: '#c68e62', hair: '#2b1b10' },
  { shirt: '#6b5ca5', pants: '#22272e', skin: '#8d5a3b', hair: '#121212' },
  { shirt: '#c25b7a', pants: '#4a4f6a', skin: '#f3d7c0', hair: '#7a4a24' },
  { shirt: '#3f7cc0', pants: '#5b4a3a', skin: '#e2b893', hair: '#1a1410' },
  { shirt: '#e8dfcf', pants: '#2b3d5a', skin: '#a8714c', hair: '#0e0c0b' },
  { shirt: '#e0b84a', pants: '#3a3a3a', skin: '#f0c9a4', hair: '#d9b46a' },
  { shirt: '#5a6b7a', pants: '#1f2a36', skin: '#6e4630', hair: '#0f0d0c' },
];

const NAMES = ['Mei', 'Arjun', 'Lina', 'Tomás', 'Ada', 'Kenji', 'Zara', 'Yusuf', 'Hana', 'Diego', 'Nia', 'Wei', 'Sofia', 'Omar', 'Priya', 'Leo'];

export interface Me {
  name: string;
  shirt: number;
  skin: number;
  hair: number;
  pack: number;
  /** 0 masculine, 1 feminine. */
  figure: number;
  /** Hair style: 0 short, 1 long, 2 bun. */
  style: number;
  /** 0 trousers, 1 skirt, 2 dress. */
  outfit: number;
  /** Real players always wear a hat (that's how you tell them from the crowd): 0 cap, 1 beanie, 2 sun hat. */
  hat: number;
  /** Index into SHIRTS. */
  hatColor: number;
}

export const FIGURES = ['Masculine', 'Feminine'];
export const STYLES = ['Short', 'Long', 'Bun'];
export const OUTFITS = ['Trousers', 'Skirt', 'Dress'];
export const HATS = ['Cap', 'Beanie', 'Sun hat'];

const KEY = 'newcomer:me';

export function loadMe(): Me {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '') as Partial<Me> & { n?: string };
    // Older saves had no figure: pick one, the way a first visit does.
    if (typeof v.shirt === 'number') return typeof v.figure === 'number' ? { ...(v as Me), hat: Math.min(2, v.hat ?? 0), hatColor: v.hatColor ?? 1 } : withFigure(v as Me);
    if (v.n) return withFigure({ ...DEFAULT, name: v.n });
  } catch {
    // first visit
  }
  return withFigure({ ...DEFAULT, name: NAMES[Math.floor(Math.random() * NAMES.length)]! });
}

/** A first look: a woman or a man, even odds, with a fitting hair style. Change it any time. */
function withFigure(m: Me): Me {
  const figure = Math.random() < 0.5 ? 1 : 0;
  const me = { ...m, figure, style: figure ? 1 : 0, outfit: 0 };
  saveMe(me);
  return me;
}

export function saveMe(me: Me): void {
  localStorage.setItem(KEY, JSON.stringify(me));
}

/** Navy shirt and a red backpack: the look you start with. */
const DEFAULT: Me = { name: '', shirt: 0, skin: 1, hair: 0, pack: 0, figure: 0, style: 0, outfit: 0, hat: 0, hatColor: 1 };

/** Bits: shirt 0-2, skin 3-5, hair 6-8, backpack 9-11, figure 12, hair style 13-14, clothes 15-16, hat 17-18, hat colour 19-21. */
export const encode = (m: Me): number =>
  m.shirt | (m.skin << 3) | (m.hair << 6) | (m.pack << 9) | ((m.figure & 1) << 12) | ((m.style & 3) << 13) | ((m.outfit & 3) << 15) | ((m.hat & 3) << 17) | ((m.hatColor & 7) << 19);

export function decode(code: number): Me {
  const at = <T,>(list: T[], i: number) => Math.min(list.length - 1, i & 7);
  return {
    name: '',
    shirt: at(SHIRTS, code),
    skin: at(SKINS, code >> 3),
    hair: at(HAIRS, code >> 6),
    pack: at(PACKS, code >> 9),
    figure: (code >> 12) & 1,
    style: Math.min(2, (code >> 13) & 3),
    outfit: Math.min(2, (code >> 15) & 3),
    hat: Math.min(2, (code >> 17) & 3),
    hatColor: at(SHIRTS, code >> 19),
  };
}

export function toLook(m: Me): Look {
  const pack = PACKS[m.pack] ?? '';
  return { shirt: SHIRTS[m.shirt]!, pants: '#3b4a5e', skin: SKINS[m.skin]!, hair: HAIRS[m.hair]!, backpack: pack || undefined, figure: m.figure, hairStyle: m.style, outfit: m.outfit, hat: m.hat + 1, hatColor: SHIRTS[m.hatColor] };
}
