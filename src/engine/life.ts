import { rand } from './rng';
import type { Background, Degree, Fact, GameState } from './types';
import type { Prop } from './day';
import rulesJson from '../../content/lives/rules.json';
import citiesJson from '../../content/lives/cities.json';
import careersJson from '../../content/lives/careers.json';
import actionsJson from '../../content/lives/actions.json';
import offersJson from '../../content/offers.json';
import backgroundsJson from '../../content/backgrounds.json';
import meta from '../../content/meta.json';

/**
 * Two lives at once: at the offer letters one of you flies to the US and one stays in Shanghai.
 * Each life plays the same day loop (needs, work, rent) and the rest of each season runs on routine.
 * Pure: the same state and seed always give the same result. Numbers are game numbers, not statistics.
 */

export type Country = 'us' | 'cn';
export const COUNTRIES: Country[] = ['us', 'cn'];
export type PlaceId = 'home' | 'campus' | 'office' | 'hospital' | 'market' | 'downtown' | 'shop';
export const NEEDS = ['energy', 'hunger', 'social'] as const;
export type Need = (typeof NEEDS)[number];
export type Needs = Record<Need, number>;
export const SKILLS = ['code', 'med', 'biz'] as const;
export type Skill = (typeof SKILLS)[number];
export type Skills = Record<Skill, number>;

/** A value that can differ by country: a number or text, or one per country. */
export type ByCountry<T> = T | { us?: T; cn?: T };

export interface Spot {
  id: string;
  name: string;
  geo: [number, number];
  setup: number;
  rent: number;
  /** Cups a day at the usual price on an ordinary day. */
  traffic: number;
  /** Weekly wages for the staff who run it when you're not there (0 = a stall only you run). */
  staff: number;
}

export interface LifeCity {
  id: string;
  country: Country;
  name: string;
  world: string;
  transit: string;
  places: Record<Exclude<PlaceId, 'shop'>, { name: string; geo: [number, number] }>;
  spots: Spot[];
  tea: { price: number; prices: number[]; cupCost: number };
}

export interface Rung {
  title: ByCountry<string>;
  need?: Partial<Skills>;
  interview?: boolean;
  /** Weekly pay on routine, and what one played shift pays. */
  pay?: ByCountry<number>;
  shift?: ByCountry<number>;
  energy?: number;
  skill?: Partial<Skills>;
  /** What the US twin's F-1 allows: cpt = from the first summer; never = not on F-1. Absent = allowed. */
  us?: 'cpt' | 'never';
  /** Shown on the ladder, playable in a later slice. */
  later?: boolean;
}

export interface Path {
  id: string;
  emoji: string;
  name: string;
  country?: Country;
  place: PlaceId;
  blurb: string;
  rungs: Rung[];
  fact?: ByCountry<string>;
}

export interface LifeAction {
  id: string;
  at: PlaceId;
  prop?: Prop;
  emoji: string;
  label: ByCountry<string>;
  needs?: Partial<Needs>;
  money?: ByCountry<number>;
  skill?: Partial<Skills>;
  friends?: number;
  calls?: number;
  /** A shift at this path's job (you need the job). */
  work?: string;
  /** Interview for this path's first rung. */
  interview?: string;
  shop?: 'work' | 'price';
  result: ByCountry<string>;
}

export interface Rules {
  years: number;
  weeksPerSeason: number;
  slotsPerDay: number;
  drift: Partial<Needs>;
  wake: Needs & { perFriend: number };
  maxFriends: number;
  maxJobs: number;
  startSkill: Record<Degree, Skills>;
  us: { currency: string; rentShare: number; foodShare: number; trips: { transit: number; car: number } };
  cn: { currency: string; city: string; rent: number; food: number; trips: { transit: number; car: number }; families: Record<Background, { startMoney: number; allowance: number }> };
  facts: Record<string, Fact>;
}

export const rules = rulesJson as unknown as Rules;
export const lifeCities = citiesJson as unknown as LifeCity[];
export const paths = careersJson as unknown as Path[];
export const lifeActions = actionsJson as unknown as LifeAction[];

