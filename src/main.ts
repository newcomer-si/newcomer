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
  dayActivities,
  dayLeft,
  dayName,
  herePlace,
  live,
  newGame,
  offerCheck,
  recap,
  revealFor,
  step,
  today,
  visaLeft,
  when,
} from './engine/engine';
import { BARS, DAY_PARTS, SEASONS, type Activity, type Background, type Bar, type Card, type Degree, type Fact, type GameState, type Offer, type Place, type Reveal } from './engine/types';
import { H, PLACE_EMOJI, W, aim, cityWorld, fit, moveWalker, usWorld, walker, type Thread } from './ui/maps';
import { clear, load, save } from './ui/save';

const app = document.getElementById('app')!;
const hud = document.getElementById('hud')!;
const world = document.getElementById('world')!;
const light = document.getElementById('light')!;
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
let camera: [number, number, number, number, number?, number?, number?] | 'fit' = 'fit';
/** The day's map stays up between parts, so the pin can walk and the light can shift. */
let dayMap: { turn: number; pin: SVGGElement } | null = null;
/** The evening is done: show the day's last moment before the season's card. */
let dayOver = false;
/** The last activity taught a rule for the first time this run: show it once. */
let newRule = false;
/** What tapping a place on the map does right now. */
let dayTap: (p: Place) => void = () => {};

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

function setWorld(map: SVGSVGElement, x: number, y: number, zoom: number, focusY: number): void {
  world.replaceChildren(map);
  camera = [x, y, zoom, focusY];
  aim(world, x, y, zoom, focusY);
}

/** Show the whole map in the space between the HUD and the sheet. Call after show(). */
function fitWorld(map?: SVGSVGElement): void {
  if (map) world.replaceChildren(map);
  camera = 'fit';
  reframe();
}

function reframe(): void {
  if (camera !== 'fit') return aim(world, ...camera);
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
  if (dayLeft(state) || dayOver) return renderDay();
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
  dayOver = false;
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
  setLight(null);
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
  setLight(null);
  dayMap = null;
  setWorld(cityWorld(city(), place, season, [], threads), p.x * 10, p.y * 10, narrow() ? 1.35 : 1.15, narrow() ? 0.26 : 0.36);
}

// ---------- The day ----------

const PART_EMOJI = ['🌅', '☀️', '🌙'];

function setLight(kind: 'morning' | 'afternoon' | 'evening' | 'night' | null): void {
  light.className = kind ?? '';
}

function fxChips(a: Activity): HTMLElement {
  const row = el('span', '', 'fx');
  const fx = a.effects ?? {};
  if (fx.money) row.append(el('span', `${fx.money > 0 ? '+' : '−'}$${Math.abs(fx.money)}`, fx.money > 0 ? 'up' : 'down'));
  for (const b of BARS) if (fx[b]) row.append(el('span', `${fx[b]! > 0 ? '+' : ''}${fx[b]} ${BAR_EMOJI[b]}`, fx[b]! > 0 ? 'up' : 'down'));
  return row;
}

function doActivity(id: string): void {
  const known = state.facts.length;
  state = live(content, state, id);
  newRule = state.facts.length > known;
  dayOver = !dayLeft(state);
  render();
}

