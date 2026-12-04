import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/fraunces/600.css';
import '@fontsource/fraunces/800.css';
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
import { BARS, SEASONS, type Background, type Bar, type Card, type Degree, type Fact, type GameState, type Offer, type Place, type Reveal } from './engine/types';
import { H, PLACE_EMOJI, W, aim, cityWorld, fit, usWorld, type Thread } from './ui/maps';
import { clear, load, save } from './ui/save';

const app = document.getElementById('app')!;
const hud = document.getElementById('hud')!;
const world = document.getElementById('world')!;
const announce = document.getElementById('announce')!;

let state: GameState = load() ?? fresh();
/** UI-only state: offer-phase sub-screen, highlighted offer, result showing, the state before the last choice. */
let offerStep: 'background' | 'degree' | 'offers' = state.degree ? 'offers' : 'background';
let selectedOffer: string | null = null;
let showingResult = false;
let before: GameState | null = null;
let drawn = state.degree !== null;
let keys: (() => void)[] = [];
/** Last camera: aim at a point, or fit the whole map above the sheet. */
let camera: [number, number, number, number] | 'fit' = 'fit';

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
const short = (n: number) => (n <= 0 ? 'Funded' : `$${Math.round(n / 1000)}k`);
const offer = () => content.offers.find((o) => o.id === state.offerId);
const city = (id = state.city) => content.cities.find((c) => c.id === id)!;
const bg = (id: Background = state.background) => content.backgrounds.find((b) => b.id === id)!;
const BG_EMOJI: Record<Background, string> = { rich: '💎', middle: '🏡', poor: '🌱' };
const BAR_EMOJI: Record<Bar, string> = { career: '💼', belonging: '🫶', family: '🏮' };
const DEGREE: Record<Degree, { name: string; emoji: string; blurb: string }> = {
  ba: { name: "Bachelor's", emoji: '🎒', blurb: 'Start at 18. Four years of school. The longest road to a green card.' },
  ms: { name: "Master's", emoji: '📘', blurb: 'Start at 22. Two years. A US master’s gets a second shot in the H-1B lottery.' },
  phd: { name: 'PhD', emoji: '🔬', blurb: 'Start at 22. Five funded years. Universities can hire you without the lottery.' },
};
const ENDING_EMOJI: Record<string, string> = { 'green-card': '🪪', 'at-a-cost': '⚖️', 'still-waiting': '⏳', 'going-home': '🏡', 'out-of-status': '🛑' };

function fill(text: string): string {
  const o = offer();
  return text
    .replaceAll('{city}', state.city ? city().name : '')
    .replaceAll('{school}', o?.school ?? '')
    .replaceAll('{program}', o?.program ?? '');
}

function button(label: string, onClick: () => void, key?: number, cls = 'choice'): HTMLButtonElement {
  const b = el('button', '', cls);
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
  box.append(el('strong', f.kind === 'real' ? '📎 Real: ' : '🧮 Simplified: '), f.text + ' ', el('span', 'Source: ', 'src'), a);
  return box;
}

function revealBox(r: Reveal): HTMLElement {
  const box = el('div', '', 'reveal');
  box.append(el('span', '⏳ This goes back to', 'reveal-tag'), el('strong', `${when(r.fromTurn)}: “${r.label}”`), el('p', r.text));
  return box;
}

function pill(text: string, cls = ''): HTMLElement {
  return el('span', text, `pill ${cls}`);
}

function heading(text: string): HTMLHeadingElement {
  const h = el('h1', text);
  h.tabIndex = -1;
  return h;
}

/** The bottom sheet every screen lives in, with the disclaimer always visible. */
function sheet(cls = ''): HTMLElement {
  return el('section', '', `sheet ${cls}`);
}

function show(sec: HTMLElement, focus?: HTMLElement | null): void {
  const foot = el('footer', `A game, not legal advice · Rules as of ${content.meta.rulesAsOf} · `);
  const restart = el('button', 'New game', 'link');
  restart.onclick = () => {
    if (state.phase === 'ended' || confirm('Start over with a new family and new offers?')) newRun();
  };
  foot.append(restart);
  sec.append(foot);
  app.replaceChildren(sec);
  (focus ?? sec.querySelector('h1'))?.focus({ preventScroll: true });
}

/** The player's own zoom on top of each scene's framing; kept between seasons. */
let userZoom = 1;

