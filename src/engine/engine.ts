import { rand } from './rng';
import {
  BARS,
  DAY_PARTS,
  type Activity,
  type Card,
  type Day,
  type Choice,
  type Conditions,
  type Content,
  type Degree,
  type Effects,
  type Fact,
  type GameState,
  type Offer,
  type Place,
  type Reveal,
} from './types';

/** Deterministic random number for this run + turn + purpose, so a resumed game draws the same. */
const roll = (s: GameState, salt: number) => rand((s.seed ^ Math.imul(s.turn + 1, 0x9e3779b1) ^ salt) | 0)[0];

export function newGame(content: Content, seed: number): GameState {
  const bgs = content.backgrounds;
  let r = rand(seed)[0] * bgs.reduce((n, b) => n + b.weight, 0);
  const bg = bgs.find((b) => (r -= b.weight) < 0) ?? bgs[0]!;
  return {
    phase: 'offer',
    seed,
    turn: 0,
    background: bg.id,
    degree: null,
    offerId: null,
    city: null,
    money: bg.startMoney,
    bars: { ...content.meta.startBars },
    visa: { type: 'F-1', deadline: null },
    visaSince: 0,
    flags: {},
    seen: [],
    recent: [],
    pd: null,
    gc: false,
    reveals: [],
    facts: [],
    last: null,
    endingId: null,
  };
}

export const chooseDegree = (s: GameState, degree: Degree): GameState => ({ ...s, degree });

/** Year-1 cost the I-20 must show, and whether this family can show it (or with a loan). */
export function offerCheck(content: Content, s: GameState, offer: Offer) {
  const city = content.cities.find((c) => c.id === offer.city)!;
  const bg = content.backgrounds.find((b) => b.id === s.background)!;
  const need = Math.max(0, offer.tuition + city.living - offer.funding);
  const ok = need <= bg.canShow;
  const loan = !ok && need <= bg.canShow + content.meta.loanCap;
  return { need, canShow: bg.canShow, ok, loan };
}

export function acceptOffer(content: Content, s: GameState, offerId: string): GameState {
  const offer = content.offers.find((o) => o.id === offerId);
  if (!offer || offer.degree !== s.degree) throw new Error(`Bad offer ${offerId}`);
  const check = offerCheck(content, s, offer);
  if (!check.ok && !check.loan) throw new Error(`Can't afford ${offerId}`);
  const flags: GameState['flags'] = {};
  const set = (f: string, label: string) => (flags[f] = { turn: 0, label, place: null });
  set(offer.stem ? 'stem' : 'non_stem', `${offer.program}${offer.stem ? ' (STEM)' : ' (not STEM)'}`);
  if (s.degree !== 'ba') set('degree_adv', s.degree === 'phd' ? 'A PhD' : "A master's");
  if (offer.fundedBy) set(offer.fundedBy, offer.fundedBy === 'ra' ? "RA funding from your advisor's grant" : 'TA funding from teaching');
  if (check.loan) set('loan', `A $${(check.need - check.canShow).toLocaleString('en-US')} loan for proof of funds`);
  const school = content.meta.schoolSeasons[s.degree!];
  return {
    ...s,
    phase: 'life',
    offerId,
    city: offer.city,
    flags,
    visa: { type: 'F-1', deadline: school + 1 },
    bars: { ...s.bars, career: s.bars.career + (s.degree === 'phd' ? 10 : s.degree === 'ms' ? 5 : 0) },
  };
}

export const schoolLeft = (content: Content, s: GameState) =>
  Math.max(0, content.meta.schoolSeasons[s.degree ?? 'ba'] - s.turn);
export const visaLeft = (s: GameState) => (s.visa.deadline === null ? Infinity : s.visa.deadline - s.turn);
export const gcReady = (content: Content, s: GameState) =>
  s.pd !== null && s.turn - s.pd.turn >= (content.meta.gcWait[s.pd.cat] ?? 99) + s.pd.shift;

