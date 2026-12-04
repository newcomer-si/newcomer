import { describe, expect, it } from 'vitest';
import { findEnding, newGame, step } from '../src/engine/engine';
import type { Card, Content } from '../src/engine/types';

const card: Card = {
  id: 'c',
  title: 't',
  text: 'x',
  when: {},
  choices: [
    { label: 'a', effects: { money: 200, setFlags: ['f'] } },
    { label: 'b', effects: { career: -200, clearFlags: ['f'], status: { type: 'H-1B', deadlineTurn: null } } },
  ],
};
const content: Content = {
  meta: { rulesAsOf: '2026-12-01', maxTurns: 40, start: { stats: { money: 50, career: 50, belonging: 50, family: 50 }, status: { type: 'F-1', deadlineTurn: 2 } } },
  cards: [card],
  endings: [
    { id: 'expired', title: '', text: '', when: { statusExpired: true } },
    { id: 'flagged', title: '', text: '', when: { minTurn: 1, flags: ['f'] } },
  ],
  sources: [],
};

describe('engine', () => {
  it('clamps stats to 0..100 and sets flags', () => {
    const s = step(newGame(content, 1), card, 0);
    expect(s.stats.money).toBe(100);
    expect(s.flags).toEqual(['f']);
    expect(s.turn).toBe(1);
    expect(s.history).toEqual([{ turn: 0, cardId: 'c', choice: 0 }]);
  });

  it('changes status and clears flags', () => {
    const s = step(step(newGame(content, 1), card, 0), card, 1);
    expect(s.stats.career).toBe(0);
    expect(s.flags).toEqual([]);
    expect(s.status.type).toBe('H-1B');
  });

  it('ends when a status deadline passes', () => {
    const s = step(step(newGame(content, 1), card, 0), card, 0);
    expect(findEnding(content, s)?.id).toBe('expired');
  });

  it('a status change can remove the deadline', () => {
    const s = step(step(newGame(content, 1), card, 1), card, 1);
    expect(findEnding(content, s)).toBeNull();
  });

  it('matches flag-based endings', () => {
    expect(findEnding(content, step(newGame(content, 1), card, 0))?.id).toBe('flagged');
  });
});