export interface Job {
  path: string;
  rung: number;
}

export interface SeasonLog {
  turn: number;
  income: number;
  costs: number;
  /** Money after the season, and what your parents covered when it ran out. */
  money: number;
  owed: number;
  perf: number;
}

export interface Life {
  country: Country;
  city: string;
  money: number;
  /** What your parents covered when the money ran out. */
  owed: number;
  needs: Needs;
  skill: Skills;
  jobs: Job[];
  shop: { spot: string; price: number } | null;
  friends: number;
  calls: number;
  /** 0 morning, 1 afternoon, 2 evening, 3 = the day is done. */
  slot: number;
  visa: string | null;
  /** The season you last interviewed in, per path (one try a season). */
  tried: Record<string, number>;
  log: SeasonLog[];
}

export interface Twins {
  v: 1;
  seed: number;
  background: Background;
  degree: Degree;
  offerId: string;
  /** Season index: 0 = Year 1 Fall. */
  turn: number;
  /** Whose day it is. Each season the US day comes first, then China. */
  side: Country;
  us: Life;
  cn: Life;
  done: boolean;
  /** At the end: which life you'd choose. */
  pick: Country | null;
}

interface OldCity { id: string; living: number }
interface OldOffer { id: string; city: string; tuition: number; funding: number }
const offers = offersJson as OldOffer[];
const oldCityModules = import.meta.glob<OldCity>('../../content/cities/*.json', { eager: true, import: 'default' });
const oldCity = (id: string): OldCity => Object.values(oldCityModules).find((c) => c.id === id)!;
const studentFlow = (b: Background) => backgroundsJson.find((x) => x.id === b)!.studentFlow;

export const by = <T>(v: ByCountry<T> | undefined, c: Country): T | undefined =>
  v !== null && typeof v === 'object' && ('us' in (v as object) || 'cn' in (v as object)) ? (v as { us?: T; cn?: T })[c] : (v as T | undefined);

export const cityOf = (l: Life) => lifeCities.find((c) => c.id === l.city)!;
export const pathOf = (id: string) => paths.find((p) => p.id === id)!;
export const life = (t: Twins, c: Country = t.side) => t[c];
export const currency = (c: Country) => rules[c].currency;
export function fmt(c: Country, n: number): string {
  // Fares like $2.50 keep their cents; everything else is whole money.
  const v = Math.abs(n);
  const s = v < 100 && v % 1 ? v.toFixed(2) : Math.round(v).toLocaleString('en-US');
  return `${n < 0 ? '−' : ''}${currency(c)}${s}`;
}
/** Offers you can take as two lives: US cities that are built as real maps. */
export const twoLifeCities = () => lifeCities.filter((c) => c.country === 'us').map((c) => c.id);

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
const roll = (t: Twins, salt: number) => rand((t.seed ^ Math.imul(t.turn * 8 + (t.side === 'us' ? 0 : 4) + life(t).slot + 1, 0x9e3779b1) ^ salt) | 0)[0];

function wake(l: Life): Needs {
  const w = rules.wake;
  return { energy: w.energy, hunger: w.hunger, social: clamp(w.social + w.perFriend * l.friends) };
}

/** At the offer letters, you split. Same family, same degree; one of you takes the offer. */
export function split(s: GameState): Twins {
  if (s.phase !== 'life' || !s.offerId || !s.degree || !s.city) throw new Error('split needs an accepted offer');
  const us = lifeCities.find((c) => c.id === s.city && c.country === 'us');
  if (!us) throw new Error(`No two-life map for ${s.city}`);
  const base = (country: Country, city: string, money: number): Life => {
    const l: Life = { country, city, money, owed: 0, needs: { energy: 0, hunger: 0, social: 0 }, skill: { ...rules.startSkill[s.degree!] }, jobs: [], shop: null, friends: 0, calls: 0, slot: 0, visa: country === 'us' ? 'F-1' : null, tried: {}, log: [] };
    return { ...l, needs: wake(l) };
  };
  return {
    v: 1,
    seed: s.seed,
    background: s.background,
    degree: s.degree,
    offerId: s.offerId,
    turn: 0,
    side: 'us',
    us: base('us', us.id, s.money),
    cn: base('cn', rules.cn.city, rules.cn.families[s.background].startMoney),
    done: false,
    pick: null,
  };
}