function setWorld(map: SVGSVGElement, x: number, y: number, zoom: number, focusY: number): void {
  world.replaceChildren(map);
  camera = [x, y, zoom, focusY];
  document.body.classList.add('can-zoom');
  reframe();
}

/** Show the whole map in the space between the HUD and the sheet. Call after show(). */
function fitWorld(map?: SVGSVGElement): void {
  if (map) world.replaceChildren(map);
  camera = 'fit';
  document.body.classList.remove('can-zoom');
  reframe();
}

function reframe(): void {
  if (camera !== 'fit') {
    const [x, y, zoom, focusY] = camera;
    return aim(world, x, y, Math.max(1, zoom * userZoom), focusY);
  }
  const top = hud.getBoundingClientRect().bottom + 8;
  const bottom = (app.firstElementChild?.getBoundingClientRect().top ?? window.innerHeight) - 8;
  fit(world, top, bottom);
}

const narrow = () => window.innerWidth < 700;

function render(): void {
  keys = [];
  save(state);
  if (state.phase === 'offer') {
    renderOfferHud();
    return offerStep === 'background' ? renderBackground() : offerStep === 'degree' ? renderDegree() : renderOffers();
  }
  if (state.phase === 'ended') return renderEnding();
  renderHud();
  if (showingResult && state.last) return renderResult();
  renderCard(currentCard(content, state));
}

function newRun(): void {
  clear();
  state = fresh();
  offerStep = 'background';
  selectedOffer = null;
  showingResult = false;
  before = null;
  drawn = false;
  render();
}

// ---------- Offer phase ----------

function renderOfferHud(): void {
  hud.replaceChildren(pill('Newcomer', 'brand'));
  if (drawn) hud.append(pill(`${BG_EMOJI[state.background]} ${bg().label} family`));
  if (state.degree) hud.append(pill(`${DEGREE[state.degree].emoji} ${DEGREE[state.degree].name}`));
}

function usOnly(): SVGSVGElement {
  return usWorld([], null, () => {});
}

function renderBackground(): void {
  setWeather(null);
  world.replaceChildren(usOnly());
  const sec = sheet();
  sec.append(el('p', 'Before the offer letters', 'kicker'), heading('Your family'));
  const card = el('div', '', 'draw');
  const face = el('div', '', 'draw-face');
  card.append(face);
  sec.append(card);
  const rest = el('div', '', 'draw-rest');
  const b = bg();
  rest.append(el('p', b.text), pill(`💵 Can show ${money(b.canShow)} on your I-20`, 'soft'));
  rest.append(button('Pick your degree', () => ((offerStep = 'degree'), render()), 1, 'cta'));
  const land = () => {
    face.replaceChildren(el('span', BG_EMOJI[state.background], 'draw-emoji'), el('strong', b.label));
    card.classList.add('landed');
    sec.insertBefore(rest, sec.querySelector('footer'));
    drawn = true;
    renderOfferHud();
    fitWorld();
    announce.textContent = `Family background: ${b.label}`;
  };
  show(sec);
  fitWorld();
  if (drawn || matchMedia('(prefers-reduced-motion: reduce)').matches) return land();
  const order: Background[] = ['rich', 'middle', 'poor'];
  let n = 0;
  const spin = setInterval(() => {
    const id = order[n % 3]!;
    face.replaceChildren(el('span', BG_EMOJI[id], 'draw-emoji'), el('strong', bg(id).label));
    card.classList.toggle('flip');
    if (++n >= 9) {
      clearInterval(spin);
      setTimeout(land, 180);
    }
  }, 130);
}

function renderDegree(): void {
  world.replaceChildren(usOnly());
  const sec = sheet();
  sec.append(el('p', 'Your offers depend on it', 'kicker'), heading('Which degree?'));
  const grid = el('div', '', 'degrees');
  (['ba', 'ms', 'phd'] as Degree[]).forEach((d, i) => {
    const pick = () => {
      state = chooseDegree(state, d);
      offerStep = 'offers';
      render();
    };
    const b = el('button', '', 'degree');
    b.append(el('kbd', String(i + 1)), el('span', DEGREE[d].emoji, 'big-emoji'), el('strong', DEGREE[d].name), el('small', DEGREE[d].blurb));
    b.onclick = pick;
    keys[i] = pick;
    grid.append(b);
  });
  sec.append(grid);
  show(sec);
  fitWorld();
}

