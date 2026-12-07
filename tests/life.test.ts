import { describe, expect, it } from 'vitest';
import { content } from '../src/engine/content';
import { acceptOffer, chooseDegree, newGame } from '../src/engine/engine';
import { rand } from '../src/engine/rng';
import {
  actionsAt,
  doAction,
  endDay,
  join,
  lifeActions,
  lifeCities,
  openShop,
  paths,
  placesOf,
  rules,
  rungCheck,
  setPrice,
  split,
  tripsFor,
  week,
  weekNet,
  sleep,
  travel,
  type Twins,
} from '../src/engine/life';
import type { Background, Degree } from '../src/engine/types';

const twins = (bg: Background = 'middle', degree: Degree = 'ms', offer = `${degree}-atlanta`, seed = 1): Twins =>
  split(acceptOffer(content, chooseDegree({ ...newGame(content, seed), background: bg, money: content.backgrounds.find((b) => b.id === bg)!.startMoney }, degree), offer));
const ids = (t: Twins, p: Parameters<typeof actionsAt>[1]) => actionsAt(t, p).filter((v) => v.ok).map((v) => v.action.id);
/** A season's routine: allowance and rent every week; pay, shop, and food only for the weeks you didn't play. */
const season = (w: ReturnType<typeof week>) => {
  const rest = rules.weeksPerSeason - 1;
  return rules.weeksPerSeason * (w.allowance - w.rent) + rest * (w.jobs.reduce((n, j) => n + j.pay, 0) + w.shop - w.food);
};
/** Stand somewhere without spending the time to get there. */
const put = (t: Twins, at: Twins['us']['at']): Twins => ({ ...t, [t.side]: { ...t[t.side], at } });
/** Do something, standing where it happens. */
const act = (t: Twins, id: string) => doAction(put(t, lifeActions.find((a) => a.id === id)!.at), id);
/** Sleep through days until it's this life's turn in this season. */
const skipTo = (t: Twins, turn: number, side: Twins['side']) => {
  while (t.turn < turn || t.side !== side) t = endDay(t);
  return t;
};

describe('the split', () => {
  it('one of you goes to the US on F-1, one stays in Shanghai; the US day comes first', () => {
    const t = twins();
    expect(t.side).toBe('us');
    expect(t.us).toMatchObject({ country: 'us', city: 'atlanta', visa: 'F-1', money: 6000 });
    expect(t.cn).toMatchObject({ country: 'cn', city: 'shanghai', visa: null, money: rules.cn.families.middle.startMoney });
    expect(t.us.skill).toEqual(t.cn.skill);
  });

  it('every US city with a real map has all its places and shop spots', () => {
    for (const c of lifeCities) {
      expect(Object.keys(c.places).sort()).toEqual(['campus', 'downtown', 'home', 'hospital', 'market', 'office']);
      expect(c.spots.length).toBeGreaterThan(1);
      expect(c.tea.prices).toContain(c.tea.price);
    }
  });
});

describe('needs', () => {
  it('an action takes its hours; hours make you hungrier; a late night leaves no time', () => {
    let t = twins();
    const h = t.us.needs.hunger;
    t = act(t, 'study-cs').t;
    expect(t.us.hour).toBe(rules.dayStart + 2);
    expect(t.us.needs.hunger).toBe(h + rules.perHour.hunger * 2);
    expect(t.us.skill.code).toBe(rules.startSkill.ms.code + 6);
    t = { ...t, us: { ...t.us, hour: 23.5 } };
    expect(actionsAt(t, 'home').some((v) => v.ok)).toBe(false);
  });

  it('you have to be there: doing something across town throws', () => {
    expect(() => doAction(twins(), 'study-cs')).toThrow(/home/);
  });

  it('travel takes time by distance and mode, and costs the fare', () => {
    const t = twins();
    const [walk, metro, car] = tripsFor(t, 'downtown');
    expect(walk!.hours).toBeGreaterThan(metro!.hours);
    expect(metro!.hours).toBeGreaterThan(car!.hours);
    const after = travel(t, 'downtown', 'transit');
    expect(after.us).toMatchObject({ at: 'downtown', hour: rules.dayStart + metro!.hours, money: 6000 - rules.us.trips.transit });
  });

  it('a week is seven days; class is weekdays only; Sunday night runs the rest of the season', () => {
    let t = twins();
    for (let d = 0; d < 5; d++) t = sleep(t);
    expect(t.us.day).toBe(5);
    expect(actionsAt(put(t, 'campus'), 'campus').find((v) => v.action.id === 'class')!.ok).toBe(false);
    t = sleep(t);
    t = sleep(t);
    expect([t.side, t.us.log.length, t.us.day]).toEqual(['cn', 1, 0]);
  });

  it('a short night leaves you tired', () => {
    const t = twins();
    expect(sleep({ ...t, us: { ...t.us, hour: 23.5 } }).us.needs.energy).toBeLessThan(sleep({ ...t, us: { ...t.us, hour: 21 } }).us.needs.energy);
  });

  it('eating costs money in each life’s own currency', () => {
    let t = twins();
    t = act(t, 'street-food').t;
    expect(t.us.money).toBe(6000 - 12);
    t = skipTo(t, 0, 'cn');
    const before = t.cn.money;
    t = act(t, 'street-food').t;
    expect(t.cn.money).toBe(before - 20);
  });

  it('low needs cut what a shift pays', () => {
    let t = join(twins(), 'campus-job');
    const fresh = act(t, 'campus-shift').money;
    t = { ...t, us: { ...t.us, needs: { energy: 10, hunger: 50, social: 50 } } };
    expect(act(t, 'campus-shift').money).toBeLessThan(fresh);
  });

  it('friends make the next morning less lonely', () => {
    let t = twins();
    t = act(t, 'friends').t;
    expect(t.us.friends).toBe(1);
    t = skipTo(t, 1, 'us');
    expect(t.us.needs.social).toBe(rules.wake.social + rules.wake.perFriend);
  });
});