// ---------- Work rules ----------

/** Can this life take this rung right now? Visa first, then skill. */
export function rungCheck(t: Twins, c: Country, pathId: string, rungIndex = 0): { ok: boolean; why?: string; fact?: Fact; visa?: boolean } {
  const p = pathOf(pathId);
  const r = p.rungs[rungIndex];
  const l = t[c];
  if (!r) return { ok: false, why: 'Top of the ladder' };
  if (p.country && p.country !== c) return { ok: false, why: 'Not in this life' };
  if (r.later) return { ok: false, why: 'Comes in a later year' };
  const factId = by(p.fact, c);
  const fact = factId ? rules.facts[factId] : undefined;
  if (c === 'us' && l.visa === 'F-1') {
    if (r.us === 'never') return { ok: false, why: 'Not allowed on F-1', fact, visa: true };
    if (r.us === 'cpt' && t.turn < 3) return { ok: false, why: 'F-1: off-campus work needs CPT, from your first summer', fact, visa: true };
  }
  for (const k of SKILLS) {
    const need = r.need?.[k] ?? 0;
    if (l.skill[k] < need) return { ok: false, why: `Needs ${k} skill ${need} (you have ${l.skill[k]})`, fact };
  }
  if (l.jobs.length >= rules.maxJobs && !l.jobs.some((j) => j.path === pathId)) return { ok: false, why: `You already have ${rules.maxJobs} things going. Quit one first.` };
  return { ok: true, fact };
}

export const hasJob = (l: Life, pathId: string) => l.jobs.some((j) => j.path === pathId);
export const rungOf = (l: Life, pathId: string) => {
  const j = l.jobs.find((x) => x.path === pathId);
  return j ? pathOf(pathId).rungs[j.rung]! : null;
};
export const title = (c: Country, r: Rung) => by(r.title, c) ?? '';

/** Start a path with no interview (a campus job, pre-med). Interviews happen at the place. */
export function join(t: Twins, pathId: string): Twins {
  const c = t.side;
  const p = pathOf(pathId);
  if (hasJob(t[c], pathId)) return t;
  if (p.rungs[0]!.interview) throw new Error(`${pathId} needs an interview`);
  if (pathId === 'tea') throw new Error('open a shop with openShop');
  if (!rungCheck(t, c, pathId).ok) throw new Error(`${c} can't join ${pathId}`);
  return { ...t, [c]: { ...t[c], jobs: [...t[c].jobs, { path: pathId, rung: 0 }] } };
}

export function quit(t: Twins, pathId: string): Twins {
  const c = t.side;
  const l = t[c];
  return { ...t, [c]: { ...l, jobs: l.jobs.filter((j) => j.path !== pathId), shop: pathId === 'tea' ? null : l.shop } };
}

/** Open your bubble tea shop at a spot: the setup cost comes out of your savings. */
export function openShop(t: Twins, spotId: string): Twins {
  const c = t.side;
  const l = t[c];
  const spot = cityOf(l).spots.find((s) => s.id === spotId);
  if (!spot) throw new Error(`No spot ${spotId}`);
  if (!rungCheck(t, c, 'tea').ok) throw new Error(`${c} can't open a shop`);
  if (l.money < spot.setup) throw new Error('Not enough savings');
  return { ...t, [c]: { ...l, money: l.money - spot.setup, shop: { spot: spotId, price: cityOf(l).tea.price }, jobs: [...l.jobs, { path: 'tea', rung: 0 }] } };
}

export function setPrice(t: Twins, price: number): Twins {
  const c = t.side;
  const l = t[c];
  if (!l.shop || !cityOf(l).tea.prices.includes(price)) throw new Error('bad price');
  return { ...t, [c]: { ...l, shop: { ...l.shop, price } } };
}