export function matches(content: Content, w: Conditions, s: GameState): boolean {
  const has = (f: string) => f in s.flags;
  if (w.degree && !w.degree.includes(s.degree!)) return false;
  if (w.background && !w.background.includes(s.background)) return false;
  if (w.city && !w.city.includes(s.city!)) return false;
  if (w.visa && !w.visa.includes(s.visa.type)) return false;
  if (w.minTurn !== undefined && s.turn < w.minTurn) return false;
  if (w.maxTurn !== undefined && s.turn > w.maxTurn) return false;
  if (w.season && !w.season.includes(s.turn % 4)) return false;
  if (w.maxSchoolLeft !== undefined && schoolLeft(content, s) > w.maxSchoolLeft) return false;
  if (w.minSchoolLeft !== undefined && schoolLeft(content, s) < w.minSchoolLeft) return false;
  if (w.minOnVisa !== undefined && s.turn - s.visaSince < w.minOnVisa) return false;
  if (w.minVisaLeft !== undefined && visaLeft(s) < w.minVisaLeft) return false;
  if (w.maxVisaLeft !== undefined && visaLeft(s) > w.maxVisaLeft) return false;
  if (w.flags?.some((f) => !has(f))) return false;
  if (w.notFlags?.some(has)) return false;
  if (w.since && (!has(w.since.flag) || s.turn - s.flags[w.since.flag]!.turn < w.since.min)) return false;
  if (w.minMoney !== undefined && s.money < w.minMoney) return false;
  if (w.pd !== undefined && (s.pd !== null) !== w.pd) return false;
  if (w.pdCat && (!s.pd || !w.pdCat.includes(s.pd.cat))) return false;
  if (w.gcReady !== undefined && gcReady(content, s) !== w.gcReady) return false;
  if (w.minBar && BARS.some((b) => (w.minBar![b] ?? 0) > s.bars[b])) return false;
  return true;
}

export function choicesFor(content: Content, s: GameState, card: Card): { choice: Choice; index: number }[] {
  return card.choices.map((choice, index) => ({ choice, index })).filter(({ choice }) => !choice.when || matches(content, choice.when, s));
}

const eligible = (content: Content, s: GameState, c: Card) =>
  (c.repeatable || !s.seen.includes(c.id)) && matches(content, c.when, s) && choicesFor(content, s, c).length >= 2;

/** This season's card. Pure: the same state always gets the same card, so resuming is safe. */
export function currentCard(content: Content, s: GameState): Card {
  const pool = content.cards.filter((c) => eligible(content, s, c));
  const forced = pool.filter((c) => c.forced).sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  if (forced[0]) return forced[0];
  if (pool.length === 0) throw new Error(`No eligible card at turn ${s.turn}`);
  // Repeatable cards cool down for 12 seasons (3 years). If nothing else is left, the one seen longest ago.
  const recent = s.recent ?? [];
  const fresh = pool.filter((c) => !c.repeatable || !recent.includes(c.id));
  const oldest = [...pool].sort((a, b) => recent.lastIndexOf(a.id) - recent.lastIndexOf(b.id))[0]!;
  const draw = fresh.length > 0 ? fresh : [oldest];
  let r = roll(s, 1) * draw.reduce((n, c) => n + (c.weight ?? 1), 0);
  return draw.find((c) => (r -= c.weight ?? 1) < 0) ?? draw[draw.length - 1]!;
}

export function revealFor(s: GameState, card: Card): Reveal | null {
  const origin = card.reveal && s.flags[card.reveal.flag];
  if (!card.reveal || !origin) return null;
  return { flag: card.reveal.flag, fromTurn: origin.turn, fromPlace: origin.place ?? null, label: origin.label, atTurn: s.turn, atPlace: card.place, text: card.reveal.text };
}

function apply(content: Content, s: GameState, fx: Effects, label: string, place: Place | null): GameState {
  const bars = { ...s.bars };
  for (const b of BARS) bars[b] = clamp(bars[b] + (fx[b] ?? 0));
  const flags = { ...s.flags };
  for (const f of fx.clearFlags ?? []) delete flags[f];
  for (const f of fx.setFlags ?? []) flags[f] = { turn: s.turn, label, place };
  let { visa, visaSince, pd } = s;
  if (fx.visa) {
    visa = { type: fx.visa.type, deadline: fx.visa.seasons === null ? null : s.turn + 1 + fx.visa.seasons };
    visaSince = s.turn + 1;
  }
  if (fx.extendVisa && visa.deadline !== null) visa = { ...visa, deadline: visa.deadline + fx.extendVisa };
  if (fx.pd) {
    const cat = fx.pd === 'auto' ? (s.degree === 'ba' ? 'EB-3' : 'EB-2') : fx.pd;
    // Keep an earlier priority date: a new petition can reuse it.
    pd = pd ? { ...pd, cat } : { turn: s.turn, cat, shift: 0 };
  }
  if (fx.pdCat && pd) pd = { ...pd, cat: fx.pdCat };
  if (fx.pdShift && pd) pd = { ...pd, shift: pd.shift + fx.pdShift };
  return { ...s, bars, flags, visa, visaSince, pd, money: s.money + (fx.money ?? 0), gc: s.gc || !!fx.gc };
}

