import { describe, expect, it } from 'vitest';
import { content } from '../src/engine/content';
import { activitiesAt, doActivity, doMoment, lockAt, momentAt, tripsTo } from '../src/engine/day';
import { acceptOffer, chooseDegree, newGame } from '../src/engine/engine';
import type { GameState } from '../src/engine/types';

const student = (): GameState => acceptOffer(content, chooseDegree({ ...newGame(content, 1), background: 'middle' }, 'ms'), 'ms-atlanta');
const ids = (s: GameState, p: Parameters<typeof activitiesAt>[2]) => activitiesAt(content, s, p).map((a) => a.id);

describe('a day on the map', () => {
  it('F-1: the off-campus office is locked; you can only look', () => {
    const s = student();
    expect(lockAt(content, s, 'work')?.text).toMatch(/F-1/);
    expect(ids(s, 'work')).toEqual(['info-session']);
  });

  it('F-1 with an on-campus job can work a shift on campus', () => {
    const s = { ...student(), flags: { ...student().flags, campus_job: { turn: 1, label: 'Library front desk', place: 'campus' as const } } };
    expect(ids(s, 'campus')).toContain('campus-shift');
  });

  it('on OPT with a job, the office opens and the lock is gone', () => {
    const s = { ...student(), visa: { type: 'OPT', deadline: 20 }, flags: { ...student().flags, job: { turn: 8, label: '', place: 'work' as const } } };
    expect(lockAt(content, s, 'work')).toBeNull();
    expect(ids(s, 'work')).toEqual(['work-shift']);
  });

  it('every place always has something to do', () => {
    for (const p of ['campus', 'home', 'work', 'market', 'airport', 'downtown'] as const) expect(ids(student(), p).length).toBeGreaterThan(0);
  });

  it('a car needs a license; the city names its transit', () => {
    const s = student();
    expect(tripsTo(content, s).map((t) => [t.mode, t.ok])).toEqual([['walk', true], ['transit', true], ['car', true]]);
    expect(tripsTo(content, s)[1]!.label).toContain('MARTA');
    const noLicense = { ...s, flags: { ...s.flags, no_license: { turn: 2, label: 'Rely on friends and the bus', place: 'downtown' as const } } };
    expect(tripsTo(content, noLicense)[2]).toMatchObject({ ok: false, why: 'No driver’s license' });
  });

  it('doing something moves bars and money, and pays for the trip', () => {
    const s = student();
    const cook = activitiesAt(content, s, 'market').find((a) => a.id === 'cook')!;
    const after = doActivity(s, cook, 3);
    expect(after.bars.belonging).toBe(s.bars.belonging + 3);
    expect(after.money).toBe(s.money - 40 - 3);
    expect(after.turn).toBe(s.turn);
  });
});

describe('moments: people you meet', () => {
  it('a kindness comes back: helping the neighbor leads to the holiday dinner', () => {
    let s = student();
    const groceries = content.moments.find((x) => x.id === 'home-neighbor-groceries')!;
    s = doMoment(s, groceries, 0);
    expect(s.flags.m_neighbor?.label).toBe('Of course');
    expect(s.moments).toContain('home-neighbor-groceries');
    const winter = { ...s, turn: 1 };
    expect(momentAt(content, winter, 'home')?.id).toBe('home-neighbor-holiday');
  });

  it('each moment happens once', () => {
    let s = student();
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const m = momentAt(content, s, 'downtown');
      if (!m) break;
      expect(seen.has(m.id)).toBe(false);
      seen.add(m.id);
      s = doMoment(s, m, 1);
    }
  });

});
