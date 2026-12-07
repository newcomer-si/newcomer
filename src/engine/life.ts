import { rand } from './rng';
import type { Background, Degree, Fact, GameState } from './types';
import type { Prop } from './day';
import rulesJson from '../../content/lives/rules.json';
import citiesJson from '../../content/lives/cities.json';
import careersJson from '../../content/lives/careers.json';
import actionsJson from '../../content/lives/actions.json';
import peopleJson from '../../content/lives/people.json';
import goalsJson from '../../content/lives/goals.json';
import itemsJson from '../../content/lives/items.json';
import offersJson from '../../content/offers.json';
import backgroundsJson from '../../content/backgrounds.json';
import meta from '../../content/meta.json';

/**
 * Two lives at once: at the offer letters one of you flies to the US and one stays in Shanghai.
 * Each life is its own world (places, people, a season goal, one pressure: the visa clock there,
 * family and the exam here) on the same clock: a week per season, hour by hour, then the rest of
 * the season on routine. You switch between them whenever you like.
 * Pure: the same state and seed always give the same result. Numbers are game numbers, not statistics.
 */

export type Country = 'us' | 'cn';
export const COUNTRIES: Country[] = ['us', 'cn'];
/** A place in a city ('home', 'iso', 'station'…), or 'shop' once you've opened one. */
export type PlaceId = string;
export const NEEDS = ['energy', 'hunger', 'social'] as const;
export type Need = (typeof NEEDS)[number];
export type Needs = Record<Need, number>;
export const SKILLS = ['code', 'med', 'biz', 'exam'] as const;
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

export interface Place {
  name: string;
  geo: [number, number];
  emoji: string;
  /** Which papercraft room you walk into (src/three/room.ts). */
  room: string;
}

export interface LifeCity {
  id: string;
  country: Country;
  name: string;
  world: string;
  transit: string;
  places: Record<string, Place>;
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
  /** Hours per shift. */
  hours?: number;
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

/** What doing something (or answering someone) changes. */
export interface Effects {
  needs?: Partial<Needs>;
  money?: ByCountry<number>;
  skill?: Partial<Skills>;
  family?: number;
  friends?: number;
  calls?: number;
  flags?: string[];
  unflags?: string[];
  /** Extra time it takes (a conversation that turns into an evening). */
  hours?: number;
}

export interface LifeAction extends Effects {
  id: string;
  country?: Country;
  at: PlaceId;
  prop?: Prop;
  emoji: string;
  label: ByCountry<string>;
  /** A shift at this path's job (you need the job). */
  work?: string;
  /** Interview for this path's first rung. */
  interview?: string;
  shop?: 'work' | 'price';
  /** A practice exam: shows your score. */
  mock?: boolean;
  /** How long it takes. Work shifts take the job's hours. */
  hours: number;
  /** Only on weekdays (class, shifts) or only at the weekend. */
  days?: 'weekday' | 'weekend';
  /** A rule this teaches you (rules.facts id). */
  fact?: string;
  result: ByCountry<string>;
}

/** When something is on offer: by season, flags, jobs. */
export interface When {
  minTurn?: number;
  maxTurn?: number;
  flags?: string[];
  notFlags?: string[];
  job?: string;
  noShop?: boolean;
}

/** Someone at a place who wants something from you. Each person, once. */
export interface Person {
  id: string;
  country: Country;
  at: PlaceId;
  who: { name: string; role: string; figure?: number; outfit?: number; look: number };
  when?: When;
  /** The earlier choice this follows up on. */
  because?: string;
  text: string;
  choices: (Effects & { label: string; when?: When; result: string; fact?: string })[];
}

/** What a season goal checks. */
export interface Check {
  friends?: number;
  family?: number;
  flags?: string[];
  notFlags?: string[];
  job?: string;
  shop?: boolean;
  skill?: Partial<Skills>;
  anyOf?: Check[];
}

export interface Goal {
  country: Country;
  season: number;
  text: string;
  check: Check;
  win: Effects & { text: string };
  miss: Effects & { text: string };
}

export interface Rules {
  years: number;
  weeksPerSeason: number;
  dayStart: number;
  dayEnd: number;
  daysPerWeek: number;
  /** Needs drain by the hour while you're awake. */
  perHour: Needs;
  wake: Needs & { perFriend: number };
  maxFriends: number;
  maxJobs: number;
  startSkill: Record<Degree, Skills>;
  family: { start: number; perNight: Record<Country, number>; perSeason: Record<Country, number> };
  /** Flags that only count for the season they were set in (went home this season). */
  seasonFlags: string[];
  us: { currency: string; rentShare: number; foodShare: number; trips: { transit: number; car: number } };
  cn: { currency: string; city: string; rent: number; food: number; trips: { transit: number; car: number }; families: Record<Background, { startMoney: number; allowance: number }> };
  facts: Record<string, Fact>;
}

export const rules = rulesJson as unknown as Rules;
export const lifeCities = citiesJson as unknown as LifeCity[];
export const paths = careersJson as unknown as Path[];
export const lifeActions = actionsJson as unknown as LifeAction[];
export const people = peopleJson as unknown as Person[];
export const goals = goalsJson as unknown as Goal[];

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
  goal: string;
  won: boolean;
  /** What the goal's win or miss said. */
  note: string;
}

