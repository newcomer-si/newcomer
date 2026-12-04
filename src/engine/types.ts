export const STATS = ['money', 'career', 'belonging', 'family'] as const;
export type Stat = (typeof STATS)[number];
export type Stats = Record<Stat, number>;

export interface Status {
  type: string;
  /** Turn at which this status runs out. null = no deadline. */
  deadlineTurn: number | null;
}

export interface Conditions {
  minTurn?: number;
  maxTurn?: number;
  flags?: string[];
  notFlags?: string[];
  status?: string[];
}

export interface Effects extends Partial<Stats> {
  setFlags?: string[];
  clearFlags?: string[];
  status?: Status;
}

export interface Choice {
  label: string;
  effects: Effects;
  /** Ids into content/sources.json for any real-world rule this choice models. */
  sources?: string[];
}

export interface Card {
  id: string;
  title: string;
  text: string;
  when: Conditions;
  choices: Choice[];
}

export interface Ending {
  id: string;
  title: string;
  text: string;
  when: Conditions & { statusExpired?: boolean };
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
  start: { stats: Stats; status: Status };
}

export interface Content {
  meta: Meta;
  cards: Card[];
  endings: Ending[];
  sources: Source[];
}

export interface HistoryEntry {
  turn: number;
  cardId: string;
  choice: number;
}

export interface GameState {
  turn: number;
  seed: number;
  stats: Stats;
  status: Status;
  flags: string[];
  history: HistoryEntry[];
}