function renderDay(): void {
  const done = today(state).done;
  const sec = sheet('day');
  const part = done.length;
  const here = herePlace(content, state);
  const acts = dayActivities(content, state);
  const open = acts.filter((a) => a.open);
  const p = city().places[here];
  setWeather(state.turn);
  setLight(part >= DAY_PARTS.length ? 'night' : (['morning', 'afternoon', 'evening'] as const)[part]!);

  const flash = (place: Place) => {
    const row = sec.querySelector<HTMLElement>(`.locked[data-place="${place}"]`);
    if (!row) return;
    row.classList.remove('flash');
    void row.offsetWidth;
    row.classList.add('flash');
    announce.textContent = row.textContent ?? '';
  };
  const tap = (place: Place) => {
    if (dayOver) return;
    const a = open.find((x) => x.activity.place === place);
    if (a) doActivity(a.activity.id);
    else flash(place);
  };
  dayTap = tap;
  // Keep the same map within a day so the pin walks instead of jumping.
  if (dayMap?.turn !== state.turn || !world.contains(dayMap.pin)) {
    const map = cityWorld(city(), null, state.turn, [], [], { onPick: (x) => dayTap(x) });
    const pin = walker(city(), here);
    map.append(pin);
    world.replaceChildren(map);
    dayMap = { turn: state.turn, pin };
  } else moveWalker(dayMap.pin, city(), here);
  // Places with nothing to do right now fade back.
  world.querySelectorAll<SVGGElement>('.place').forEach((g) => g.classList.toggle('dim', !dayOver && !open.some((a) => a.activity.place === g.dataset.place)));

  sec.append(el('p', `📅 ${dayName(state)} · Year ${Math.floor(state.turn / 4) + 1}`, 'kicker'));
  sec.append(heading(dayOver ? '🌌 Night' : `${PART_EMOJI[part]} ${DAY_PARTS[part]}`));
  const parts = el('div', '', 'dayparts');
  DAY_PARTS.forEach((name, i) => parts.append(pill(`${i < part ? '✓' : PART_EMOJI[i]} ${name}`, i < part ? 'done' : i === part ? 'now' : '')));
  sec.append(parts);

  // Follow the pin. Wide screens dock the sheet right, so aim at the open space on the left.
  const follow = () => {
    const side = window.innerWidth >= 900;
    const inset = side ? 0 : sec.getBoundingClientRect().height;
    // Centre the pin in the band between the HUD and the sheet (the pin stands ~40 units above its place).
    const band = (hud.getBoundingClientRect().bottom + window.innerHeight - inset) / 2 + 20;
    camera = [p.x * 10, p.y * 10, narrow() ? 1.2 : side ? 1.4 : 1.05, side ? 0.45 : band / window.innerHeight, side ? (window.innerWidth - 560) / 2 / window.innerWidth : 0.5, inset, side ? 540 : 0];
    aim(world, ...camera);
  };

  const lastId = done[done.length - 1];
  const last = content.activities.find((a) => a.id === lastId);
  if (last) {
    const box = el('div', '', 'did');
    const head = el('div', '', 'chips');
    head.append(pill(`${PLACE_EMOJI[last.place]} ${DAY_PARTS[part - 1]}: ${last.label}`, 'soft'), fxChips(last));
    box.append(head, el('p', fill(last.text)));
    if (last.fact && newRule) box.append(factBox(last.fact));
    sec.append(box);
  }

  if (dayOver) {
    sec.append(button(`What ${SEASONS[state.turn % 4]!.toLowerCase()} brings`, () => ((dayOver = false), render()), 1, 'cta'));
    show(sec);
    return follow();
  }

  sec.append(el('p', part === 0 ? 'Where do you spend the morning? Tap a place.' : `Where to this ${DAY_PARTS[part]!.toLowerCase()}?`, 'where'));
  open.forEach(({ activity: a }, i) => {
    const b = button('', () => doActivity(a.id), i + 1, 'choice act');
    const main = el('span', '', 'act-main');
    main.append(el('span', `${PLACE_EMOJI[a.place]} ${a.label}`), el('small', city().places[a.place].name));
    b.querySelector('span')!.replaceWith(main);
    b.append(fxChips(a));
    sec.append(b);
  });
  for (const { activity: a } of acts.filter((x) => !x.open && x.activity.locked)) {
    const row = el('div', '', 'locked');
    row.dataset.place = a.place;
    const txt = el('div');
    txt.append(el('strong', `🔒 ${a.label}`), a.locked + ' ');
    if (a.fact) {
      const src = content.sources.find((x) => x.id === a.fact!.source)!;
      const link = el('a', 'Rule');
      link.href = src.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.title = src.title;
      txt.append(link);
    }
    row.append(txt);
    sec.append(row);
  }
  show(sec);
  follow();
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
  setLight(null);
  dayMap = null;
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

render();