export interface Life {
  country: Country;
  city: string;
  /** This life's season: 0 = year 1 fall. Each life keeps its own, so you can switch any time. */
  turn: number;
  money: number;
  /** What your parents covered when the money ran out. */
  owed: number;
  needs: Needs;
  skill: Skills;
  /** 🏮 How close you are with your family, 0–100. */
  family: number;
  jobs: Job[];
  shop: { spot: string; price: number } | null;
  friends: number;
  calls: number;
  /** The clock: hours since midnight (7.5 = 7:30), and the day of the season's week (0 = Monday). */
  hour: number;
  day: number;
  /** Where you are standing. */
  at: PlaceId;
  visa: string | null;
  /** Choices that matter later, with the season they were made in. */
  flags: Record<string, number>;
  /** People you've already met (each once), and places where you met someone today. */
  met: string[];
  metToday: PlaceId[];
  /** The season you last interviewed in, per path (one try a season). */
  tried: Record<string, number>;
  log: SeasonLog[];
}

export interface Twins {
  v: 2;
  seed: number;
  background: Background;
  degree: Degree;
  offerId: string;
  /** The life you're playing right now. Switch any time. */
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
const roll = (t: Twins, salt: number) => {
  const l = life(t);
  return rand((t.seed ^ Math.imul(((l.turn * 2 + (t.side === 'us' ? 0 : 1)) * 8 + l.day) * 48 + Math.round(l.hour * 2) + 1, 0x9e3779b1) ^ salt) | 0)[0];
};
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const weekend = (l: Life) => l.day >= 5;
/** 13.5 → "1:30 p.m." */
export function clock(h: number): string {
  const hh = Math.floor(h) % 24, mm = Math.round((h % 1) * 60);
  return `${hh % 12 === 0 ? 12 : hh % 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'a.m.' : 'p.m.'}`;
}
export const has = (l: Life, f: string) => f in l.flags;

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
    const l: Life = {
      country, city, turn: 0, money, owed: 0, needs: { energy: 0, hunger: 0, social: 0 }, skill: { ...rules.startSkill[s.degree!] },
      family: rules.family.start, jobs: [], shop: null, friends: 0, calls: 0, hour: rules.dayStart, day: 0, at: 'home',
      visa: country === 'us' ? 'F-1' : null, flags: {}, met: [], metToday: [], tried: {}, log: [],
    };
    return { ...l, needs: wake(l) };
  };
  return {
    v: 2,
    seed: s.seed,
    background: s.background,
    degree: s.degree,
    offerId: s.offerId,
    side: 'us',
    us: base('us', us.id, s.money),
    cn: base('cn', rules.cn.city, rules.cn.families[s.background].startMoney),
    done: false,
    pick: null,
  };
}

export const lifeDone = (l: Life) => l.turn >= rules.years * 4;

