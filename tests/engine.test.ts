import { describe, expect, it } from 'vitest';
import { content } from '../src/engine/content';
import { acceptOffer, chooseDegree, currentCard, dayActivities, dayLeft, findEnding, herePlace, live, newGame, offerCheck, recap, step } from '../src/engine/engine';
import type { Background, Card, GameState } from '../src/engine/types';

const start = (background: Background, degree: 'ba' | 'ms' | 'phd', offerId: string): GameState =>
  acceptOffer(content, chooseDegree({ ...newGame(content, 1), background }, degree), offerId);
const card = (id: string): Card => content.cards.find((c) => c.id === id)!;
const offer = (id: string) => content.offers.find((o) => o.id === id)!;

describe('offer phase', () => {
  it('draws a background and starts in the offer phase', () => {
    const s = newGame(content, 42);
    expect(s.phase).toBe('offer');
    expect(['rich', 'middle', 'poor']).toContain(s.background);
  });

  it('proof of funds: rich can, middle needs a loan, poor cannot', () => {
    const s = (b: Background) => chooseDegree({ ...newGame(content, 1), background: b }, 'ms');
    expect(offerCheck(content, s('rich'), offer('ms-boston')).ok).toBe(true);
    expect(offerCheck(content, s('middle'), offer('ms-boston'))).toMatchObject({ ok: false, loan: true });
    expect(offerCheck(content, s('poor'), offer('ms-boston'))).toMatchObject({ ok: false, loan: false });
    expect(() => acceptOffer(content, s('poor'), 'ms-boston')).toThrow();
  });

  it('accepting sets the city, F-1 deadline, and origin flags', () => {
    const s = start('middle', 'ms', 'ms-austin');
    expect(s.phase).toBe('life');
    expect(s.city).toBe('austin');
    expect(s.visa).toEqual({ type: 'F-1', deadline: 9 });
    expect(Object.keys(s.flags).sort()).toEqual(['degree_adv', 'non_stem']);
  });
});

describe('life phase', () => {
  it('starts with the arrival card and picks the same card for the same state', () => {
    const s = start('rich', 'ba', 'ba-bay');
    expect(currentCard(content, s).id).toBe('arrival');
    const later = { ...s, turn: 5 };
    expect(currentCard(content, later).id).toBe(currentCard(content, later).id);
  });

  it('records where a hidden flag came from and reveals it later', () => {
    let s = start('middle', 'ms', 'ms-columbus');
    s = step(content, { ...s, turn: 2 }, card('credit-card'), 1);
    expect(s.flags.no_credit).toEqual({ turn: 2, label: 'Skip it. Your debit card works fine', place: 'downtown' });
    s = step(content, { ...s, turn: 12, visa: { type: 'H-1B', deadline: 30 } }, card('no-credit'), 0);
    expect(s.reveals).toEqual([
      { flag: 'no_credit', fromTurn: 2, fromPlace: 'downtown', label: 'Skip it. Your debit card works fine', atTurn: 12, atPlace: 'home', text: card('no-credit').reveal!.text },
    ]);
    expect(recap(content, s).items[0]).toMatchObject({ fromTurn: 2, atTurn: 12 });
  });

  it('roll bonuses reveal the flag that helped', () => {
    let s = start('middle', 'ms', 'ms-columbus');
    s = { ...s, turn: 8, visa: { type: 'OPT', deadline: 13 }, flags: { ...s.flags, cpt_intern: { turn: 3, label: 'Take it (CPT)', place: 'work' } } };
    const next = step(content, s, card('job-hunt'), 0);
    expect(next.last!.reveals.map((r) => r.flag)).toEqual(['cpt_intern']);
  });

  it('a deadline that passes ends the run out of status', () => {
    const s = start('middle', 'ms', 'ms-columbus');
    expect(findEnding(content, { ...s, turn: 9 })).toBe('out-of-status');
  });

  it('green card with a low bar is "at a cost"; going home wins over the clock', () => {
    const s = start('middle', 'ms', 'ms-columbus');
    expect(findEnding(content, { ...s, gc: true })).toBe('green-card');
    expect(findEnding(content, { ...s, gc: true, bars: { ...s.bars, family: 10 } })).toBe('at-a-cost');
    expect(findEnding(content, { ...s, turn: 9, flags: { going_home: { turn: 8, label: '', place: null } } })).toBe('going-home');
    expect(findEnding(content, { ...s, turn: 40, visa: { type: 'H-1B', deadline: null } })).toBe('still-waiting');
  });

  it('the priority date survives a category switch and the wait is shortened', () => {
    let s = start('middle', 'ms', 'ms-columbus');
    s = { ...s, turn: 20, pd: { turn: 16, cat: 'EB-2', shift: 0 }, visa: { type: 'H-1B', deadline: null } };
    s = step(content, s, card('eb-switch'), 0);
    expect(s.pd).toEqual({ turn: 16, cat: 'EB-3', shift: -4 });
  });
});