/** Cups sold in a day at a price. Higher prices lose some customers. luck: 0..1. */
export function cupsFor(city: LifeCity, spot: Spot, price: number, luck = 0.5): number {
  const base = city.tea.price;
  return Math.round(spot.traffic * Math.exp(-(price - base) / (base * 0.66)) * (0.75 + luck * 0.5));
}

/** A week of the shop on routine: staffed shops open 7 days, a stall only the 2 evenings you run it. */
export function shopWeek(l: Life): number {
  if (!l.shop) return 0;
  const city = cityOf(l);
  const spot = city.spots.find((s) => s.id === l.shop!.spot)!;
  const days = spot.staff > 0 ? 7 : 2;
  const margin = cupsFor(city, spot, l.shop.price) * (l.shop.price - city.tea.cupCost);
  return Math.round(days * margin - spot.rent - spot.staff);
}

/** How well you work when you're tired, hungry, or lonely. */
export function perf(n: Needs): number {
  const low = Math.min(n.energy, n.hunger, n.social);
  return low < 20 ? 0.7 : low < 40 ? 0.9 : 1;
}

// ---------- A day ----------

export interface ActionView {
  action: LifeAction;
  label: string;
  ok: boolean;
  why?: string;
  fact?: Fact;
}

export const placesOf = (l: Life): PlaceId[] => [...(Object.keys(cityOf(l).places) as PlaceId[]), ...(l.shop ? (['shop'] as PlaceId[]) : [])];

export function placeName(l: Life, p: PlaceId): string {
  if (p === 'shop') return `Your shop · ${cityOf(l).spots.find((s) => s.id === l.shop?.spot)?.name ?? ''}`;
  return cityOf(l).places[p].name;
}

export function placeGeo(l: Life, p: PlaceId): [number, number] {
  if (p === 'shop') return cityOf(l).spots.find((s) => s.id === l.shop?.spot)!.geo;
  return cityOf(l).places[p].geo;
}

/** What you could do here, including the things you can't yet (and why). */
export function actionsAt(t: Twins, p: PlaceId): ActionView[] {
  const c = t.side;
  const l = t[c];
  const out: ActionView[] = [];
  for (const a of lifeActions) {
    if (a.at !== p) continue;
    const label = by(a.label, c) ?? '';
    const cost = -(by(a.money, c) ?? 0);
    const v: ActionView = { action: a, label, ok: true };
    if (a.work) {
      const path = pathOf(a.work);
      if (path.country && path.country !== c) continue;
      // Not your job: shown only when it's one you could get, or the visa rule says why not.
      if (!hasJob(l, a.work)) continue;
    }
    if (a.interview) {
      if (hasJob(l, a.interview)) continue;
      const chk = rungCheck(t, c, a.interview);
      if (!chk.ok) Object.assign(v, { ok: false, why: chk.why, fact: chk.visa ? chk.fact : undefined });
      else if (l.tried[a.interview] === t.turn) Object.assign(v, { ok: false, why: 'You interviewed this season. Try again next season.' });
    }
    if (a.shop && !l.shop) continue;
    if (cost > 0 && l.money < cost) Object.assign(v, { ok: false, why: `Costs ${fmt(c, cost)}` });
    if (l.slot >= rules.slotsPerDay) Object.assign(v, { ok: false, why: 'It’s late. Time to sleep.' });
    out.push(v);
  }
  return out;
}

export interface Done {
  t: Twins;
  text: string;
  /** Money this action made or cost. */
  money: number;
  fact?: Fact;
}