/** Change lives. The one you leave waits exactly where you left it. */
export function switchLife(t: Twins): Twins {
  const other: Country = t.side === 'us' ? 'cn' : 'us';
  if (lifeDone(t[other])) return t;
  return { ...t, side: other };
}

// ---------- Effects ----------

/** Apply what an action or a person's choice does. Returns the life and the money it moved. */
function apply(l: Life, fx: Effects, c: Country, turn: number): { l: Life; money: number } {
  const needs = { ...l.needs };
  for (const n of NEEDS) needs[n] = clamp(needs[n] + (fx.needs?.[n] ?? 0));
  const skill = { ...l.skill };
  for (const k of SKILLS) skill[k] = clamp(skill[k] + (fx.skill?.[k] ?? 0));
  const flags = { ...l.flags };
  for (const f of fx.unflags ?? []) delete flags[f];
  for (const f of fx.flags ?? []) flags[f] ??= turn;
  const money = by(fx.money, c) ?? 0;
  return {
    l: {
      ...l,
      needs,
      skill,
      flags,
      money: l.money + money,
      family: clamp(l.family + (fx.family ?? 0)),
      friends: Math.min(rules.maxFriends, l.friends + (fx.friends ?? 0)),
      calls: l.calls + (fx.calls ?? 0),
    },
    money,
  };
}

