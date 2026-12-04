import { acceptOffer, chooseDegree, choicesFor, currentCard, dayActivities, dayLeft, live, newGame, offerCheck, step } from '../src/engine/engine';
import { rand } from '../src/engine/rng';
import type { Choice, Content, Degree, GameState } from '../src/engine/types';

const DEGREES: Degree[] = ['ba', 'ms', 'phd'];

/** stayer: random, but only picks "go home" 5% of the time. grinder: always the most career. */
export type Policy = 'stayer' | 'grinder';

const goesHome = (c: Choice) => !!c.effects?.setFlags?.includes('going_home');
const career = (c: Choice) => (c.effects?.career ?? 0) + (c.roll?.win.effects?.career ?? 0);

/** Plays one full run. Returns the final state and the card ids seen in order. */
export function playRun(content: Content, seed: number, policy: Policy = 'stayer'): { state: GameState; cards: string[] } {
  let s = chooseDegree(newGame(content, seed), DEGREES[seed % 3]!);
  const offers = content.offers.filter((o) => o.degree === s.degree && (offerCheck(content, s, o).ok || offerCheck(content, s, o).loan));
  s = acceptOffer(content, s, offers[(seed >> 2) % offers.length]!.id);
  let r = seed;
  const cards: string[] = [];
  while (s.phase === 'life') {
    if (s.turn > content.meta.maxTurns) throw new Error(`run ${seed} passed maxTurns`);
    let x: number;
    while (dayLeft(s)) {
      let open = dayActivities(content, s).filter((a) => a.open);
      // A grinder spends every part of the day on career.
      if (policy === 'grinder') open = [...open].sort((a, b) => (b.activity.effects?.career ?? 0) - (a.activity.effects?.career ?? 0)).slice(0, 1);
      [x, r] = rand(r);
      s = live(content, s, open[Math.floor(x * open.length)]!.activity.id);
    }
    const card = currentCard(content, s);
    let opts = choicesFor(content, s, card);
    [x, r] = rand(r);
    cards.push(card.id);
    const stay = opts.filter((o) => !goesHome(o.choice));
    if (stay.length > 0 && x > 0.05) opts = stay;
    if (policy === 'grinder') opts = [...opts].sort((a, b) => career(b.choice) - career(a.choice)).slice(0, 1);
    [x, r] = rand(r);
    s = step(content, s, card, opts[Math.floor(x * opts.length)]!.index);
  }
  return { state: s, cards };
}