describe('visa rules: the same dream, different walls', () => {
  it('F-1 can work on campus, from day one', () => {
    const t = twins();
    expect(rungCheck(t, 'us', 'campus-job').ok).toBe(true);
    expect(ids(join(t, 'campus-job'), 'campus')).toContain('campus-shift');
  });

  it('F-1 can’t take an off-campus internship before CPT opens in the first summer; Shanghai can', () => {
    let t = { ...twins(), us: { ...twins().us, skill: { code: 60, med: 5, biz: 5 } }, cn: { ...twins().cn, skill: { code: 60, med: 5, biz: 5 } } };
    const us = actionsAt(t, 'office').find((v) => v.action.id === 'interview-swe')!;
    expect(us.ok).toBe(false);
    expect(us.why).toMatch(/CPT/);
    expect(us.fact?.source).toBe('ecfr-214-2');
    expect(rungCheck(t, 'cn', 'swe').ok).toBe(true);
    t = skipTo(t, 3, 'us');
    expect(rungCheck(t, 'us', 'swe').ok).toBe(true);
  });

  it('F-1 can’t work their own bubble tea shop; the Shanghai you can open one', () => {
    let t = twins('rich');
    const us = rungCheck(t, 'us', 'tea');
    expect(us).toMatchObject({ ok: false, visa: true });
    expect(us.fact?.source).toBe('sits-work');
    expect(() => openShop(t, 'tech-square')).toThrow();
    t = skipTo(t, 0, 'cn');
    t = openShop(t, 'xujiahui');
    expect(t.cn.shop).toEqual({ spot: 'xujiahui', price: 15 });
    expect(t.cn.money).toBe(rules.cn.families.rich.startMoney - 60000);
    expect(placesOf(t.cn)).toContain('shop');
    expect(ids(t, 'shop')).toEqual(['tea-counter', 'tea-price']);
  });

  it('you can’t open a shop you can’t afford', () => {
    const t = skipTo(twins('poor'), 0, 'cn');
    expect(() => openShop(t, 'huashan')).toThrow(/savings/);
  });

  it('the doctor path is open in both lives; its next rung is for later', () => {
    const t = twins();
    expect(rungCheck(t, 'us', 'doctor').ok).toBe(true);
    expect(rungCheck(t, 'cn', 'doctor').ok).toBe(true);
    expect(rungCheck(t, 'us', 'doctor', 1)).toMatchObject({ ok: false });
    expect(ids(join(t, 'doctor'), 'hospital')).toContain('shadow');
  });

  it('the campus job is a US-only thing', () => {
    expect(rungCheck(twins(), 'cn', 'campus-job').ok).toBe(false);
  });
});