function matches(l: Life, w: When | undefined): boolean {
  if (!w) return true;
  if (w.minTurn !== undefined && l.turn < w.minTurn) return false;
  if (w.maxTurn !== undefined && l.turn > w.maxTurn) return false;
  if (w.flags?.some((f) => !has(l, f))) return false;
  if (w.notFlags?.some((f) => has(l, f))) return false;
  if (w.job && !hasJob(l, w.job)) return false;
  if (w.noShop && l.shop) return false;
  return true;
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
    if (r.us === 'cpt' && l.turn < 3) return { ok: false, why: 'F-1: off-campus work needs CPT, from your first summer', fact, visa: true };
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

/** What a spot costs you to open: a partner (Lin Xiao) pays a quarter. */
export const setupCost = (l: Life, s: Spot) => Math.round(s.setup * (has(l, 'tea_partner') ? 0.75 : 1));

/** Open your bubble tea shop at a spot: the setup cost comes out of your savings. */
export function openShop(t: Twins, spotId: string): Twins {
  const c = t.side;
  const l = t[c];
  const spot = cityOf(l).spots.find((s) => s.id === spotId);
  if (!spot) throw new Error(`No spot ${spotId}`);
  if (!rungCheck(t, c, 'tea').ok) throw new Error(`${c} can't open a shop`);
  const cost = setupCost(l, spot);
  if (l.money < cost) throw new Error('Not enough savings');
  return { ...t, [c]: { ...l, money: l.money - cost, shop: { spot: spotId, price: cityOf(l).tea.price }, jobs: [...l.jobs, { path: 'tea', rung: 0 }] } };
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

// ---------- Places ----------

export const placesOf = (l: Life): PlaceId[] => [...Object.keys(cityOf(l).places), ...(l.shop ? ['shop'] : [])];

export function placeOf(l: Life, p: PlaceId): Place {
  if (p === 'shop') {
    const s = cityOf(l).spots.find((x) => x.id === l.shop?.spot)!;
    return { name: `Your shop · ${s.name}`, geo: s.geo, emoji: '🧋', room: 'teashop' };
  }
  return cityOf(l).places[p]!;
}
export const placeName = (l: Life, p: PlaceId) => placeOf(l, p).name;
export const placeGeo = (l: Life, p: PlaceId) => placeOf(l, p).geo;

// ---------- A day ----------

export interface ActionView {
  action: LifeAction;
  label: string;
  ok: boolean;
  why?: string;
  fact?: Fact;
}

/** Hours an action takes: a shift takes the job's hours. */
export const hoursOf = (l: Life, a: LifeAction) => (a.work ? (rungOf(l, a.work)?.hours ?? a.hours) : a.hours);

/** Hours pass: needs drain while you're awake. */
function pass(l: Life, h: number): Life {
  const needs = { ...l.needs };
  for (const n of NEEDS) needs[n] = clamp(needs[n] + rules.perHour[n] * h);
  return { ...l, needs, hour: Math.min(rules.dayEnd, l.hour + h) };
}

/** What you could do here, including the things you can't yet (and why). */
export function actionsAt(t: Twins, p: PlaceId): ActionView[] {
  const c = t.side;
  const l = t[c];
  const out: ActionView[] = [];
  for (const a of lifeActions) {
    if (a.at !== p || (a.country && a.country !== c)) continue;
    const label = by(a.label, c) ?? '';
    const cost = -(by(a.money, c) ?? 0);
    const v: ActionView = { action: a, label, ok: true };
    if (a.work) {
      const path = pathOf(a.work);
      if (path.country && path.country !== c) continue;
      if (!hasJob(l, a.work)) continue;
    }
    if (a.interview) {
      if (hasJob(l, a.interview)) continue;
      const chk = rungCheck(t, c, a.interview);
      if (!chk.ok) Object.assign(v, { ok: false, why: chk.why, fact: chk.visa ? chk.fact : undefined });
      else if (l.tried[a.interview] === l.turn) Object.assign(v, { ok: false, why: 'You interviewed this season. Try again next season.' });
    }
    if (a.shop && !l.shop) continue;
    if (cost > 0 && l.money < cost) Object.assign(v, { ok: false, why: `Costs ${fmt(c, cost)}` });
    if (a.days === 'weekday' && weekend(l)) Object.assign(v, { ok: false, why: 'Not at the weekend' });
    if (a.days === 'weekend' && !weekend(l)) Object.assign(v, { ok: false, why: 'Weekends only' });
    if (l.hour + hoursOf(l, a) > rules.dayEnd) Object.assign(v, { ok: false, why: `Takes ${hoursOf(l, a)} h; it's ${clock(l.hour)}` });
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

/** Do one thing: it takes hours of the day, moves needs, skills, and money. */
export function doAction(t: Twins, id: string): Done {
  const c = t.side;
  const a = lifeActions.find((x) => x.id === id);
  if (!a) throw new Error(`No action ${id}`);
  const view = actionsAt(t, a.at).find((v) => v.action.id === id);
  if (t[c].at !== a.at) throw new Error(`Can't ${id}: you're at ${t[c].at}`);
  if (!view?.ok) throw new Error(`Can't ${id} now: ${view?.why ?? 'not here'}`);
  const r0 = apply(t[c], a, c, t[c].turn);
  let l = r0.l;
  let money = r0.money;
  let text = by(a.result, c) ?? '';
  let fact: Fact | undefined = a.fact ? rules.facts[a.fact] : undefined;
  const addSkill = (s?: Partial<Skills>) => {
    l = { ...l, skill: { ...l.skill } };
    for (const x of SKILLS) l.skill[x] = clamp(l.skill[x] + (s?.[x] ?? 0));
  };
  const tired = (e: number) => (l = { ...l, needs: { ...l.needs, energy: clamp(l.needs.energy - e) } });
  if (a.work) {
    const r = rungOf(l, a.work)!;
    const k = perf(t[c].needs);
    const pay = Math.round((by(r.shift, c) ?? 0) * k);
    money += pay;
    l = { ...l, money: l.money + pay };
    tired(r.energy ?? 20);
    addSkill(r.skill);
    if (pay && k < 1) text += ' You were running low, so it went slower.';
  }
  if (a.interview) {
    const r = pathOf(a.interview).rungs[0]!;
    const need = r.need?.code ?? 0;
    const bonus = has(l, 'referral') ? 0.2 : 0;
    const chance = Math.max(0.1, Math.min(0.9, 0.4 + bonus + (l.skill.code - need) / 60 + (Math.min(l.needs.energy, l.needs.hunger) >= 40 ? 0.15 : -0.15)));
    l = { ...l, tried: { ...l.tried, [a.interview]: l.turn } };
    tired(15);
    if (roll(t, 11) < chance) {
      l = { ...l, jobs: [...l.jobs, { path: a.interview, rung: 0 }] };
      text = `They call back the same afternoon: you're the new ${title(c, r).toLowerCase()}.${bonus ? " Jordan's referral got you in the room." : ''}`;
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
    l = { ...l, money: l.money + day };
    tired(15);
    addSkill({ biz: 4 });
    text = `${cups} cups at ${fmt(c, l.shop!.price)}. After the day's rent and cups: ${day >= 0 ? '+' : ''}${fmt(c, day)}.`;
  }
  if (a.mock) {
    const score = Math.round(Math.max(0, Math.min(100, l.skill.exam + (roll(t, 17) - 0.5) * 16)));
    text = `Mock exam: ${score} out of 100. The line to pass is about 50 in this game. ${score >= 50 ? 'You would pass today.' : 'Not yet.'}`;
  }
  // Time passes: you get hungrier, more tired, a little lonelier.
  l = pass(l, hoursOf(t[c], a));
  return { t: { ...t, [c]: l }, text, money, fact };
}

// ---------- People ----------

/** The person waiting at this place right now, if any: follow-ups first, one person per place per day. */
export function personAt(t: Twins, p: PlaceId): Person | null {
  const l = t[t.side];
  if (l.metToday.includes(p)) return null;
  const ok = people.filter((x) => x.country === l.country && x.at === p && !l.met.includes(x.id) && matches(l, x.when));
  return ok.find((x) => x.because) ?? ok[0] ?? null;
}

/** The choices this person offers you now (some need an earlier choice). */
export const choicesOf = (t: Twins, x: Person) => x.choices.map((ch, i) => ({ ch, i })).filter(({ ch }) => matches(t[t.side], ch.when));

/** Answer someone. Takes the time the conversation takes. */
export function meet(t: Twins, id: string, choice: number): Done {
  const c = t.side;
  const x = people.find((p) => p.id === id);
  if (!x) throw new Error(`No person ${id}`);
  const ch = x.choices[choice]!;
  let { l, money } = apply(t[c], ch, c, t[c].turn);
  l = pass({ ...l, met: [...l.met, id], metToday: [...l.metToday, x.at] }, 0.5 + (ch.hours ?? 0));
  return { t: { ...t, [c]: l }, text: ch.result, money, fact: ch.fact ? rules.facts[ch.fact] : undefined };
}

// ---------- Getting around ----------

export type Mode = 'walk' | 'transit' | 'car';

export interface Trip {
  mode: Mode;
  label: string;
  cost: number;
  /** How long it takes, in hours (rounded to 5 minutes), and how long the animation runs. */
  hours: number;
  seconds: number;
  ok: boolean;
  why?: string;
}

/** Straight-line km between two places, times 1.3 for the streets. */
export function km(l: Life, a: PlaceId, b: PlaceId): number {
  const [la, lo] = placeGeo(l, a), [lb, lob] = placeGeo(l, b);
  const dx = (lob - lo) * Math.cos((la * Math.PI) / 180) * 111.32, dz = (lb - la) * 110.54;
  return Math.hypot(dx, dz) * 1.3;
}

const SPEED: Record<Mode, { kmh: number; wait: number }> = { walk: { kmh: 5, wait: 0 }, transit: { kmh: 25, wait: 0.2 }, car: { kmh: 30, wait: 0.1 } };
const r5 = (h: number) => Math.max(5, Math.round((h * 60) / 5) * 5) / 60;

export function tripsFor(t: Twins, to: PlaceId): Trip[] {
  const c = t.side;
  const l = t[c];
  const cost = rules[c].trips;
  const d = km(l, l.at, to);
  const make = (mode: Mode, label: string, price: number): Trip => {
    const hours = r5(d / SPEED[mode].kmh + SPEED[mode].wait);
    const late = l.hour + hours > rules.dayEnd;
    return { mode, label, cost: price, hours, seconds: Math.min(3, 0.6 + hours * 1.5), ok: l.money >= price && !late, why: late ? 'Too late' : l.money < price ? 'Not enough money' : undefined };
  };
  return [make('walk', '🚶 Walk', 0), make('transit', `🚇 ${cityOf(l).transit}`, cost.transit), make('car', c === 'us' ? '🚗 Rideshare' : '🚕 Didi', cost.car)];
}

/** Go somewhere: it costs the fare and the time. */
export function travel(t: Twins, to: PlaceId, mode: Mode): Twins {
  const c = t.side;
  const trip = tripsFor(t, to).find((x) => x.mode === mode)!;
  if (!trip.ok) throw new Error(`Can't go: ${trip.why}`);
  const l = pass({ ...t[c], money: t[c].money - trip.cost, at: to }, trip.hours);
  return { ...t, [c]: l };
}

/** Go to bed. Tomorrow you wake at 7 with the energy your sleep gave you; after Sunday the season runs on routine. */
export function sleep(t: Twins): Twins {
  const c = t.side;
  const l = t[c];
  if (l.day + 1 >= rules.daysPerWeek) return endDay(t);
  const slept = 24 + rules.dayStart - Math.max(l.hour, 20);
  const w = wake(l);
  const needs = { energy: clamp(Math.min(100, slept * 11)), hunger: clamp(l.needs.hunger - 10), social: clamp(Math.max(l.needs.social - 5, w.social - 20)) };
  return { ...t, [c]: { ...l, needs, day: l.day + 1, hour: rules.dayStart, at: 'home', metToday: [], family: clamp(l.family + rules.family.perNight[c]) } };
}

// ---------- Season goals ----------

export const goalOf = (l: Life): Goal | undefined => goals.find((g) => g.country === l.country && g.season === l.turn % 4);

export function checks(l: Life, k: Check): boolean {
  if (k.anyOf) return k.anyOf.some((x) => checks(l, x));
  if (k.friends !== undefined && l.friends < k.friends) return false;
  if (k.family !== undefined && l.family < k.family) return false;
  if (k.flags?.some((f) => !has(l, f))) return false;
  if (k.notFlags?.some((f) => has(l, f))) return false;
  if (k.job && !hasJob(l, k.job)) return false;
  if (k.shop && !l.shop) return false;
  for (const s of SKILLS) if (k.skill?.[s] !== undefined && l.skill[s] < k.skill[s]!) return false;
  return true;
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
  if (has(l, 'cash_job')) jobs.push({ title: 'Restaurant cash job (not allowed on F-1)', pay: 75 });
  return { allowance, jobs, shop: shopWeek(l), rent, food };
}

export const weekNet = (w: Week) => w.allowance + w.jobs.reduce((n, j) => n + j.pay, 0) + w.shop - w.rent - w.food;

/**
 * The played week is over: the season goal is checked, the other weeks run on your routine, and
 * this life moves to its next season. Allowance and rent count all weeks; pay, shop, and food only
 * the unplayed ones (the played week paid its own). You stay in this life unless it's finished.
 */
export function endDay(t: Twins): Twins {
  const c = t.side;
  let l = t[c];
  const goal = goalOf(l);
  const won = goal ? checks(l, goal.check) : false;
  if (goal) l = apply(l, won ? goal.win : goal.miss, c, l.turn).l;
  const w = week({ ...t, [c]: l }, c);
  const weeks = rules.weeksPerSeason;
  const rest = weeks - 1;
  const income = weeks * w.allowance + rest * (w.jobs.reduce((n, j) => n + j.pay, 0) + Math.max(0, w.shop));
  const costs = weeks * w.rent + rest * (w.food + Math.max(0, -w.shop));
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
  // School keeps teaching you, a little, all season; the room's study schedule keeps you on the exam.
  for (const k of SKILLS) skill[k] = clamp(skill[k] + (k === 'exam' ? (has(l, 'kaoyan') ? 4 : 0) : 2));
  // A week with no one in it: a friend drifts away.
  const friends = l.needs.social < 20 ? Math.max(0, l.friends - 1) : l.friends;
  const flags = { ...l.flags };
  for (const f of rules.seasonFlags) delete flags[f];
  const log: SeasonLog = { turn: l.turn, income, costs, money, owed, perf: perf(l.needs), goal: goal?.text ?? '', won, note: goal ? (won ? goal.win.text : goal.miss.text) : '' };
  const done: Life = {
    ...l, money, owed, skill, friends, flags, turn: l.turn + 1, hour: rules.dayStart, day: 0, at: 'home', metToday: [],
    family: clamp(l.family + rules.family.perSeason[c]), log: [...l.log, log],
  };
  const next: Life = { ...done, needs: wake(done) };
  let out: Twins = { ...t, [c]: next };
  if (lifeDone(next)) out = switchLife(out);
  return { ...out, done: lifeDone(out.us) && lifeDone(out.cn) };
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
    home: c === 'us' ? 'Shared apartment' : 'Dorm, six to a room',
    friends: l.friends,
    calls: l.calls,
    family: l.family,
    visa: c === 'us' ? `🛂 ${l.visa} · ${Math.max(0, meta.schoolSeasons[t.degree] - l.turn) * 3} months of school left${has(l, 'cash_job') || has(l, 'hid_cash') ? ' · ⚠️ unauthorized work' : ''}` : null,
  };
}

// ---------- RPG: levels, the bag, the quest log ----------

/** Skill 0–100 shown as a level and progress to the next: every 10 points is a level. */
export const level = (v: number) => ({ lv: Math.floor(v / 10) + 1, xp: v % 10, next: 10 });

/** Skills that crossed a level between two lives (for the level-up toast). */
export const levelUps = (a: Life, b: Life) => SKILLS.filter((k) => level(b.skill[k]).lv > level(a.skill[k]).lv).map((k) => ({ skill: k, lv: level(b.skill[k]).lv }));

export interface Item {
  id: string;
  country: Country;
  emoji: string;
  name: string;
  text: string;
  /** Shown once this choice has been made. */
  flag?: string;
}
export const items = itemsJson as unknown as Item[];
export const bagOf = (l: Life) => items.filter((i) => i.country === l.country && (!i.flag || has(l, i.flag)));

/** The season goal, line by line, with what's done: "Friends: 1/2". */
export function progress(l: Life, k: Check): { text: string; done: boolean }[] {
  if (k.anyOf) return [{ text: 'Any one of:', done: checks(l, k) }, ...k.anyOf.flatMap((x) => progress(l, x).map((p) => ({ ...p, text: `· ${p.text}` })))];
  const out: { text: string; done: boolean }[] = [];
  if (k.friends !== undefined) out.push({ text: `Friends: ${Math.min(l.friends, k.friends)}/${k.friends}`, done: l.friends >= k.friends });
  if (k.family !== undefined) out.push({ text: `🏮 Family: ${l.family}/${k.family}`, done: l.family >= k.family });
  for (const f of k.flags ?? []) out.push({ text: FLAG_TEXT[f] ?? f, done: has(l, f) });
  for (const f of k.notFlags ?? []) out.push({ text: NOT_FLAG_TEXT[f] ?? `No ${f}`, done: !has(l, f) });
  if (k.job) out.push({ text: `Job: ${pathOf(k.job).name}`, done: hasJob(l, k.job) });
  if (k.shop) out.push({ text: 'Open your bubble tea stall', done: !!l.shop });
  for (const sk of SKILLS) if (k.skill?.[sk] !== undefined) out.push({ text: `${SKILL_NAME[sk]}: ${Math.min(l.skill[sk], k.skill[sk]!)}/${k.skill[sk]}`, done: l.skill[sk] >= k.skill[sk]! });
  return out;
}
export const SKILL_NAME: Record<Skill, string> = { code: 'Coding', med: 'Medicine', biz: 'Business', exam: '考研 prep' };
const FLAG_TEXT: Record<string, string> = { went_home: 'Take the train home on a weekend', lab: 'Join a lab on campus' };
const NOT_FLAG_TEXT: Record<string, string> = { cash_job: 'No unauthorized work' };

/** Side quests: people waiting for you somewhere, follow-ups first. */
export function sideQuests(l: Life): { who: string; at: PlaceId; followUp: boolean }[] {
  return people
    .filter((x) => x.country === l.country && !l.met.includes(x.id) && matches(l, x.when))
    .sort((a, b) => Number(!!b.because) - Number(!!a.because))
    .map((x) => ({ who: x.who.name, at: x.at, followUp: !!x.because }));
}
