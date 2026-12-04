export const BARS = ['career', 'belonging', 'family'] as const;
export type Bar = (typeof BARS)[number];
export type Bars = Record<Bar, number>;

export const PLACES = ['campus', 'home', 'work', 'market', 'airport', 'downtown'] as const;
export type Place = (typeof PLACES)[number];

export type Background = 'rich' | 'middle' | 'poor';
export type Degree = 'ba' | 'ms' | 'phd';
export const SEASONS = ['Fall', 'Winter', 'Spring', 'Summer'] as const;

export interface Visa {
  type: string;
  /** Turn at which this status runs out. null = no deadline. */
  deadline: number | null;
}

export interface Conditions {
  degree?: Degree[];
  background?: Background[];
  city?: string[];
  visa?: string[];
  minTurn?: number;
  maxTurn?: number;
  /** 0 Fall, 1 Winter, 2 Spring, 3 Summer. */
  season?: number[];
  /** Seasons left until the end of school (0 = school is over). */
  maxSchoolLeft?: number;
  minSchoolLeft?: number;
  minOnVisa?: number;
  minVisaLeft?: number;
  maxVisaLeft?: number;
  flags?: string[];
  notFlags?: string[];
  /** At least `min` seasons since `flag` was set. */
  since?: { flag: string; min: number };
  minMoney?: number;
  /** true = has a green-card priority date; false = doesn't. */
  pd?: boolean;
  pdCat?: string[];
  /** The priority date is current (the wait is over). */
  gcReady?: boolean;
  minBar?: Partial<Bars>;
}

export interface Effects extends Partial<Bars> {
  money?: number;
  setFlags?: string[];
  clearFlags?: string[];
  /** New status; `seasons` counts from next season. null = no deadline. */
  visa?: { type: string; seasons: number | null };
  /** Push the current status deadline back by this many seasons. */
  extendVisa?: number;
  /** Start a green-card priority date now in this category ('auto' = EB-2 with an advanced degree, else EB-3). */
  pd?: string;
  /** Move an existing priority date to another category, keeping the date. */
  pdCat?: string;
  /** Add (or remove) seasons to the green-card wait. */
  pdShift?: number;
  gc?: boolean;
}

export interface Fact {
  text: string;
  source: string;
  /** real = the rule as written; simplified = the game's version of it. */
  kind: 'real' | 'simplified';
}

export interface Outcome {
  effects?: Effects;
  result: string;
}

export interface Roll {
  chance: number;
  bonus?: { when: Conditions; add: number; reveal?: { flag: string; text: string } }[];
  win: Outcome;
  lose: Outcome;
}

export interface Choice {
  label: string;
  /** Only offered when this matches. */
  when?: Conditions;
  effects?: Effects;
  result?: string;
  roll?: Roll;
  fact?: Fact;
}

export interface Card {
  id: string;
  place: Place;
  title: string;
  text: string;
  when: Conditions;
  /** Milestones: fire before any random card. Higher priority wins. */
  forced?: boolean;
  priority?: number;
  repeatable?: boolean;
  weight?: number;
  /** The hidden consequence this card pays off. */
  reveal?: { flag: string; text: string };
  choices: Choice[];
}

/** Something to do with one part of the day (morning, afternoon, or evening). */
export interface Activity {
  id: string;
  place: Place;
  label: string;
  /** What happened, shown after you do it. */
  text: string;
  when?: Conditions;
  effects?: { money?: number } & Partial<Bars>;
  /** Shown but can't be picked: why your status doesn't allow it. */
  locked?: string;
  /** At most this many times a day (one 4-hour campus shift ≈ 20 hours a week). */
  perDay?: number;
  fact?: Fact;
}

export const DAY_PARTS = ['Morning', 'Afternoon', 'Evening'] as const;

/** The day lived before this season's card: activity ids done so far. */
export interface Day {
  turn: number;
  done: string[];
}

export interface BackgroundDef {
  id: Background;
  label: string;
  weight: number;
  text: string;
  /** What the family can show on the I-20 for year 1 (dollars). */
  canShow: number;
  startMoney: number;
  /** Per year while you're a student (they help) and once you work (+ helps you, - you help them). */
  studentFlow: number;
  workingFlow: number;
}

export interface Offer {
  id: string;
  degree: Degree;
  city: string;
  school: string;
  program: string;
  tuition: number;
  funding: number;
  stem: boolean;
  /** PhD funding source. */
  fundedBy?: 'ra' | 'ta';
  vibe: string;
}

export interface City {
  id: string;
  name: string;
  state: string;
  lon: number;
  lat: number;
  /** Simplified annual numbers. */
  living: number;
  savings: number;
  /** City-map water shape, 0..100 grid (SVG path). */
  water: string;
  places: Record<Place, { name: string; x: number; y: number }>;
  /** Map art only: the city's pin emoji and decorative real landmarks (0..100 grid). */
  emoji: string;
  landmarks: { emoji: string; name: string; x: number; y: number }[];
}

export interface Ending {
  id: string;
  title: string;
  text: string;
  fact?: Fact;
}

export interface Source {
  id: string;
  title: string;
  url: string;
  accessed: string;
}

export interface Meta {
  rulesAsOf: string;
  maxTurns: number;
  schoolSeasons: Record<Degree, number>;
  /** Seasons from priority date to green card, China chargeability (simplified). */
  gcWait: Record<string, number>;
  loanCap: number;
  startBars: Bars;
}

export interface Content {
  meta: Meta;
  backgrounds: BackgroundDef[];
  offers: Offer[];
  cities: City[];
  cards: Card[];
  activities: Activity[];
  endings: Ending[];
  sources: Source[];
}

export interface FlagOrigin {
  turn: number;
  label: string;
  /** Where on the city map the choice was made (null = before you arrived). */
  place: Place | null;
}

export interface Reveal {
  flag: string;
  fromTurn: number;
  fromPlace: Place | null;
  label: string;
  atTurn: number;
  atPlace: Place;
  text: string;
}

export interface LastResult {
  cardId: string;
  choice: string;
  text: string;
  fact?: Fact;
  reveals: Reveal[];
  /** Money from the choice itself, and the season's regular income minus costs. */
  money: number;
  income: number;
}

export interface GameState {
  phase: 'offer' | 'life' | 'ended';
  seed: number;
  turn: number;
  background: Background;
  degree: Degree | null;
  offerId: string | null;
  city: string | null;
  money: number;
  bars: Bars;
  visa: Visa;
  visaSince: number;
  flags: Record<string, FlagOrigin>;
  seen: string[];
  /** Last 12 cards drawn, so a repeatable card isn't shown again too soon. Optional for older saves. */
  recent?: string[];
  pd: { turn: number; cat: string; shift: number } | null;
  gc: boolean;
  reveals: Reveal[];
  facts: Fact[];
  last: LastResult | null;
  /** Optional for older saves. */
  day?: Day;
  endingId: string | null;
}
