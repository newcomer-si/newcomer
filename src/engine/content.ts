import type { Card, Content, Ending, Meta, Source } from './types';
import meta from '../../content/meta.json';
import endings from '../../content/endings.json';
import sources from '../../content/sources.json';

const cardModules = import.meta.glob<Card>('../../content/cards/*.json', { eager: true, import: 'default' });

export const content: Content = {
  meta: meta as Meta,
  cards: Object.values(cardModules),
  endings: endings as Ending[],
  sources: sources as Source[],
};

/** Returns a list of problems; empty means the content is valid. */
export function validate(c: Content): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const sourceIds = new Set(c.sources.map((s) => s.id));
  for (const card of c.cards) {
    if (ids.has(card.id)) errors.push(`duplicate card id: ${card.id}`);
    ids.add(card.id);
    if (!card.title || !card.text) errors.push(`${card.id}: missing title or text`);
    if (card.choices.length < 2 || card.choices.length > 3) errors.push(`${card.id}: needs 2–3 choices`);
    for (const ch of card.choices) {
      for (const s of ch.sources ?? []) if (!sourceIds.has(s)) errors.push(`${card.id}: unknown source ${s}`);
    }
  }
  const setFlags = new Set(c.cards.flatMap((k) => k.choices.flatMap((ch) => ch.effects.setFlags ?? [])));
  const usedFlags = [...c.cards.map((k) => k.when), ...c.endings.map((e) => e.when)].flatMap((w) => [
    ...(w.flags ?? []),
    ...(w.notFlags ?? []),
  ]);
  for (const f of usedFlags) if (!setFlags.has(f)) errors.push(`flag never set: ${f}`);
  if (c.endings.length === 0) errors.push('no endings');
  return errors;
}