/** Money for one season (simplified): stipend or salary, living costs, family flows, loans. */
function seasonMoney(content: Content, s: GameState): number {
  const offer = content.offers.find((o) => o.id === s.offerId)!;
  const city = content.cities.find((c) => c.id === s.city)!;
  const bg = content.backgrounds.find((b) => b.id === s.background)!;
  const has = (f: string) => f in s.flags;
  let year = 0;
  if (s.visa.type === 'F-1' && schoolLeft(content, s) > 0) {
    // Family or loan covers tuition and rent; a stipend bigger than both is yours to keep.
    year += Math.max(0, offer.funding - offer.tuition - city.living) + bg.studentFlow;
    if (has('campus_job')) year += 8000;
  } else if (has('job')) {
    year += has('uni_job') ? 12000 : has('weak_job') ? 8000 : city.savings;
    if (has('high_wage')) year += 8000;
    year += bg.workingFlow;
    if (has('loan')) year -= 9000;
    if (has('h4_partner') && !has('i140')) year -= 6000;
  } else {
    year -= city.living;
  }
  return Math.round(year / 4);
}

export function step(content: Content, s: GameState, card: Card, choiceIndex: number): GameState {
  const choice = card.choices[choiceIndex];
  if (!choice) throw new Error(`Card ${card.id} has no choice ${choiceIndex}`);
  const reveals: Reveal[] = [];
  const cardReveal = revealFor(s, card);
  if (cardReveal) reveals.push(cardReveal);

  let fx: Effects = choice.effects ?? {};
  let text = choice.result ?? '';
  if (choice.roll) {
    let chance = choice.roll.chance;
    for (const b of choice.roll.bonus ?? []) {
      if (!matches(content, b.when, s)) continue;
      chance += b.add;
      const origin = b.reveal && s.flags[b.reveal.flag];
      if (b.reveal && origin) reveals.push({ flag: b.reveal.flag, fromTurn: origin.turn, fromPlace: origin.place ?? null, label: origin.label, atTurn: s.turn, atPlace: card.place, text: b.reveal.text });
    }
    const out = roll(s, 2) < chance ? choice.roll.win : choice.roll.lose;
    fx = { ...fx, ...out.effects, setFlags: [...(fx.setFlags ?? []), ...(out.effects?.setFlags ?? [])] };
    text = out.result;
  }

  let next = apply(content, s, fx, choice.label, card.place);
  const income = seasonMoney(content, next);
  next = {
    ...next,
    turn: s.turn + 1,
    money: next.money + income,
    // Ties on both sides fade every season unless you spend days tending them.
    bars: { ...next.bars, family: clamp(next.bars.family - 2), belonging: clamp(next.bars.belonging - 1) },
    seen: card.repeatable || s.seen.includes(card.id) ? s.seen : [...s.seen, card.id],
    recent: [...(s.recent ?? []), card.id].slice(-12),
    reveals: [...s.reveals, ...reveals],
    facts: choice.fact ? [...s.facts, choice.fact] : s.facts,
    last: { cardId: card.id, choice: choice.label, text, fact: choice.fact, reveals, money: fx.money ?? 0, income },
  };
  const ending = findEnding(content, next);
  return ending ? { ...next, phase: 'ended', endingId: ending } : next;
}

// ---------- The day: morning, afternoon, evening before each season's card ----------

/** Today's progress. A new season starts a fresh day; the landing season (turn 0) has no day. */
export const today = (s: GameState): Day => (s.day?.turn === s.turn ? s.day : { turn: s.turn, done: [] });
export const dayLeft = (s: GameState): boolean => s.phase === 'life' && s.turn > 0 && today(s).done.length < DAY_PARTS.length;
/** Where you are now: the last place you went today, or home. */
export const herePlace = (content: Content, s: GameState): Place => {
  const done = today(s).done;
  const id = done[done.length - 1];
  return content.activities.find((a) => a.id === id)?.place ?? 'home';
};