describe('the day', () => {
  const ids = (s: GameState, open = true) => dayActivities(content, s).filter((a) => a.open === open).map((a) => a.activity.id);

  it('the landing season has no day; later seasons have three parts, then the card', () => {
    let s = start('middle', 'ms', 'ms-columbus');
    expect(dayLeft(s)).toBe(false);
    s = { ...s, turn: 1 };
    expect(dayLeft(s)).toBe(true);
    s = live(content, s, 'class');
    s = live(content, s, 'friends');
    expect(herePlace(content, s)).toBe('downtown');
    s = live(content, s, 'call-home');
    expect(dayLeft(s)).toBe(false);
    expect(() => live(content, s, 'class')).toThrow();
    // The next season is a new day.
    expect(dayLeft({ ...s, turn: 2 })).toBe(true);
  });

  it('activities nudge money and bars', () => {
    const s = { ...start('middle', 'ms', 'ms-columbus'), turn: 1 };
    const t = live(content, s, 'friends');
    expect(t.money - s.money).toBe(-60);
    expect(t.bars.belonging - s.bars.belonging).toBe(2);
  });

  it('F-1 in term: campus work only, one shift a day; full time in summer', () => {
    let s = { ...start('middle', 'ms', 'ms-columbus'), turn: 1 };
    expect(ids(s)).toContain('campus-shift');
    expect(ids(s, false)).toContain('f1-off-campus');
    s = live(content, s, 'campus-shift');
    expect(ids(s)).not.toContain('campus-shift');
    expect(() => live(content, s, 'campus-shift')).toThrow();
    let summer = { ...start('middle', 'ms', 'ms-columbus'), turn: 3 };
    summer = live(content, live(content, summer, 'campus-shift-summer'), 'campus-shift-summer');
    expect(ids(summer)).toContain('campus-shift-summer');
  });

  it('OPT: work in your field, no gigs; H-1B: only for your sponsor', () => {
    const s = start('middle', 'ms', 'ms-columbus');
    const opt = { ...s, turn: 9, visa: { type: 'OPT', deadline: 13 } };
    expect(ids(opt)).toContain('opt-hunt');
    expect(ids({ ...opt, flags: { ...opt.flags, job: { turn: 8, label: '', place: null } } })).toContain('opt-job');
    expect(ids(opt, false)).toEqual(['opt-gig']);
    const h1b = { ...s, turn: 14, visa: { type: 'H-1B', deadline: 26 } };
    expect(ids(h1b)).toContain('h1b-job');
    expect(ids(h1b, false)).toEqual(['h1b-freelance']);
    expect(ids(h1b)).not.toContain('campus-shift');
  });
});

describe('the day: funded PhD', () => {
  it('an RA or TA already uses the 20 term hours; summer is open', () => {
    const s = { ...start('middle', 'phd', 'phd-columbus'), turn: 1 };
    const acts = dayActivities(content, s);
    expect(acts.find((a) => a.activity.id === 'campus-shift')).toBeUndefined();
    expect(acts.find((a) => a.activity.id === 'ra-hours')?.open).toBe(false);
    expect(dayActivities(content, { ...s, turn: 3 }).some((a) => a.activity.id === 'campus-shift-summer' && a.open)).toBe(true);
  });
});

describe('the day: rules', () => {
  it('a work rule joins the run facts once', () => {
    let s = { ...start('middle', 'ms', 'ms-columbus'), turn: 1 };
    s = live(content, s, 'campus-shift');
    s = live(content, { ...s, turn: 2 }, 'campus-shift');
    expect(s.facts.filter((f) => f.source === 'ecfr-214-2').length).toBe(1);
  });
});
