import type { GameState } from '../engine/types';

const KEY = 'newcomer.save.v2';

export function load(): GameState | null {
  try {
    const raw = localStorage.getItem(KEY);
    const s = raw ? (JSON.parse(raw) as GameState) : null;
    return s && typeof s.phase === 'string' && s.flags && !Array.isArray(s.flags) ? s : null;
  } catch {
    return null;
  }
}

export const save = (s: GameState) => localStorage.setItem(KEY, JSON.stringify(s));
export const clear = () => localStorage.removeItem(KEY);

/** Snapshots for rewind: the state just before each season's choice, plus the moment the offers opened. */
const SNAPS = 'newcomer.snaps.v1';
export type Snaps = Record<string, GameState>;
export function loadSnaps(): Snaps {
  try {
    return JSON.parse(localStorage.getItem(SNAPS) ?? '{}') as Snaps;
  } catch {
    return {};
  }
}
export const saveSnaps = (s: Snaps) => localStorage.setItem(SNAPS, JSON.stringify(s));
export const clearSnaps = () => localStorage.removeItem(SNAPS);