/** Do one thing: it takes a slot of the day, moves needs, skills, and money. */
export function doAction(t: Twins, id: string): Done {
  const c = t.side;
  const a = lifeActions.find((x) => x.id === id);
  if (!a) throw new Error(`No action ${id}`);
  const view = actionsAt(t, a.at).find((v) => v.action.id === id);
  if (!view?.ok) throw new Error(`Can't ${id} now: ${view?.why ?? 'not here'}`);
  let l: Life = { ...t[c], needs: { ...t[c].needs }, skill: { ...t[c].skill } };
  let money = by(a.money, c) ?? 0;
  let text = by(a.result, c) ?? '';
  let fact: Fact | undefined;
  const addSkill = (s?: Partial<Skills>, k = 1) => {
    for (const x of SKILLS) l.skill[x] = clamp(l.skill[x] + Math.round((s?.[x] ?? 0) * k));
  };
  for (const n of NEEDS) l.needs[n] = clamp(l.needs[n] + (a.needs?.[n] ?? 0));
  addSkill(a.skill);
  if (a.work) {
    const r = rungOf(l, a.work)!;
    const k = perf(t[c].needs);
    const pay = Math.round((by(r.shift, c) ?? 0) * k);
    money += pay;
    l.needs.energy = clamp(l.needs.energy - (r.energy ?? 20));
    addSkill(r.skill);
    if (pay && k < 1) text += ' You were running low, so it went slower.';
  }
  if (a.interview) {
    const r = pathOf(a.interview).rungs[0]!;
    const need = r.need?.code ?? 0;
    const chance = Math.max(0.1, Math.min(0.9, 0.4 + (l.skill.code - need) / 60 + (Math.min(l.needs.energy, l.needs.hunger) >= 40 ? 0.15 : -0.15)));
    l.tried = { ...l.tried, [a.interview]: t.turn };
    l.needs.energy = clamp(l.needs.energy - 15);
    if (roll(t, 11) < chance) {
      l.jobs = [...l.jobs, { path: a.interview, rung: 0 }];
      text = `They call back the same afternoon: you're the new ${title(c, r).toLowerCase()}.`;
      if (c === 'us') fact = rules.facts['f1-off-campus'];
    } else {
      text = 'They went with someone else. The recruiter says to try again next season, and means it.';
    }
  }
  if (a.shop === 'work' && l.shop) {
    const city = cityOf(l);
    const spot = city.spots.find((s) => s.id === l.shop!.spot)!;
    const cups = Math.round(cupsFor(city, spot, l.shop.price, roll(t, 13)) * perf(t[c].needs));
    const day = cups * (l.shop.price - city.tea.cupCost) - Math.round((spot.rent + spot.staff) / 7);
    money += day;
    l.needs.energy = clamp(l.needs.energy - 25);
    addSkill({ biz: 4 });
    text = `${cups} cups at ${fmt(c, l.shop.price)}. After the day's rent and cups: ${day >= 0 ? '+' : ''}${fmt(c, day)}.`;
  }
  if (a.friends) l.friends = Math.min(rules.maxFriends, l.friends + a.friends);
  if (a.calls) l.calls += a.calls;
  // Time passes: you get hungrier and a little lonelier.
  for (const n of NEEDS) l.needs[n] = clamp(l.needs[n] + (rules.drift[n] ?? 0));
  l = { ...l, money: l.money + money, slot: l.slot + 1 };
  return { t: { ...t, [c]: l }, text, money, fact };
}

export interface Trip {
  mode: 'walk' | 'transit' | 'car';
  label: string;
  cost: number;
  seconds: number;
  ok: boolean;
}

export function tripsFor(t: Twins): Trip[] {
  const c = t.side;
  const l = t[c];
  const cost = rules[c].trips;
  return [
    { mode: 'walk', label: '🚶 Walk', cost: 0, seconds: 2.2, ok: true },
    { mode: 'transit', label: `🚇 ${cityOf(l).transit}`, cost: cost.transit, seconds: 1.3, ok: l.money >= cost.transit },
    { mode: 'car', label: c === 'us' ? '🚗 Rideshare' : '🚕 Didi', cost: cost.car, seconds: 0.7, ok: l.money >= cost.car },
  ];
}

export function pay(t: Twins, amount: number): Twins {
  const c = t.side;
  return { ...t, [c]: { ...t[c], money: t[c].money - amount } };
}

