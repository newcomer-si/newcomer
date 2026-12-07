import { roomHas } from '../src/three/room';
import { describe, expect, it } from 'vitest';
import { content, validate } from '../src/engine/content';
import { playRun } from './sim';

describe('content', () => {
  it('passes the content linter', () => {
    expect(validate(content)).toEqual([]);
  });

  it('has at least 30 event cards and 6 cities', () => {
    expect(content.cards.filter((c) => !c.repeatable).length).toBeGreaterThanOrEqual(30);
    expect(content.cities.length).toBe(6);
  });

  it('every degree has an offer each background can accept', () => {
    for (const d of ['ba', 'ms', 'phd'] as const) expect(content.offers.filter((o) => o.degree === d).length).toBe(6);
  });

  it('ordinary-season cards do not loop: none shows more than 4 times, Midterms at most twice', () => {
    let worst = 0;
    let midterms = 0;
    for (let seed = 0; seed < 1000; seed++) {
      const { cards } = playRun(content, seed);
      const count: Record<string, number> = {};
      for (const c of cards) if (c.startsWith('season-')) count[c] = (count[c] ?? 0) + 1;
      worst = Math.max(worst, ...Object.values(count), 0);
      midterms = Math.max(midterms, count['season-school-fall'] ?? 0);
    }
    expect(worst).toBeLessThanOrEqual(4);
    expect(midterms).toBeLessThanOrEqual(2);
  });

  it('2,000 bot runs all end, and every ending is reachable', () => {
    const tally: Record<string, number> = {};
    const seen = new Set<string>();
    for (let seed = 0; seed < 2000; seed++) {
      const { state, cards } = playRun(content, seed, seed % 4 === 0 ? 'grinder' : 'stayer');
      expect(state.phase).toBe('ended');
      expect(state.turn).toBeLessThanOrEqual(content.meta.maxTurns);
      const key = `${state.degree}:${state.endingId}`;
      tally[key] = (tally[key] ?? 0) + 1;
      cards.forEach((c) => seen.add(c));
    }
    console.log('endings by degree over 2,000 runs:', tally);
    for (const id of ['green-card', 'at-a-cost', 'still-waiting', 'going-home', 'out-of-status'])
      expect(Object.keys(tally).some((k) => k.endsWith(`:${id}`)), id).toBe(true);
    const never = content.cards.map((c) => c.id).filter((id) => !seen.has(id));
    expect(never, 'cards no random run ever drew').toEqual([]);
  });

  it('every activity happens at a prop that exists in its place\'s room', () => {
    for (const a of content.activities) {
      expect(a.prop, a.id).toBeTruthy();
      expect(roomHas(a.place, a.prop!), `${a.id} → ${a.place}/${a.prop}`).toBe(true);
    }
  });
});