function renderOffers(): void {
  const offers = content.offers.filter((o) => o.degree === state.degree);
  const checks = new Map(offers.map((o) => [o.id, offerCheck(content, state, o)]));
  const open = (o: Offer) => checks.get(o.id)!.ok || checks.get(o.id)!.loan;
  selectedOffer ??= (offers.find(open) ?? offers[0]!).id;
  const o = offers.find((x) => x.id === selectedOffer)!;
  const c = checks.get(o.id)!;
  const pick = (id: string) => {
    selectedOffer = id;
    render();
  };
  const pins = offers.map((x) => ({ id: x.id, city: city(x.city), label: short(checks.get(x.id)!.need), dim: !open(x) }));
  world.replaceChildren(usWorld(pins, o.id, pick));

  const sec = sheet();
  sec.append(el('p', `${offers.length} offer letters · year-one cost on each pin`, 'kicker'));
  const tabs = el('div', '', 'tabs');
  offers.forEach((x, i) => {
    const t = el('button', `${open(x) ? city(x.city).emoji : '🔒'} ${city(x.city).name.replace(/^the /, '')}`, `tab${x.id === o.id ? ' on' : ''}${open(x) ? '' : ' dim'}`);
    t.onclick = () => pick(x.id);
    keys[i] = () => pick(x.id);
    tabs.append(t);
  });
  sec.append(tabs, heading(o.school), el('p', o.program, 'program'));
  const chips = el('div', '', 'chips');
  chips.append(
    pill(o.tuition ? `🎟️ Tuition ${short(o.tuition)}/yr` : '🎟️ No tuition', 'soft'),
    pill(o.funding ? `💰 ${o.fundedBy === 'ra' ? 'RA' : o.fundedBy === 'ta' ? 'TA' : 'Funding'} ${short(o.funding)}/yr` : '💰 No funding', 'soft'),
    pill(o.stem ? '🧪 STEM' : '🎭 Not STEM', o.stem ? 'soft' : 'soft warn'),
    pill(c.need <= 0 ? '📄 Year one covered' : `📄 Year one ${short(c.need)}`, 'soft'),
  );
  sec.append(chips, el('p', o.vibe, 'vibe'));
  if (c.ok) sec.append(el('p', `✅ Your family can show ${money(c.canShow)}. That covers it.`, 'ok'), button(`Accept ${o.school}`, () => accept(o.id), 5, 'cta'));
  else if (c.loan) sec.append(el('p', `⚠️ Your family can show ${money(c.canShow)}. You'd need a ${money(c.need - c.canShow)} loan.`, 'warn'), button('Accept with a loan', () => accept(o.id), 5, 'cta'));
  else sec.append(el('p', `🔒 Out of reach: year one needs ${money(c.need)} in proof of funds. Your family can show ${money(c.canShow)}.`, 'bad'));
  if (!c.ok) sec.append(factBox({ text: 'To get your I-20, you must show you can pay for your first year: tuition plus living costs.', source: 'sevp-i20', kind: 'real' }));
  show(sec);
  fitWorld();
}

function accept(id: string): void {
  state = acceptOffer(content, state, id);
  render();
  announce.textContent = `You accepted. Off to ${city().name}.`;
}

// ---------- Life phase ----------

function renderHud(): void {
  const left = visaLeft(state);
  const bars = el('div', '', 'hud-bars');
  for (const b of BARS) {
    const v = state.bars[b];
    const m = el('span', '', 'pill meter');
    m.setAttribute('role', 'img');
    m.setAttribute('aria-label', `${b}: ${v < 25 ? 'low' : v < 60 ? 'okay' : 'strong'}`);
    const track = el('i');
    const fillEl = el('b', '', v < 25 ? 'low' : '');
    fillEl.style.width = `${v}%`;
    track.append(fillEl);
    m.append(el('span', BAR_EMOJI[b]), el('span', b, 'meter-label'), track);
    bars.append(m);
  }
  hud.replaceChildren(
    pill('Newcomer', 'brand'),
    pill(`🛂 ${state.visa.type}${left === Infinity ? ' · no deadline' : ` · ${left * 3} mo`}`, left <= 2 ? 'urgent' : ''),
    pill(`📅 Year ${Math.floor(state.turn / 4) + 1} · ${SEASONS[state.turn % 4]}`),
    pill(`💵 ${money(state.money)}`, state.money < 0 ? 'urgent' : ''),
    bars,
  );
}