describe('money: pay, rent, and the routine', () => {
  it('a week in each life: allowance in, rent and food out', () => {
    const t = twins();
    const us = week(t, 'us');
    expect(us.rent).toBe(Math.round((20000 * 0.6) / 52));
    expect(us.allowance).toBe(Math.round(20000 / 52));
    expect(week(t, 'cn')).toMatchObject({ allowance: 700, rent: 25, food: 300 });
  });

  it('sleeping runs the season on routine, then hands the day to the other life', () => {
    let t = join(twins(), 'campus-job');
    const w = season(week(t, 'us'));
    t = endDay(t);
    expect(t.side).toBe('cn');
    expect(t.turn).toBe(0);
    expect(t.us.money).toBe(6000 + w);
    t = endDay(t);
    expect([t.side, t.turn]).toEqual(['us', 1]);
  });

  it('when money runs out, your parents cover it and it shows as owed', () => {
    let t = twins('poor');
    t = skipTo(t, 0, 'cn');
    t = { ...t, cn: { ...t.cn, money: 0 } };
    t = endDay(t);
    expect(t.cn.money).toBe(0);
    expect(t.cn.owed).toBe(-season(week(t, 'cn')));
  });

  it('a shop’s price changes how many come in', () => {
    let t = skipTo(twins('rich'), 0, 'cn');
    t = openShop(t, 'huashan');
    const cheap = act(setPrice(t, 12), 'tea-counter').text;
    const dear = act(setPrice(t, 22), 'tea-counter').text;
    expect(parseInt(cheap)).toBeGreaterThan(parseInt(dear));
  });

  it('trips cost each city’s fares', () => {
    const t = twins();
    expect(tripsFor(t, 'campus').map((x) => x.cost)).toEqual([0, rules.us.trips.transit, rules.us.trips.car]);
    expect(tripsFor(t, 'campus')[1]!.label).toContain('MARTA');
  });
});

describe('content', () => {
  it('every action names a place, and every work action a real path', () => {
    const pathIds = new Set(paths.map((p) => p.id));
    for (const a of lifeActions) {
      expect(['home', 'campus', 'office', 'hospital', 'market', 'downtown', 'shop']).toContain(a.at);
      if (a.work) expect(pathIds.has(a.work)).toBe(true);
      if (a.interview) expect(pathIds.has(a.interview)).toBe(true);
    }
  });

  it('every fact cites a known source', () => {
    const ids = new Set(content.sources.map((s) => s.id));
    for (const f of Object.values(rules.facts)) expect(ids.has(f.source)).toBe(true);
  });
});

describe('1,000 seeded two-life runs', () => {
  it('both lives reach the end of the slice, every day can end, and money never goes negative', () => {
    const offers = content.offers.filter((o) => ['atlanta', 'memphis'].includes(o.city));
    const bgs: Background[] = ['rich', 'middle', 'poor'];
    for (let seed = 1; seed <= 1000; seed++) {
      let r = seed;
      let x: number;
      const bg = bgs[seed % 3]!;
      const o = offers[seed % offers.length]!;
      let s = chooseDegree({ ...newGame(content, seed), background: bg, money: content.backgrounds.find((b) => b.id === bg)!.startMoney }, o.degree);
      let t = split(acceptOffer(content, s, o.id));
      let days = 0;
      while (!t.done) {
        if (++days > rules.years * 8 * rules.daysPerWeek + 1) throw new Error(`run ${seed} never ended`);
        const l = t[t.side];
        // Sometimes start something: a job, pre-med, or a shop if the savings cover it.
        [x, r] = rand(r);
        for (const p of ['campus-job', 'doctor']) if (x < 0.3 && rungCheck(t, t.side, p).ok && !l.jobs.some((j) => j.path === p)) t = join(t, p);
        const spot = t[t.side].country === 'cn' ? (t[t.side].money > 60000 ? 'xujiahui' : 'huashan') : null;
        if (spot && x > 0.7 && !t[t.side].shop && rungCheck(t, 'cn', 'tea').ok && t[t.side].money >= (spot === 'xujiahui' ? 60000 : 20000)) t = openShop(t, spot);
        for (let steps = 0; steps < 12; steps++) {
          // Go somewhere (sometimes), then do something there.
          [x, r] = rand(r);
          const places = placesOf(t[t.side]);
          const to = places[Math.floor(x * places.length)]!;
          const trip = to === t[t.side].at ? null : tripsFor(t, to).find((v) => v.ok);
          if (trip) t = travel(t, to, trip.mode);
          const here = actionsAt(t, t[t.side].at).filter((v) => v.ok);
          if (!here.length) continue;
          [x, r] = rand(r);
          t = doAction(t, here[Math.floor(x * here.length)]!.action.id).t;
          expect(t[t.side].hour).toBeLessThanOrEqual(rules.dayEnd);
        }
        t = sleep(t);
        for (const c of ['us', 'cn'] as const) expect(t[c].money).toBeGreaterThanOrEqual(0);
      }
      expect(t.turn).toBe(rules.years * 4);
      expect(t.us.log.length).toBe(rules.years * 4);
      expect(t.cn.log.length).toBe(rules.years * 4);
    }
  }, 60_000);
});
