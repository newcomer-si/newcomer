import { PLACES, type BackgroundDef, type Card, type City, type Conditions, type Content, type Ending, type Meta, type Offer, type Source } from './types';
import meta from '../../content/meta.json';
import backgrounds from '../../content/backgrounds.json';
import offers from '../../content/offers.json';
import endings from '../../content/endings.json';
import sources from '../../content/sources.json';
import day from '../../content/activities.json';
import moments from '../../content/moments.json';
import type { Activity, Lock, Moment } from './day';

const cardModules = import.meta.glob<Card[]>('../../content/cards/*.json', { eager: true, import: 'default' });
const cityModules = import.meta.glob<City>('../../content/cities/*.json', { eager: true, import: 'default' });

export const content: Content = {
  meta: meta as Meta,
  backgrounds: backgrounds as BackgroundDef[],
  offers: offers as Offer[],
  cities: Object.values(cityModules),
  cards: Object.values(cardModules).flat(),
  endings: endings as Ending[],
  sources: sources as Source[],
  activities: day.activities as Activity[],
  locks: day.locks as Lock[],
  moments: moments as Moment[],
};

/** Flags set by the offer phase rather than by a card. */
export const OFFER_FLAGS = ['stem', 'non_stem', 'degree_adv', 'ra', 'ta', 'loan'];
/** Flags the engine reads directly (money, endings). */
export const ENGINE_FLAGS = ['campus_job', 'job', 'uni_job', 'weak_job', 'high_wage', 'loan', 'h4_partner', 'i140', 'going_home'];

/** Returns a list of problems; empty means the content is valid. */
export function validate(c: Content): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const sourceIds = new Set(c.sources.map((s) => s.id));
  const cityIds = new Set(c.cities.map((x) => x.id));
  const conds: Conditions[] = [];
  const set = new Set(OFFER_FLAGS);
  const read = new Set<string>(ENGINE_FLAGS);
  const checkFact = (where: string, f?: { source: string }) => {
    if (f && !sourceIds.has(f.source)) errors.push(`${where}: unknown source ${f.source}`);
  };

  for (const card of c.cards) {
    if (ids.has(card.id)) errors.push(`duplicate card id: ${card.id}`);
    ids.add(card.id);
    if (!card.title || !card.text) errors.push(`${card.id}: missing title or text`);
    if (!PLACES.includes(card.place)) errors.push(`${card.id}: unknown place ${card.place}`);
    if (card.choices.length < 2 || card.choices.length > 4) errors.push(`${card.id}: needs 2–4 choices`);
    if (card.choices.filter((ch) => !ch.when).length > 3) errors.push(`${card.id}: more than 3 unconditional choices`);
    if (card.reveal) read.add(card.reveal.flag);
    conds.push(card.when);
    for (const ch of card.choices) {
      if (!ch.result && !ch.roll) errors.push(`${card.id}: choice "${ch.label}" has no result`);
      checkFact(card.id, ch.fact);
      if (ch.when) conds.push(ch.when);
      const outs = [ch.effects, ch.roll?.win.effects, ch.roll?.lose.effects];
      for (const fx of outs) for (const f of fx?.setFlags ?? []) set.add(f);
      for (const b of ch.roll?.bonus ?? []) {
        conds.push(b.when);
        if (b.reveal) read.add(b.reveal.flag);
      }
    }
  }
  for (const a of c.activities) {
    if (!PLACES.includes(a.place)) errors.push(`activity ${a.id}: unknown place ${a.place}`);
    if (a.when) conds.push(a.when);
  }
  for (const m of c.moments ?? []) {
    if (ids.has(m.id)) errors.push(`duplicate id: ${m.id}`);
    ids.add(m.id);
    if (!PLACES.includes(m.place)) errors.push(`moment ${m.id}: unknown place ${m.place}`);
    if (m.choices.length < 2 || m.choices.length > 3) errors.push(`moment ${m.id}: needs 2–3 choices`);
    if (m.when) conds.push(m.when);
    if (m.because && !m.when?.flags?.includes(m.because)) errors.push(`moment ${m.id}: because ${m.because} must also be in when.flags`);
    for (const ch of m.choices) for (const f of ch.setFlags ?? []) set.add(f);
  }
  for (const l of c.locks) {
    conds.push(l.when);
    checkFact(`lock at ${l.place}`, l.fact);
  }
  for (const p of PLACES) if (!c.activities.some((a) => a.place === p)) errors.push(`no activity at ${p}`);
  for (const w of conds) {
    for (const f of [...(w.flags ?? []), ...(w.notFlags ?? []), ...(w.since ? [w.since.flag] : [])]) read.add(f);
    for (const x of w.city ?? []) if (!cityIds.has(x)) errors.push(`unknown city in condition: ${x}`);
  }
  for (const f of read) if (!set.has(f)) errors.push(`flag read but never set: ${f}`);
  for (const f of set) if (!read.has(f)) errors.push(`flag set but never read: ${f}`);

  for (const o of c.offers) if (!cityIds.has(o.city)) errors.push(`${o.id}: unknown city ${o.city}`);
  for (const city of c.cities) for (const p of PLACES) if (!city.places[p]) errors.push(`${city.id}: missing place ${p}`);
  for (const e of c.endings) checkFact(e.id, e.fact);
  for (const id of ['green-card', 'at-a-cost', 'still-waiting', 'going-home', 'out-of-status'])
    if (!c.endings.some((e) => e.id === id)) errors.push(`missing ending ${id}`);
  return errors;
}