const WEATHER = ['🍂', '❄️', '🌸', ''];

/** Leaves, snow, or petals drifting over the map, by season. */
function setWeather(season: number | null): void {
  const box = document.getElementById('weather')!;
  const kind = season === null ? '' : WEATHER[season % 4]!;
  if (box.dataset.kind === kind) return;
  box.dataset.kind = kind;
  box.replaceChildren();
  if (!kind || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < 14; i++) {
    const f = el('span', kind, 'flake');
    f.style.left = `${(i * 73) % 100}%`;
    f.style.animationDelay = `${-((i * 1.7) % 9)}s`;
    f.style.animationDuration = `${8 + (i % 5) * 1.5}s`;
    f.style.fontSize = `${14 + (i % 3) * 6}px`;
    box.append(f);
  }
}

function focusPlace(place: Place, threads: Thread[] = [], season = state.turn): void {
  const p = city().places[place];
  setWeather(season);
  setWorld(cityWorld(city(), place, season, [], threads), p.x * 10, p.y * 10, narrow() ? 1.35 : 1.15, narrow() ? 0.26 : 0.36);
}

function renderCard(card: Card): void {
  const rv = revealFor(state, card);
  focusPlace(card.place, rv ? [{ from: rv.fromPlace, to: rv.atPlace }] : []);
  const sec = sheet();
  sec.append(el('p', `${PLACE_EMOJI[card.place]} ${city().places[card.place].name}`, 'kicker'), heading(fill(card.title)));
  const r = revealFor(state, card);
  if (r) sec.append(revealBox(r));
  sec.append(el('p', fill(card.text), 'body'));
  choicesFor(content, state, card).forEach(({ choice, index }, i) => {
    sec.append(button(fill(choice.label), () => {
      before = state;
      state = step(content, state, card, index);
      showingResult = true;
      render();
    }, i + 1));
  });
  show(sec);
}

function deltas(): HTMLElement | null {
  if (!before) return null;
  const row = el('div', '', 'chips');
  const signed = (n: number) => `${n > 0 ? '+' : '−'}${money(Math.abs(n))}`;
  const last = state.last;
  const choiceMoney = last?.money ?? 0;
  const income = last?.income ?? state.money - before.money - choiceMoney;
  if (choiceMoney) row.append(pill(`💵 ${signed(choiceMoney)} from this choice`, choiceMoney > 0 ? 'up' : 'down'));
  if (income) row.append(pill(`🗓️ ${signed(income)} season ${income > 0 ? 'income' : 'costs'}`, 'soft'));
  for (const b of BARS) {
    const d = state.bars[b] - before.bars[b];
    if (Math.abs(d) >= 3) row.append(pill(`${BAR_EMOJI[b]} ${b} ${d > 0 ? '▲' : '▼'}`, d > 0 ? 'up' : 'down'));
  }
  if (state.visa.type !== before.visa.type) row.append(pill(`🛂 Now ${state.visa.type}`, 'up'));
  return row.childElementCount ? row : null;
}

function renderResult(): void {
  const last = state.last!;
  const card = content.cards.find((c) => c.id === last.cardId)!;
  focusPlace(card.place, last.reveals.map((r) => ({ from: r.fromPlace ?? null, to: r.atPlace ?? card.place })), state.turn - 1);
  const sec = sheet();
  sec.append(el('p', `You chose: ${last.choice}`, 'kicker'), heading(fill(card.title)));
  const d = deltas();
  if (d) sec.append(d);
  for (const r of last.reveals.filter((x) => x.flag !== card.reveal?.flag)) sec.append(revealBox(r));
  sec.append(el('p', fill(last.text), 'result'));
  if (last.fact) sec.append(factBox(last.fact));
  sec.append(button('Continue', () => ((showingResult = false), render()), 1, 'cta'));
  show(sec);
}

// ---------- Ending + recap ----------

