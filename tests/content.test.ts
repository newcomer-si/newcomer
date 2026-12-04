import { describe, expect, it } from 'vitest';
import { content, validate } from '../src/engine/content';
import { findEnding, newGame, nextCard, step } from '../src/engine/engine';

describe('content', () => {
  it('passes validation', () => {
    expect(validate(content)).toEqual([]);
  });

  it('every seeded random run reaches an ending within maxTurns', () => {
    const tally: Record<string, number> = {};
    for (let seed = 0; seed < 1000; seed++) {
      let s = newGame(content, seed);
      let ending = findEnding(content, s);
      while (!ending) {
        expect(s.turn).toBeLessThanOrEqual(content.meta.maxTurns);
        const { card, state } = nextCard(content, s);
        s = step(state, card, seed % card.choices.length);
        ending = findEnding(content, s);
      }
      tally[ending.id] = (tally[ending.id] ?? 0) + 1;
    }
    console.log('ending distribution over 1000 runs:', tally);
  });
});