/** What your status lets you do today. Locked ones explain why; used-up ones (perDay) aren't open. */
export function dayActivities(content: Content, s: GameState): { activity: Activity; open: boolean }[] {
  const done = today(s).done;
  return content.activities
    .filter((a) => !a.when || matches(content, a.when, s))
    .map((activity) => ({ activity, open: !activity.locked && (activity.perDay === undefined || done.filter((d) => d === activity.id).length < activity.perDay) }));
}

/** Spend the next part of today on this activity. */
export function live(content: Content, s: GameState, id: string): GameState {
  const a = dayActivities(content, s).find((x) => x.activity.id === id);
  if (!dayLeft(s) || !a?.open) throw new Error(`Can't do ${id} now`);
  const fx = a.activity.effects ?? {};
  const bars = { ...s.bars };
  for (const b of BARS) bars[b] = clamp(bars[b] + (fx[b] ?? 0));
  // A rule you run into is learned once: it joins the run's facts (and the recap) the first time.
  const f = a.activity.fact;
  const facts = f && !s.facts.some((x) => x.text === f.text) ? [...s.facts, f] : s.facts;
  return { ...s, bars, facts, money: s.money + (fx.money ?? 0), day: { turn: s.turn, done: [...today(s).done, id] } };
}

const MONTHS = ['October', 'January', 'April', 'July'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
/** "A Tuesday in October": the same for the same run and season. */
export const dayName = (s: GameState) => `A ${WEEKDAYS[Math.floor(roll(s, 3) * 5)]} in ${MONTHS[s.turn % 4]}`;

export function findEnding(content: Content, s: GameState): string | null {
  if (s.gc) return s.bars.belonging < 25 || s.bars.family < 25 ? 'at-a-cost' : 'green-card';
  if ('going_home' in s.flags) return 'going-home';
  if (s.visa.deadline !== null && s.turn >= s.visa.deadline) return 'out-of-status';
  if (s.turn >= content.meta.maxTurns) return 'still-waiting';
  return null;
}

/** Flags some card or roll pays off later: the "choices you didn't know mattered". */
export function hiddenFlags(content: Content): Set<string> {
  const out = new Set<string>();
  for (const c of content.cards) {
    if (c.reveal) out.add(c.reveal.flag);
    for (const ch of c.choices) for (const b of ch.roll?.bonus ?? []) if (b.reveal) out.add(b.reveal.flag);
  }
  return out;
}

export interface RecapItem {
  label: string;
  fromTurn: number;
  atTurn: number | null;
  text: string;
}

/** Up to 3 hidden consequences (longest reach first), padded with ones that never came up, plus 2 facts. */
export function recap(content: Content, s: GameState): { items: RecapItem[]; facts: Fact[] } {
  const items: RecapItem[] = [];
  const done = new Set<string>();
  // One entry per original choice: a single choice can set several flags.
  const same = (turn: number, label: string) => items.some((x) => x.fromTurn === turn && x.label === label);
  for (const r of [...s.reveals].sort((a, b) => b.atTurn - b.fromTurn - (a.atTurn - a.fromTurn))) {
    if (done.has(r.flag) || same(r.fromTurn, r.label)) continue;
    done.add(r.flag);
    items.push({ label: r.label, fromTurn: r.fromTurn, atTurn: r.atTurn, text: r.text });
  }
  const hidden = hiddenFlags(content);
  for (const [flag, o] of Object.entries(s.flags)) {
    if (items.length >= 3) break;
    if (!hidden.has(flag) || done.has(flag) || same(o.turn, o.label)) continue;
    items.push({ label: o.label, fromTurn: o.turn, atTurn: null, text: 'It never came up this time. In another run, it would have.' });
  }
  const ending = content.endings.find((e) => e.id === s.endingId);
  const facts: Fact[] = [];
  for (const f of [...(ending?.fact ? [ending.fact] : []), ...[...s.facts].reverse()]) {
    if (f.kind === 'real' && !facts.some((x) => x.text === f.text)) facts.push(f);
    if (facts.length === 2) break;
  }
  return { items: items.slice(0, 3), facts };
}

export const when = (turn: number) => `Year ${Math.floor(turn / 4) + 1}, ${['Fall', 'Winter', 'Spring', 'Summer'][turn % 4]}`;

const clamp = (n: number) => Math.max(0, Math.min(100, n));