function renderEnding(): void {
  const ending = content.endings.find((e) => e.id === state.endingId)!;
  const o = offer()!;
  const rc = recap(content, state);
  const visited = [...new Set(state.seen.map((id) => content.cards.find((c) => c.id === id)?.place).filter(Boolean))] as Place[];
  setWeather(state.turn - 1);
  const threads = state.reveals.map((r) => ({ from: r.fromPlace ?? null, to: r.atPlace ?? 'home' }));
  setWorld(cityWorld(city(), null, state.turn - 1, visited, threads), W / 2, H / 2, 1, 0.5);
  hud.replaceChildren(pill('Newcomer', 'brand'), pill(`${ENDING_EMOJI[ending.id]} ${ending.title}`));

  const sec = sheet(`recap end-${ending.id}`);
  const band = el('div', '', 'passport-head');
  const stamp = heading(ending.title);
  stamp.className = 'stamp-big';
  stamp.prepend(el('span', ENDING_EMOJI[ending.id] ?? '🏁', 'stamp-emoji'));
  band.append(el('p', `Entry record · ${(state.turn / 4).toFixed(1)} years in ${city().name}`, 'kicker'), stamp);
  sec.append(band);
  const who = el('div', '', 'chips');
  who.append(pill(`${BG_EMOJI[state.background]} ${bg().label} family`, 'soft'), pill(`${DEGREE[state.degree!].emoji} ${DEGREE[state.degree!].name}`, 'soft'), pill(`${city().emoji} ${o.school}`, 'soft'));
  sec.append(who, el('p', fill(ending.text), 'body'));

  sec.append(el('h2', '3 choices you didn’t know mattered'));
  const list = el('ol', '', 'consequences');
  for (const it of rc.items) {
    const li = el('li');
    li.append(el('span', when(it.fromTurn), 'when'), el('strong', `“${it.label}”`), el('span', it.atTurn === null ? it.text : `→ ${when(it.atTurn)}: ${it.text}`, 'then'));
    list.append(li);
  }
  if (rc.items.length === 0) list.append(el('li', 'None of your hidden choices came up this time. Different choices, different life.'));
  sec.append(list);

  const stats = el('div', '', 'chips stats');
  for (const b of BARS) stats.append(pill(`${BAR_EMOJI[b]} ${b} ${state.bars[b]}`, 'soft'));
  stats.append(pill(`💵 ${money(state.money)}`, 'soft'));
  sec.append(stats);
  for (const f of rc.facts) sec.append(factBox(f));
  sec.append(button('Play again: new family, new degree', newRun, 1, 'cta'));
  show(sec);
  announce.textContent = `Ending: ${ending.title}`;
}

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const n = e.key === 'Enter' && keys.filter(Boolean).length === 1 && document.activeElement?.tagName !== 'BUTTON' ? keys.findIndex(Boolean) + 1 : Number(e.key);
  if (n >= 1 && n <= keys.length && keys[n - 1]) {
    e.preventDefault();
    keys[n - 1]!();
  }
});
window.addEventListener('resize', reframe);

// ---------- Look around: drag to pan, pinch / scroll / buttons to zoom ----------

const stage = document.getElementById('stage')!;
const pointers = new Map<number, { x: number; y: number }>();
let pinchFrom = 0;

function zoomBy(f: number): void {
  if (camera === 'fit') return;
  userZoom = Math.min(3, Math.max(1 / camera[2], userZoom * f));
  reframe();
}

function panBy(dx: number, dy: number): void {
  if (camera === 'fit') return;
  const s = Math.max(window.innerWidth / W, window.innerHeight / H) * Math.max(1, camera[2] * userZoom);
  camera[0] = Math.min(W, Math.max(0, camera[0] - dx / s));
  camera[1] = Math.min(H, Math.max(0, camera[1] - dy / s));
  reframe();
}

stage.addEventListener('pointerdown', (e) => {
  if (camera === 'fit') return; // the US map: let taps reach the offer pins
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  stage.setPointerCapture(e.pointerId);
  world.classList.add('dragging');
});
stage.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const now = { x: e.clientX, y: e.clientY };
  pointers.set(e.pointerId, now);
  if (pointers.size === 1) return panBy(now.x - prev.x, now.y - prev.y);
  const [a, b] = [...pointers.values()];
  const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
  if (pinchFrom) zoomBy(d / pinchFrom);
  pinchFrom = d;
});
const release = (e: PointerEvent) => {
  pointers.delete(e.pointerId);
  pinchFrom = 0;
  if (pointers.size === 0) world.classList.remove('dragging');
};
stage.addEventListener('pointerup', release);
stage.addEventListener('pointercancel', release);
stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoomBy(Math.exp(-e.deltaY * 0.0015));
}, { passive: false });
document.getElementById('zoom-in')!.onclick = () => zoomBy(1.4);
document.getElementById('zoom-out')!.onclick = () => zoomBy(1 / 1.4);

render();
