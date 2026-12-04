import { content } from './engine/content';
import { findEnding, newGame, nextCard, step } from './engine/engine';
import { STATS, type Card, type GameState } from './engine/types';
import { clear, load, save } from './ui/save';

const app = document.getElementById('app')!;
const announce = document.getElementById('announce')!;
document.getElementById('disclaimer')!.textContent =
  `A game, not legal advice · Rules as of ${content.meta.rulesAsOf}`;

let state: GameState = load() ?? newGame(content, (Math.random() * 2 ** 32) | 0);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

function statBar(): HTMLElement {
  const bar = el('dl', '', 'stats');
  for (const k of STATS) {
    bar.append(el('dt', k), el('dd', String(state.stats[k])));
  }
  const year = Math.floor(state.turn / 4) + 1;
  bar.append(el('dt', 'year'), el('dd', String(year)), el('dt', 'status'), el('dd', state.status.type));
  return bar;
}

function render(): void {
  app.replaceChildren(statBar());
  const ending = findEnding(content, state);
  if (ending) {
    clear();
    const sec = el('section', '', 'card');
    const again = el('button', 'Play again');
    again.onclick = () => {
      state = newGame(content, (Math.random() * 2 ** 32) | 0);
      render();
    };
    sec.append(el('h1', ending.title), el('p', ending.text), again);
    app.append(sec);
    announce.textContent = `Ending: ${ending.title}`;
    return;
  }
  const picked = nextCard(content, state);
  showCard(picked.card, picked.state);
}

function showCard(card: Card, s: GameState): void {
  const sec = el('section', '', 'card');
  const h = el('h1', card.title);
  h.tabIndex = -1;
  sec.append(h, el('p', card.text));
  card.choices.forEach((c, i) => {
    const b = el('button', c.label);
    b.onclick = () => {
      state = step(s, card, i);
      save(state);
      render();
    };
    sec.append(b);
  });
  app.append(sec);
  h.focus();
}

render();