// ---------- The rest of the season, on routine ----------

export interface Week {
  allowance: number;
  jobs: { title: string; pay: number }[];
  shop: number;
  rent: number;
  food: number;
}

/** One ordinary week of this life: what comes in, what goes out. */
export function week(t: Twins, c: Country): Week {
  const l = t[c];
  const k = perf(l.needs);
  let allowance: number, rent: number, food: number;
  if (c === 'us') {
    const offer = offers.find((o) => o.id === t.offerId)!;
    const living = oldCity(offer.city).living;
    // Your I-20 money (family, loan, or stipend) covers tuition and living costs; a stipend bigger than both is yours.
    allowance = Math.round((living + Math.max(0, offer.funding - offer.tuition - living) + studentFlow(t.background)) / 52);
    rent = Math.round((living * rules.us.rentShare) / 52);
    food = Math.round((living * rules.us.foodShare) / 52);
  } else {
    allowance = rules.cn.families[t.background].allowance;
    rent = rules.cn.rent;
    food = rules.cn.food;
  }
  const jobs = l.jobs
    .filter((j) => j.path !== 'tea')
    .map((j) => {
      const r = pathOf(j.path).rungs[j.rung]!;
      return { title: title(c, r), pay: Math.round((by(r.pay, c) ?? 0) * k) };
    });
  return { allowance, jobs, shop: shopWeek(l), rent, food };
}

export const weekNet = (w: Week) => w.allowance + w.jobs.reduce((n, j) => n + j.pay, 0) + w.shop - w.rent - w.food;

/** Sleep: the rest of the season runs on your routine, then the other life takes its day. */
export function endDay(t: Twins): Twins {
  const c = t.side;
  const l = t[c];
  const w = week(t, c);
  const weeks = rules.weeksPerSeason;
  const income = weeks * (w.allowance + w.jobs.reduce((n, j) => n + j.pay, 0) + Math.max(0, w.shop));
  const costs = weeks * (w.rent + w.food + Math.max(0, -w.shop));
  let money = l.money + income - costs;
  let owed = l.owed;
  if (money < 0) {
    // Out of money: your parents cover it, and it shows.
    owed += -money;
    money = 0;
  }
  const skill = { ...l.skill };
  for (const j of l.jobs) {
    const r = pathOf(j.path).rungs[j.rung]!;
    for (const k of SKILLS) skill[k] = clamp(skill[k] + (r.skill?.[k] ?? 0) * 2);
  }
  // School keeps teaching you, a little, all season.
  for (const k of SKILLS) skill[k] = clamp(skill[k] + 2);
  // A day with no one in it: a friend drifts away.
  const friends = l.needs.social < 20 ? Math.max(0, l.friends - 1) : l.friends;
  const done: Life = { ...l, money, owed, skill, friends, slot: 0, log: [...l.log, { turn: t.turn, income, costs, money, owed, perf: perf(l.needs) }] };
  const next: Life = { ...done, needs: wake(done) };
  const turn = c === 'cn' ? t.turn + 1 : t.turn;
  return { ...t, [c]: next, side: c === 'us' ? 'cn' : 'us', turn, done: turn >= rules.years * 4 };
}

export const choose = (t: Twins, pick: Country): Twins => ({ ...t, pick });

/** The comparison strip: the same few facts for each life. */
export function strip(t: Twins, c: Country) {
  const l = t[c];
  const jobs = l.jobs.map((j) => `${pathOf(j.path).emoji} ${title(c, pathOf(j.path).rungs[j.rung]!)}`);
  return {
    money: fmt(c, l.money),
    owed: l.owed ? fmt(c, l.owed) : null,
    job: jobs.length ? jobs.join(' + ') : 'Student',
    home: c === 'us' ? 'Shared apartment' : 'Dorm',
    friends: l.friends,
    calls: l.calls,
    visa: c === 'us' ? `🛂 ${l.visa} · ${Math.max(0, meta.schoolSeasons[t.degree] - t.turn) * 3} months of school left` : null,
  };
}
