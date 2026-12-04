import { rand } from './rng';
import { STATS, type Card, type Conditions, type Content, type Ending, type GameState } from './types';

export function newGame(content: Content, seed: number): GameState {
  const { stats, status } = content.meta.start;
  return { turn: 0, seed, stats: { ...stats }, status: { ...status }, flags: [], history: [] };
}

function matches(when: Conditions, s: GameState): boolean {
  if (when.minTurn !== undefined && s.turn < when.minTurn) return false;
  if (when.maxTurn !== undefined && s.turn > when.maxTurn) return false;
  if (when.flags?.some((f) => !s.flags.includes(f))) return false;
  if (when.notFlags?.some((f) => s.flags.includes(f))) return false;
  if (when.status && !when.status.includes(s.status.type)) return false;
  return true;
}

export function findEnding(content: Content, s: GameState): Ending | null {
  const expired = s.status.deadlineTurn !== null && s.turn >= s.status.deadlineTurn;
  for (const e of content.endings) {
    const { statusExpired, ...rest } = e.when;
    if (statusExpired !== undefined && statusExpired !== expired) continue;
    if (matches(rest, s)) return e;
  }
  return null;
}

/** Picks the next card. Returns the card and the state with the advanced RNG seed. */
export function nextCard(content: Content, s: GameState): { card: Card; state: GameState } {
  const eligible = content.cards.filter((c) => matches(c.when, s));
  if (eligible.length === 0) throw new Error(`No eligible card at turn ${s.turn}`);
  const [r, seed] = rand(s.seed);
  const card = eligible[Math.floor(r * eligible.length)]!;
  return { card, state: { ...s, seed } };
}

export function step(s: GameState, card: Card, choiceIndex: number): GameState {
  const choice = card.choices[choiceIndex];
  if (!choice) throw new Error(`Card ${card.id} has no choice ${choiceIndex}`);
  const fx = choice.effects;
  const stats = { ...s.stats };
  for (const k of STATS) stats[k] = clamp(stats[k] + (fx[k] ?? 0));
  const flags = s.flags.filter((f) => !fx.clearFlags?.includes(f));
  for (const f of fx.setFlags ?? []) if (!flags.includes(f)) flags.push(f);
  return {
    ...s,
    turn: s.turn + 1,
    stats,
    flags,
    status: fx.status ? { ...fx.status } : s.status,
    history: [...s.history, { turn: s.turn, cardId: card.id, choice: choiceIndex }],
  };
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));
