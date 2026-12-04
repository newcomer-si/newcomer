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
