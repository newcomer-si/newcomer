import { content } from './engine/content';
import {
  acceptOffer,
  chooseDegree,
  choicesFor,
  currentCard,
  newGame,
  offerCheck,
  recap,
  revealFor,
  step,
  visaLeft,
  when,
} from './engine/engine';
import { BARS, SEASONS, type Card, type Degree, type Fact, type GameState, type Place, type Reveal } from './engine/types';
import { cityMap, usMap } from './ui/maps';
import { clear, load, save } from './ui/save';

const app = document.getElementById('app')!;
const announce = document.getElementById('announce')!;
const footer = document.getElementById('disclaimer')!;

let state: GameState = load() ?? fresh();
/** UI-only: the offer-phase sub-screen, the highlighted offer, and whether a result is showing. */
let offerStep: 'background' | 'degree' | 'offers' = state.degree ? 'offers' : 'background';
let selectedOffer: string | null = null;
let showingResult = false;
let keys: (() => void)[] = [];

function fresh(): GameState {
  return newGame(content, (Math.random() * 2 ** 32) | 0);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

const money = (n: number) => `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US')}`;
const offer = () => content.offers.find((o) => o.id === state.offerId);
const city = (id = state.city) => content.cities.find((c) => c.id === id)!;
const bg = () => content.backgrounds.find((b) => b.id === state.background)!;
const DEGREE: Record<Degree, { name: string; blurb: string }> = {
  ba: { name: "Bachelor's", blurb: 'Start at 18. Four years of school, then work. The longest road to a green card.' },
  ms: { name: "Master's", blurb: 'Start at 22. Two years of school. A US master’s gets a second shot in the H-1B lottery.' },
  phd: { name: 'PhD', blurb: 'Start at 22. Five funded years. Universities can hire you without the lottery.' },
};

function fill(text: string): string {
  const o = offer();
  return text
    .replaceAll('{city}', state.city ? city().name : '')
    .replaceAll('{school}', o?.school ?? '')
    .replaceAll('{program}', o?.program ?? '');
}

function button(label: string, onClick: () => void, key?: number): HTMLButtonElement {
  const b = el('button', '', 'choice');
  if (key !== undefined) {
    b.append(el('kbd', String(key)));
    keys[key - 1] = onClick;
  }
  b.append(el('span', label));
  b.onclick = onClick;
  return b;
}

function factBox(f: Fact): HTMLElement {
  const box = el('p', '', `fact ${f.kind}`);
  const src = content.sources.find((s) => s.id === f.source)!;
  const a = el('a', src.title);
  a.href = src.url;
  a.target = '_blank';
  a.rel = 'noopener';
  box.append(el('strong', f.kind === 'real' ? 'Real: ' : 'Simplified: '), f.text + ' ', el('span', 'Source: ', 'src'), a);
  return box;
}

function revealBox(r: Reveal): HTMLElement {
  const box = el('div', '', 'reveal');
  box.append(el('strong', `⏳ This goes back to ${when(r.fromTurn)}: “${r.label}”`), el('p', r.text));
  return box;
}

function go(screen: HTMLElement, focus?: HTMLElement): void {
  app.replaceChildren(screen);
  (focus ?? screen.querySelector('h1'))?.focus();
}

function heading(text: string): HTMLHeadingElement {
  const h = el('h1', text);
  h.tabIndex = -1;
  return h;
}

function render(): void {
  keys = [];
  save(state);
  footer.replaceChildren(`A game, not legal advice · Rules as of ${content.meta.rulesAsOf} · `);
  const restart = el('button', 'New game', 'link');
  restart.onclick = () => {
    if (state.phase === 'ended' || confirm('Start over with a new family and new offers?')) newRun();
  };
  footer.append(restart);
  if (state.phase === 'offer') return offerStep === 'background' ? renderBackground() : offerStep === 'degree' ? renderDegree() : renderOffers();
  if (state.phase === 'ended') return renderEnding();
  if (showingResult && state.last) return renderResult();
  renderCard(currentCard(content, state));
}

function newRun(): void {
  clear();
  state = fresh();
  offerStep = 'background';
  selectedOffer = null;
  showingResult = false;
  render();
}

// ---------- Offer phase ----------

function renderBackground(): void {
  const sec = el('section', '', 'card');
  const b = bg();
  sec.append(el('p', 'Your family', 'kicker'), heading(b.label), el('p', b.text));
  sec.append(el('p', `For your I-20, they can show about ${money(b.canShow)} for year one.`, 'muted'));
  sec.append(button('Choose your degree', () => ((offerStep = 'degree'), render()), 1));
  go(sec);
  announce.textContent = `Family background: ${b.label}`;
}

function renderDegree(): void {
  const sec = el('section', '', 'card');
  sec.append(el('p', `Family: ${bg().label}`, 'kicker'), heading('Which degree?'));
  (['ba', 'ms', 'phd'] as Degree[]).forEach((d, i) => {
    const b = button(`${DEGREE[d].name}: ${DEGREE[d].blurb}`, () => {
      state = chooseDegree(state, d);
      offerStep = 'offers';
      render();
    }, i + 1);
    sec.append(b);
  });
  go(sec);
}

function renderOffers(): void {
  const offers = content.offers.filter((o) => o.degree === state.degree);
  const wrap = el('section', '', 'offers');
  const head = el('div', '', 'card');
  head.append(el('p', `Family: ${bg().label} · ${DEGREE[state.degree!].name}`, 'kicker'), heading('Your offer letters'));
  head.append(factBox({ text: 'To get your I-20, you must show you can pay for your first year: tuition plus living costs.', source: 'sevp-i20', kind: 'real' }));
  const pins = offers.map((o) => {
    const c = offerCheck(content, state, o);
    return { id: o.id, city: city(o.city), label: city(o.city).name.replace(/^the /, ''), dim: !c.ok && !c.loan };
  });
  head.append(usMap(pins, selectedOffer, (id) => {
    selectedOffer = id;
    render();
    document.getElementById(`offer-${id}`)?.focus();
  }));
  wrap.append(head);

  offers.forEach((o, i) => {
    const c = offerCheck(content, state, o);
    const card = el('article', '', `offer card${!c.ok && !c.loan ? ' dim' : ''}${o.id === selectedOffer ? ' on' : ''}`);
    card.id = `offer-${o.id}`;
    card.tabIndex = -1;
    card.append(el('h2', `${city(o.city).name.replace(/^the /, 'The ')}: ${o.school}`), el('p', o.program, 'program'));
    const facts = el('ul', '', 'terms');
    facts.append(
      el('li', o.tuition ? `Tuition ${money(o.tuition)}/yr` : 'No tuition'),
      el('li', o.funding ? `${o.fundedBy === 'ra' ? 'RA' : o.fundedBy === 'ta' ? 'TA' : 'Funding'} ${money(o.funding)}/yr` : 'No funding'),
      el('li', o.stem ? 'STEM ✓' : 'Not STEM'),
      el('li', `Year one: ${money(c.need)}`),
    );
    card.append(facts, el('p', o.vibe, 'vibe'));
    if (c.ok) card.append(button(`Accept ${o.school}`, () => accept(o.id), i + 1));
    else if (c.loan) {
      card.append(el('p', `Your family can show ${money(c.canShow)}. You'd need a ${money(c.need - c.canShow)} loan to cover proof of funds.`, 'warn'));
      card.append(button(`Accept with a loan`, () => accept(o.id), i + 1));
    } else card.append(el('p', `Out of reach: year one needs ${money(c.need)} in proof of funds, and your family can show ${money(c.canShow)}.`, 'warn'));
    wrap.append(card);
  });
  go(wrap);
}

function accept(id: string): void {
  state = acceptOffer(content, state, id);
  render();
  announce.textContent = `You accepted. Off to ${city().name}.`;
}

// ---------- Life phase ----------

function statusBar(): HTMLElement {
  const bar = el('header', '', 'status');
  const left = visaLeft(state);
  const visa = el('div', '', `visa${left <= 2 ? ' urgent' : ''}`);
  visa.append(el('strong', state.visa.type), el('span', left === Infinity ? 'no deadline' : ` · ${left * 3} mo left`));
  const year = el('div', `Year ${Math.floor(state.turn / 4) + 1} · ${SEASONS[state.turn % 4]}`, 'when');
  const cash = el('div', money(state.money), `money${state.money < 0 ? ' neg' : ''}`);
  const bars = el('div', '', 'bars');
  for (const b of BARS) {
    const v = state.bars[b];
    const m = el('div', '', 'bar');
    m.setAttribute('role', 'img');
    m.setAttribute('aria-label', `${b}: ${v < 25 ? 'low' : v < 60 ? 'okay' : 'strong'}`);
    const fillEl = el('i');
    fillEl.style.width = `${v}%`;
    m.append(el('span', b), fillEl);
    bars.append(m);
  }
  bar.append(visa, year, cash, bars);
  return bar;
}

function board(place: Place | null): HTMLElement {
  const wrap = el('div', '', 'board');
  wrap.append(cityMap(city(), place));
  return wrap;
}

function renderCard(card: Card): void {
  const screen = el('div', '', 'life');
  const sec = el('section', '', 'card');
  const place = city().places[card.place];
  sec.append(el('p', place.name, 'kicker'), heading(fill(card.title)));
  const r = revealFor(state, card);
  if (r) sec.append(revealBox(r));
  sec.append(el('p', fill(card.text)));
  choicesFor(content, state, card).forEach(({ choice, index }, i) => {
    sec.append(button(fill(choice.label), () => {
      state = step(content, state, card, index);
      showingResult = true;
      render();
    }, i + 1));
  });
  screen.append(statusBar(), board(card.place), sec);
  go(screen, sec.querySelector('h1')!);
}

function renderResult(): void {
  const last = state.last!;
  const card = content.cards.find((c) => c.id === last.cardId)!;
  const screen = el('div', '', 'life');
  const sec = el('section', '', 'card');
  sec.append(el('p', `You chose: ${last.choice}`, 'kicker'), heading(fill(card.title)));
  for (const r of last.reveals.filter((x) => x.flag !== card.reveal?.flag)) sec.append(revealBox(r));
  sec.append(el('p', fill(last.text), 'result'));
  if (last.fact) sec.append(factBox(last.fact));
  sec.append(button('Continue', () => ((showingResult = false), render()), 1));
  screen.append(statusBar(), board(card.place), sec);
  go(screen);
}

// ---------- Ending + recap ----------

function renderEnding(): void {
  const ending = content.endings.find((e) => e.id === state.endingId)!;
  const o = offer()!;
  const rc = recap(content, state);
  const sec = el('section', '', 'card recap');
  sec.append(el('p', `${bg().label} family · ${DEGREE[state.degree!].name} · ${o.school}, ${city().name}`, 'kicker'), heading(ending.title));
  sec.append(el('p', fill(ending.text)));
  const visited = [...new Set(state.seen.map((id) => content.cards.find((c) => c.id === id)?.place).filter(Boolean))] as Place[];
  sec.append(cityMap(city(), null, visited));

  sec.append(el('h2', '3 choices you didn’t know mattered'));
  const list = el('ol', '', 'consequences');
  for (const it of rc.items) {
    const li = el('li');
    li.append(el('strong', `${when(it.fromTurn)}: “${it.label}”`), el('span', it.atTurn === null ? ` ${it.text}` : ` → ${when(it.atTurn)}: ${it.text}`));
    list.append(li);
  }
  if (rc.items.length === 0) list.append(el('li', 'None of your hidden choices came up this time. Different choices, different life.'));
  sec.append(list);

  const stats = el('dl', '', 'final');
  for (const b of BARS) stats.append(el('dt', b), el('dd', String(state.bars[b])));
  stats.append(el('dt', 'money'), el('dd', money(state.money)), el('dt', 'years'), el('dd', (state.turn / 4).toFixed(1)));
  sec.append(stats);
  for (const f of rc.facts) sec.append(factBox(f));
  sec.append(button('Play again: different family, different degree', newRun, 1));
  go(sec);
  announce.textContent = `Ending: ${ending.title}`;
}

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const n = e.key === 'Enter' && keys.length === 1 && document.activeElement?.tagName !== 'BUTTON' ? 1 : Number(e.key);
  if (n >= 1 && n <= keys.length) {
    e.preventDefault();
    keys[n - 1]?.();
  }
});

render();
