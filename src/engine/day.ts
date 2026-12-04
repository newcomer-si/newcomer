import { matches } from './engine';
import { BARS, type Conditions, type Content, type Fact, type GameState, type Place } from './types';

/** Something you can do at a place during a season's day. Text and numbers live in content/activities.json. */
export interface Activity {
  id: string;
  place: Place;
  emoji: string;
  label: string;
  when?: Conditions;
  effects: { money?: number; career?: number; belonging?: number; family?: number };
  result: string;
}

/** A visa rule shown on the map, e.g. F-1 can't work off campus. */
export interface Lock {
  place: Place;
  when: Conditions;
  text: string;
  fact?: Fact;
}

export type Mode = 'walk' | 'transit' | 'car';

export interface Trip {
  mode: Mode;
  label: string;
  cost: number;
  /** Animation length; walking is slow, driving fast. */
  seconds: number;
  ok: boolean;
  why?: string;
}

export const TRIPS_PER_DAY = 3;

export const activitiesAt = (content: Content, s: GameState, place: Place) =>
  content.activities.filter((a) => a.place === place && (!a.when || matches(content, a.when, s)));

export const lockAt = (content: Content, s: GameState, place: Place) =>
  content.locks.find((l) => l.place === place && matches(content, l.when, s)) ?? null;

/** How you can get somewhere. A car needs a license: refusing the road test in year 1 shows up here. */
export function tripsTo(content: Content, s: GameState): Trip[] {
  const city = content.cities.find((c) => c.id === s.city)!;
  const licensed = !('no_license' in s.flags);
  return [
    { mode: 'walk', label: '🚶 Walk', cost: 0, seconds: 2.2, ok: true },
    { mode: 'transit', label: `🚇 ${city.transit[0]!.toUpperCase()}${city.transit.slice(1)}`, cost: 3, seconds: 1.3, ok: true },
    { mode: 'car', label: '🚗 Drive', cost: 8, seconds: 0.7, ok: licensed, why: licensed ? undefined : 'No driver’s license' },
  ];
}

/** Do one thing at a place. Pure: no turn passes; the season's event ends the day. */
export function doActivity(s: GameState, a: Activity, tripCost: number): GameState {
  const bars = { ...s.bars };
  for (const b of BARS) bars[b] = Math.max(0, Math.min(100, bars[b] + (a.effects[b] ?? 0)));
  return { ...s, bars, money: s.money + (a.effects.money ?? 0) - tripCost };
}
