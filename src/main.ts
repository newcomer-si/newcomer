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
import { H, PLACE_EMOJI, W, aim, cityWorld, fit, toWorld, usWorld, type Thread } from './ui/maps';
import { activitiesAt, doActivity, doMoment, lockAt, momentAt, tripsTo, type Activity, type Mode, type Moment, type Prop } from './engine/day';
import { clear, clearSnaps, load, loadSnaps, save, saveSnaps } from './ui/save';
import type { City3D, World } from './three/city3d';
import { FIGURES, HAIRS, LOOKS, loadMe, OUTFITS, PACKS, saveMe, SHIRTS, SKINS, STYLES, toLook } from './ui/looks';
import { split, twoLifeCities } from './engine/life';
import { clearLives, livesActive, loadLives, startLives } from './lives';

const app = document.getElementById('app')!;
const hud = document.getElementById('hud')!;
const world = document.getElementById('world')!;
const announce = document.getElementById('announce')!;

let state: GameState = load() ?? fresh();
// Dev shortcuts: #atl3d / #mem3d drop you into a master's in Atlanta / Memphis (used to screenshot the 3D city).
if (location.hash === '#atl3d') state = acceptOffer(content, chooseDegree({ ...fresh(), background: 'middle' }, 'ms'), 'ms-atlanta');
if (location.hash === '#mem3d') state = acceptOffer(content, chooseDegree({ ...fresh(), background: 'middle' }, 'ms'), 'ms-memphis');
/** UI-only state: offer-phase sub-screen, highlighted offer, result showing, the state before the last choice. */
let offerStep: 'start' | 'pick-family' | 'background' | 'degree' | 'offers' = state.degree ? 'offers' : 'start';
/** Snapshots for rewind ("go back and choose differently"), saved before every season's choice. */
let snaps = loadSnaps();
/** A note shown once after you rewind. */
let rewound = '';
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
  const credits = document.getElementById('credits')!;
  if (use3d()) {
    // In the city, text floats as speech; the fine print lives in a corner, with the map credit.
    if (!sec.classList.contains('where')) sec.classList.add('float');
    const osm = el('a', 'Map © OpenStreetMap contributors');
    osm.href = 'https://www.openstreetmap.org/copyright';
    osm.target = '_blank';
    credits.replaceChildren(...foot.childNodes, ' · ', osm);
    credits.hidden = false;
    app.replaceChildren(sec);
    placeBubble();
    (focus ?? sec.querySelector('h1'))?.focus({ preventScroll: true });
    return;
  }
  credits.hidden = true;
  sec.append(foot);
  app.replaceChildren(sec);
  placeBubble();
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
    if (offerStep === 'start') return renderStart();
    if (offerStep === 'pick-family') return renderPickFamily();
    return offerStep === 'background' ? renderBackground() : offerStep === 'degree' ? renderDegree() : renderOffers();
  }
  if (state.phase === 'ended') return renderEnding();
  renderHud();
  renderLife();
}

function newRun(): void {
  clear();
  clearLives();
  clearSnaps();
  snaps = {};
  state = fresh();
  offerStep = 'start';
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

/** Two ways in: a life you didn't live, or the one you did. */
function renderStart(): void {
  setWeather(null);
  world.replaceChildren(usOnly());
  const sec = sheet();
  sec.append(el('p', 'Ten years, one offer letter at a time', 'kicker'), heading('Whose life?'));
  const grid = el('div', '', 'degrees');
  const opt = (emoji: string, name: string, blurb: string, go: () => void, key: number) => {
    const b = el('button', '', 'degree');
    b.append(el('kbd', String(key)), el('span', emoji, 'big-emoji'), el('strong', name), el('small', blurb));
    b.onclick = go;
    keys[key - 1] = go;
    grid.append(b);
  };
  opt('🎲', 'Live a life I didn’t', 'Your family is drawn at random: maybe richer than yours, maybe tighter.', () => ((offerStep = 'background'), render()), 1);
  opt('🪞', 'Relive mine', 'Pick your own family, degree, and city. Then see what one different choice would have changed.', () => ((offerStep = 'pick-family'), render()), 2);
  sec.append(grid);
  show(sec);
  fitWorld();
}

function renderPickFamily(): void {
  setWeather(null);
  world.replaceChildren(usOnly());
  const sec = sheet();
  sec.append(el('p', 'Relive mine', 'kicker'), heading('Your family, as it was'));
  const grid = el('div', '', 'degrees');
  (['rich', 'middle', 'poor'] as Background[]).forEach((id, i) => {
    const pick = () => {
      state = { ...state, background: id, money: bg(id).startMoney };
      drawn = true;
      offerStep = 'degree';
      render();
    };
    const b = el('button', '', 'degree');
    b.append(el('kbd', String(i + 1)), el('span', BG_EMOJI[id], 'big-emoji'), el('strong', bg(id).label), el('small', bg(id).text));
    b.onclick = pick;
    keys[i] = pick;
    grid.append(b);
  });
  sec.append(grid);
  show(sec);
  fitWorld();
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
  if (rewound) sec.append(el('p', `↺ ${rewound}`, 'toast'));
  rewound = '';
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
  // Two lives: the US half plays in a city built from the real map (Atlanta, Memphis).
  const offers = content.offers.filter((o) => o.degree === state.degree && twoLifeCities().includes(o.city));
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
  snaps = { offer: { ...state, degree: null } };
  saveSnaps(snaps);
  state = acceptOffer(content, state, id);
  save(state);
  announce.textContent = `You accepted. One of you is off to ${city().name}; one of you stays.`;
  startLives(split(state), { fresh: true, onNewGame: newRun });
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
  const me = loadMe();
  const you = el('button', '', 'pill you-btn');
  const dot = el('i');
  dot.style.background = SHIRTS[me.shirt]!;
  you.append(dot, el('span', me.name || 'You'), el('span', '✎', 'edit'));
  you.title = 'Change how you look';
  you.onclick = openLook;
  hud.replaceChildren(
    pill('Newcomer', 'brand'),
    you,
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

/** Dress up: shirt, skin, hair, backpack and the name others see. Changes show on you right away. */
function openLook(): void {
  document.getElementById('looks')?.remove();
  const me = loadMe();
  const box = el('div', '', 'looks-panel');
  box.id = 'looks';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Change how you look');
  const apply = () => {
    saveMe(me);
    city3d?.setMeLook(toLook(me));
    renderHud();
  };
  const name = el('input');
  name.value = me.name;
  name.maxLength = 16;
  name.placeholder = 'Your name';
  name.setAttribute('aria-label', 'Your name, shown to other players');
  name.oninput = () => {
    me.name = name.value.replace(/[^\p{L}\p{N} .'-]/gu, '').slice(0, 16);
    apply();
  };
  const row = (label: string, list: string[], key: 'shirt' | 'skin' | 'hair' | 'pack') => {
    const r = el('div', '', 'swatches');
    r.append(el('span', label));
    list.forEach((c, i) => {
      const b = el('button', c ? '' : '✕', `swatch${me[key] === i ? ' on' : ''}`);
      if (c) b.style.background = c;
      b.setAttribute('aria-label', c ? `${label} ${i + 1}` : `No ${label.toLowerCase()}`);
      b.onclick = () => {
        me[key] = i;
        r.querySelectorAll('.swatch').forEach((x, j) => x.classList.toggle('on', j === i));
        apply();
      };
      r.append(b);
    });
    return r;
  };
  const pick = (label: string, list: string[], key: 'figure' | 'style' | 'outfit') => {
    const r = el('div', '', 'swatches');
    r.append(el('span', label));
    list.forEach((text, i) => {
      const b = el('button', text, `chip${me[key] === i ? ' on' : ''}`);
      b.onclick = () => {
        me[key] = i;
        r.querySelectorAll('.chip').forEach((x, j) => x.classList.toggle('on', j === i));
        apply();
      };
      r.append(b);
    });
    return r;
  };
  box.append(heading('How you look'), name, pick('Figure', FIGURES, 'figure'), pick('Hair style', STYLES, 'style'), pick('Clothes', OUTFITS, 'outfit'), row('Shirt', SHIRTS, 'shirt'), row('Skin', SKINS, 'skin'), row('Hair', HAIRS, 'hair'), row('Backpack', PACKS, 'pack'));
  box.append(button('Done', () => box.remove(), undefined, 'cta'));
  document.body.append(box);
}

// ---------- The 3D paper cities (Atlanta, Memphis), from real map data ----------

const worlds = import.meta.glob<World>('../content/world/*.json', { import: 'default' });
let city3d: City3D | null = null;
let world3d: World | null = null;
/** Which city's world is loaded (or loading), and how to leave its multiplayer room. */
let world3dId: string | null = null;
let leave3d: () => void = () => {};
let loading3d = false;
/** Where the current speech bubble points, in world meters (y = height above ground). */
let anchor: { x: number; y: number; z: number } | null = null;

const webgl = (() => {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
})();
const use3d = () => state.phase === 'life' && !!city().world && webgl && !!world3d && world3dId === city().world;

/** Load the real-map city in the background; the 2D map shows until it's ready. */
function load3d(): void {
  const id = city().world;
  if (world3d && world3dId !== id) {
    // A new life in another city: put the old one away.
    leave3d();
    city3d?.dispose();
    city3d = world3d = null;
  }
  if (loading3d || world3d || !id || !webgl || !worlds[`../content/world/${id}.json`]) return;
  loading3d = true;
  world3dId = id;
  Promise.all([worlds[`../content/world/${id}.json`]!(), import('./three/city3d'), import('./net/presence')]).then(([w, mod, net]) => {
    loading3d = false;
    if (world3dId !== city().world) return render(); // the player moved on while it loaded
    world3d = w;
    const search = document.getElementById('search-input') as HTMLInputElement;
    search.placeholder = `🔍 Search ${city().name}: ${city().searchHint ?? ''}…`;
    search.setAttribute('aria-label', `Search for a place in ${city().name}`);
    const host = document.getElementById('stage3d')!;
    city3d = new mod.City3D(host, world3d);
    city3d.onSign = (id) => chooseTarget(id as Place);
    city3d.onProp = (prop) => {
      if (stage2 !== 'arrived' || showingResult) return;
      if (prop === 'door') return at === currentCard(content, state).place ? undefined : leavePlace();
      const a = roomTags().length ? activitiesAt(content, state, at).find((x) => x.prop === prop) : undefined;
      if (a) runActivity(a);
    };
    city3d.onGround = (x, z) => {
      if (stage2 !== 'free') return;
      roaming = true;
      app.replaceChildren(); // the bar returns when you stop
      void city3d!.walkTo(x, z).then(() => arriveNear());
    };
    city3d.onStop = () => {
      roaming = true;
      arriveNear();
    };
    city3d.onFrame = placeBubble;
    city3d.setMeLook(toLook(loadMe()));
    leave3d = net.joinCity(id, city3d);
    render();
  });
}

/** A place's real position in the 3D city. */
function xz(p: Place): { x: number; z: number } {
  const [lat0, lon0] = world3d!.origin;
  const [lat, lon] = city().places[p].geo!;
  return { x: (lon - lon0) * Math.cos((lat0 * Math.PI) / 180) * 111320, z: (lat0 - lat) * 110540 };
}

function placeBubble(): void {
  const b = app.firstElementChild as HTMLElement | null;
  if (!b || !city3d || !anchor || !b.classList.contains('float')) return;
  const p = city3d.project(anchor.x, anchor.y, anchor.z);
  const w = b.offsetWidth, h = b.offsetHeight;
  const x = Math.min(window.innerWidth - w - 8, Math.max(8, p.x - w / 2));
  const top = (document.getElementById('hud')?.getBoundingClientRect().bottom ?? 90) + 8;
  const y = Math.min(window.innerHeight - h - 28, Math.max(top, p.y - h - 14));
  b.style.transform = `translate(${x}px, ${y}px)`;
}

function scene3d(p: Place, event: Place | null): void {
  const c = city3d!;
  document.body.classList.add('mode-3d');
  c.setSeason(state.turn % 4);
  c.setTimeOfDay(Math.min(trips, 2));
  c.setSigns((Object.keys(city().places) as Place[]).map((id, i) => ({ id, label: place(id), emoji: PLACE_EMOJI[id], ...xz(id), event: id === event, key: i + 1 })));
  c.freeRoam = stage2 === 'free' && state.phase === 'life';
  // Arrived somewhere: step inside. The street (and its signs) wait outside.
  if (stage2 === 'arrived' && !roaming && p === at && c.enterRoom(at, roomTags(), canLeave())) {
    const g = c.roomGuest()!;
    c.showNpc(g.x - 22, g.z - 12, event === at);
    anchor = { x: g.x, y: 30, z: g.z };
    return;
  }
  c.leaveRoom();
  if (event) c.showNpc(xz(event).x, xz(event).z);
  else c.showNpc(0, 0, false);
  if (stage2 !== 'moving' && !roaming) c.placeMe(xz(at).x, xz(at).z);
  if (holdCamera) holdCamera = false;
  else if (!roaming) c.focus(xz(p).x, xz(p).z); // when you've wandered off, the camera stays with you
  anchor = { ...xz(p), y: 115 };
}

/** Tags over the things you can use in this room right now (none while someone's talking to you). */
function roomTags(): { prop: Prop; text: string }[] {
  if (!canLeave()) return [];
  return activitiesAt(content, state, at).filter((a) => a.prop).map((a) => ({ prop: a.prop!, text: `${a.emoji} ${a.label}` }));
}

/** The door works unless someone's waiting on an answer (the season's event, a conversation, a result). */
function canLeave(): boolean {
  return !showingResult && at !== currentCard(content, state).place && !momentDone && !(!metToday.has(at) && momentAt(content, state, at));
}

/** Where the person you're talking to stands: inside the room, or by the sign outside. */
function guestSpot(p: Place): { x: number; z: number } {
  const g = city3d?.inRoom ? city3d.roomGuest() : null;
  return g ? { x: g.x - 22, z: g.z - 12 } : xz(p);
}

/** Do something here: walk over to it in the room first, if you're inside. */
function runActivity(a: Activity): void {
  const go = () => {
    state = doActivity(state, a, 0);
    trips++;
    toast = `${a.emoji} ${a.result} ${fxText(a.effects)}`;
    // Inside, you stay put and can do something else; late in the day you head out.
    if (!city3d?.inRoom || trips >= 3) stage2 = 'free';
    save(state);
    render();
  };
  if (city3d?.inRoom && a.prop) {
    app.replaceChildren();
    void city3d.walkToProp(a.prop).then(go);
  } else go();
}

function leavePlace(): void {
  const out = () => ((stage2 = 'free'), render());
  if (city3d?.inRoom) {
    app.replaceChildren();
    void city3d.walkToProp('door').then(out);
  } else out();
}

/** After a search landing, leave the camera where it landed on the next redraw. */
let holdCamera = false;

// ---------- Search: type a real name, fly there, land ----------

type Hit = { name: string; x: number; z: number; kind: string; place?: Place };

function searchHits(q: string): Hit[] {
  if (!city3d || !q.trim()) return [];
  const needle = q.trim().toLowerCase();
  const mine: Hit[] = (Object.keys(city().places) as Place[]).map((p) => ({ name: city().places[p].name.replace(' · ', ': '), ...xz(p), kind: 'yours', place: p }));
  const all = [...mine, ...city3d.searchIndex()];
  const rank = (h: Hit) => (h.name.toLowerCase().startsWith(needle) ? 0 : 1) + (h.kind === 'yours' ? -2 : h.kind === 'landmark' ? 0 : h.kind === 'station' ? 0.5 : 1) + h.name.length / 200;
  const seen = new Set<string>();
  return all
    .filter((h) => h.name.toLowerCase().includes(needle) && !seen.has(h.name) && seen.add(h.name))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 7);
}

function landOn(h: Hit): void {
  const input = document.getElementById('search-input') as HTMLInputElement;
  input.value = '';
  input.blur();
  document.getElementById('search-results')!.replaceChildren();
  const note = document.getElementById('search-note')!;
  city3d!.flyTo(h.x, h.z).then(() => {
    if (h.place && stage2 === 'free' && !showingResult) {
      holdCamera = true;
      chooseTarget(h.place);
      return;
    }
    note.textContent = h.place ? `📍 ${h.name}` : `📍 ${h.name}. Your places are the signposts; tap one to go there.`;
    note.hidden = false;
    setTimeout(() => (note.hidden = true), 5000);
  });
}

function setupSearch(): void {
  const input = document.getElementById('search-input') as HTMLInputElement;
  const list = document.getElementById('search-results')!;
  let hits: Hit[] = [];
  input.addEventListener('input', () => {
    hits = searchHits(input.value);
    list.replaceChildren(
      ...hits.map((h) => {
        const li = el('li');
        const b = el('button', '', 'hit');
        b.append(el('span', h.kind === 'yours' ? PLACE_EMOJI[h.place!] : h.kind === 'station' ? '🚇' : h.kind === 'street' ? '🛣️' : '📍'), el('span', h.name), el('small', h.kind === 'yours' ? 'your place' : h.kind));
        b.onclick = () => landOn(h);
        li.append(b);
        return li;
      }),
    );
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && hits[0]) landOn(hits[0]);
    if (e.key === 'Escape') {
      input.value = '';
      list.replaceChildren();
      input.blur();
    }
  });
}
setupSearch();

/** UI-only day state: where you stand, how many trips you've made, what the sheet is showing. */
let at: Place = 'home';
let trips = 0;
let dayTurn = -1;
let target: Place | null = null;
let stage2: 'free' | 'pick' | 'moving' | 'arrived' = 'free';
let toast = '';
/** Places where you've already met someone today (one moment per place per day). */
let metToday = new Set<Place>();
/** You walked off on your own (tap or keys): stay where you are instead of snapping back to a place. */
let roaming = false;

/** After a walk: if you're at one of your places, you've arrived there; otherwise keep exploring. */
function arriveNear(): void {
  if (!city3d || stage2 !== 'free') return render();
  const me = city3d.meAt;
  const card = currentCard(content, state);
  let best: Place | null = null, d = 60;
  for (const p of Object.keys(city().places) as Place[]) {
    const q = xz(p);
    const dd = Math.hypot(q.x - 26 - me.x, q.z + 14 - me.z);
    if (dd < d) [best, d] = [p, dd];
  }
  if (best && (trips < 3 || best === card.place)) {
    roaming = false;
    at = best;
    target = null;
    stage2 = 'arrived';
  }
  render();
}
let momentDone: { text: string; fx: string } | null = null;
const TIME = ['🌅 Morning', '☀️ Afternoon', '🌙 Evening'];

function place(p: Place): string {
  return city().places[p].name.split(' · ')[1] ?? city().places[p].name;
}

function focusPlace(p: Place, threads: Thread[] = [], season = state.turn, event: Place | null = null, wide = false): void {
  load3d();
  if (use3d()) return scene3d(p, event ?? (showingResult ? null : currentCard(content, state).place));
  document.body.classList.remove('mode-3d');
  const c = city().places[p];
  setWeather(season);
  // Wider while you're choosing where to go, closer for a scene.
  setWorld(cityWorld(city(), p, season, [], threads, event), c.x * 10, c.y * 10, narrow() ? (wide ? 1.05 : 1.35) : wide ? 1 : 1.15, narrow() ? 0.26 : 0.36);
  placeMe(p, 0);
}

/** You, on the map. Moves along the streets: across first, then up or down. */
function placeMe(p: Place, seconds: number, emoji = '🧑'): void {
  let me = document.getElementById('me');
  if (!me) {
    me = el('div', '', 'me');
    me.id = 'me';
  }
  if (me.parentElement !== world) world.append(me);
  me.textContent = emoji;
  const c = city().places[p];
  const half = seconds / 2;
  me.style.transition = seconds ? `left ${half}s ease-in-out, top ${half}s ease-in-out ${half}s` : 'none';
  me.style.left = `${c.x * 10}px`;
  me.style.top = `${c.y * 10}px`;
}

function startDay(): void {
  if (dayTurn === state.turn) return;
  dayTurn = state.turn;
  roaming = false;
  // You've just landed in year 1; every other season starts at home.
  at = state.turn === 0 ? 'airport' : 'home';
  trips = 0;
  target = null;
  stage2 = 'free';
  metToday = new Set();
  // Year 1: step off the plane straight into the landing.
  if (state.turn === 0 && currentCard(content, state).place === at) stage2 = 'arrived';
}

/** The arrival animation plays once per life, on the first day in a 3D city. */
let introFor = -1;

function renderLife(): void {
  startDay();
  if (use3d() && state.turn === 0 && stage2 === 'free' && introFor !== state.seed && !localStorage.getItem(`newcomer.intro.${state.seed}`)) {
    introFor = state.seed;
    document.body.classList.add('mode-3d');
    app.replaceChildren();
    hud.style.visibility = 'hidden';
    document.body.classList.add('intro');
    city3d!.setSeason(0);
    city3d!.setSigns([]);
    city3d!.intro(xz('airport').x, xz('airport').z).then(() => {
      localStorage.setItem(`newcomer.intro.${state.seed}`, '1');
      hud.style.visibility = '';
      document.body.classList.remove('intro');
      render();
    });
    return;
  }
  const card = currentCard(content, state);
  document.body.dataset.tod = String(Math.min(trips, 2));
  if (showingResult && state.last) return renderResult();
  if (stage2 === 'arrived' && at === card.place) return renderEvent(card);
  focusPlace(stage2 === 'pick' && target ? target : at, [], state.turn, card.place, stage2 === 'free');
  if (stage2 === 'pick' && target) return renderTrip(target, card);
  if (stage2 === 'arrived') return renderPlace(card);
  renderWhere(card);
}

/** "Where to?" The map is the menu; the buttons are the same places for keyboard and screen readers. */
function renderWhere(card: Card): void {
  const sec = sheet('bubble where');
  const late = trips >= 3;
  sec.append(el('p', `${TIME[Math.min(trips, 2)]} · ${SEASONS[state.turn % 4]}, year ${Math.floor(state.turn / 4) + 1}`, 'kicker'));
  if (toast) sec.append(el('p', toast, 'toast'));
  toast = '';
  sec.append(heading(late ? 'One thing left today' : 'Where to?'));
  // The season's event, named, with one tap to it (or to start it, if you're already there).
  const ev = el('button', '', 'event-call');
  ev.append(el('b', '❗'), el('span', `${fill(card.title)} · ${place(card.place)}`), el('em', at === card.place && !roaming ? 'Start ▶' : 'Go ▶'));
  ev.onclick = () => chooseTarget(card.place);
  sec.append(ev);
  sec.append(el('p', late ? `It's late: the ❗ is all that's left today.` : `This ends the season. 👤 = someone to meet first. Tap the map or use WASD to walk around.`, 'hint'));
  const grid = el('div', '', 'places');
  (Object.keys(city().places) as Place[]).forEach((p, i) => {
    const isEvent = p === card.place;
    const b = el('button', '', `place-btn${isEvent ? ' event' : ''}${p === at && !roaming ? ' here' : ''}`);
    const meet = !isEvent && !metToday.has(p) && !!momentAt(content, state, p);
    b.append(el('span', PLACE_EMOJI[p]), el('span', place(p)), ...(isEvent ? [el('b', '!')] : meet ? [el('b', '👤', 'meet')] : []));
    const go = () => chooseTarget(p);
    b.disabled = late && !isEvent;
    b.onclick = go;
    if (!b.disabled) keys[i] = go;
    grid.append(b);
  });
  sec.append(grid);
  show(sec);
}

function chooseTarget(p: Place): void {
  if (stage2 !== 'free') return;
  const card = currentCard(content, state);
  if (trips >= 3 && p !== card.place) return;
  if (p === at && !roaming) {
    stage2 = 'arrived';
    return render();
  }
  target = p;
  stage2 = 'pick';
  render();
}

function renderTrip(to: Place, card: Card): void {
  const sec = sheet('bubble');
  sec.append(el('p', `${PLACE_EMOJI[to]} ${city().places[to].name}${to === card.place ? ' · ❗' : ''}`, 'kicker'), heading(`Go to ${place(to)}`));
  const row = el('div', '', 'trips');
  tripsTo(content, state).forEach((t, i) => {
    const b = button(t.ok ? `${t.label}${t.cost ? ` · $${t.cost}` : ' · free'}` : `${t.label} · ${t.why}`, () => travel(to, t.mode, t.cost, t.seconds), t.ok ? i + 1 : undefined, 'choice trip');
    b.disabled = !t.ok;
    row.append(b);
  });
  sec.append(row, button('Back', () => ((stage2 = 'free'), (target = null), render()), 4, 'choice ghost'));
  show(sec);
}

function travel(to: Place, mode: Mode, cost: number, seconds: number): void {
  stage2 = 'moving';
  app.replaceChildren();
  state = { ...state, money: state.money - cost };
  renderHud();
  const quick = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const s = quick ? 0 : seconds;
  if (use3d()) {
    city3d!.freeRoam = false;
    city3d!.travel(xz(to).x, xz(to).z, quick ? 0.3 : seconds * 1.6).then(() => {
      roaming = false;
      at = to;
      target = null;
      stage2 = 'arrived';
      render();
    });
    return;
  }
  setWorld(cityWorld(city(), to, state.turn, [], [], currentCard(content, state).place), city().places[to].x * 10, city().places[to].y * 10, narrow() ? 1.35 : 1.15, narrow() ? 0.26 : 0.36);
  placeMe(at, 0, { walk: '🚶', transit: '🚇', car: '🚗' }[mode]);
  requestAnimationFrame(() => requestAnimationFrame(() => placeMe(to, s, { walk: '🚶', transit: '🚇', car: '🚗' }[mode])));
  setTimeout(() => {
    at = to;
    target = null;
    stage2 = 'arrived';
    render();
  }, s * 1000 + 150);
}

const fxText = (fx: Activity['effects']) =>
  Object.entries(fx).filter(([, v]) => v).map(([k, v]) => (k === 'money' ? `${v! > 0 ? '+' : '−'}$${Math.abs(v!)}` : `${BAR_EMOJI[k as Bar]}${v! > 0 ? '▲' : '▼'}`)).join(' ');

/** Someone is here and asks you something. Answering uses up one of the day's trips. */
function renderMoment(m: Moment): void {
  if (use3d()) {
    const g = guestSpot(at);
    city3d!.showGuest(g.x, g.z, m.who ? { ...LOOKS[m.who.look % LOOKS.length]!, figure: m.who.figure, outfit: m.who.outfit } : null);
    anchor = { x: g.x + 22, y: city3d!.inRoom ? 30 : 46, z: g.z + 12 };
  }
  const sec = sheet('bubble speech moment');
  sec.append(el('p', m.who ? `👤 ${m.who.name} · ${fill(m.who.role)}` : `${PLACE_EMOJI[at]} ${place(at)}`, 'kicker'));
  const why = m.because ? state.flags[m.because] : undefined;
  if (why) sec.append(el('p', `↺ ${when(why.turn)}: you chose “${why.label}”. It mattered.`, 'because'));
  sec.append(el('p', fill(m.text), 'body'));
  m.choices.forEach((ch, i) => {
    sec.append(button(fill(ch.label), () => {
      state = doMoment(state, m, i);
      trips++;
      metToday.add(at);
      momentDone = { text: fill(ch.result), fx: fxText(ch.effects) };
      save(state);
      render();
    }, i + 1));
  });
  show(sec);
}

function renderMomentDone(): void {
  const sec = sheet('bubble speech moment');
  sec.append(el('p', momentDone!.text, 'result'));
  if (momentDone!.fx) sec.append(el('p', momentDone!.fx, 'fx'));
  sec.append(button('Continue ▶', () => {
    momentDone = null;
    city3d?.showGuest(0, 0, null);
    // Inside, the conversation's over but you're still here: look around the room.
    stage2 = city3d?.inRoom && trips < 3 ? 'arrived' : 'free';
    render();
  }, 1, 'cta'));
  show(sec);
}

/** You're somewhere that isn't today's event: maybe someone to meet, else a lock (visa rules) and a couple of things to do. */
function renderPlace(card: Card): void {
  if (momentDone) return renderMomentDone();
  const m = metToday.has(at) ? null : momentAt(content, state, at);
  if (m) return renderMoment(m);
  const sec = sheet('bubble');
  sec.append(el('p', `${PLACE_EMOJI[at]} ${city().places[at].name}`, 'kicker'), heading(place(at)));
  if (toast) sec.append(el('p', toast, 'toast'));
  toast = '';
  if (city3d?.inRoom) sec.append(el('p', 'Tap something in the room to use it, or pick below.', 'hint'));
  const lock = lockAt(content, state, at);
  if (lock) {
    sec.append(el('p', lock.text, 'lock'));
    if (lock.fact) sec.append(factBox(lock.fact));
  }
  const acts = activitiesAt(content, state, at);
  acts.forEach((a, i) => sec.append(button(`${a.emoji} ${a.label}`, () => runActivity(a), i + 1)));
  sec.append(button('🚪 Leave', leavePlace, acts.length + 1, 'choice ghost'));
  show(sec);
}

/** The season's event, as a speech bubble where it happens. Answering it ends the season. */
function renderEvent(card: Card): void {
  const rv = revealFor(state, card);
  focusPlace(card.place, rv ? [{ from: rv.fromPlace, to: rv.atPlace }] : []);
  if (use3d()) {
    const g = guestSpot(card.place);
    anchor = { x: g.x + 22, y: city3d!.inRoom ? 30 : 46, z: g.z + 12 };
  }
  const sec = sheet('bubble speech');
  if (rewound) sec.append(el('p', `↺ ${rewound}`, 'toast'));
  rewound = '';
  sec.append(el('p', `${PLACE_EMOJI[card.place]} ${city().places[card.place].name}`, 'kicker'), heading(fill(card.title)));
  if (rv) sec.append(revealBox(rv));
  sec.append(el('p', fill(card.text), 'body'));
  choicesFor(content, state, card).forEach(({ choice, index }, i) => {
    sec.append(button(fill(choice.label), () => {
      before = state;
      snaps[String(state.turn)] = state;
      saveSnaps(snaps);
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
  if (use3d()) {
    const g = guestSpot(card.place);
    anchor = { x: g.x + 22, y: city3d!.inRoom ? 30 : 46, z: g.z + 12 };
  }
  const sec = sheet('bubble speech');
  sec.append(el('p', `You chose: ${last.choice}`, 'kicker'));
  for (const r of last.reveals.filter((x) => x.flag !== card.reveal?.flag)) sec.append(revealBox(r));
  sec.append(el('p', fill(last.text), 'result'));
  const d = deltas();
  if (d) sec.append(d);
  if (last.fact) sec.append(factBox(last.fact));
  sec.append(button(`Next: ${SEASONS[state.turn % 4]} ▶`, () => ((showingResult = false), render()), 1, 'cta'));
  show(sec);
}

/** Go back to a saved moment. Everything before it stays; everything after is unwritten again. */
function rewind(snap: GameState, toOffer: boolean, turn: number): void {
  for (const k of Object.keys(snaps)) if (k !== 'offer' && (toOffer || Number(k) > turn)) delete snaps[k];
  saveSnaps(snaps);
  state = snap;
  showingResult = false;
  before = null;
  dayTurn = -1;
  if (toOffer) {
    drawn = true;
    offerStep = 'degree';
    selectedOffer = null;
    rewound = 'Back to your offer letters. Same family. Everything after this is unwritten.';
  } else {
    // Stand where the choice happened, ready to choose again.
    startDay();
    at = currentCard(content, state).place;
    stage2 = 'arrived';
    rewound = `Back to ${when(turn)}. Everything before this is the same; everything after is unwritten.`;
  }
  render();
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
    // The chance to make a difference: go back to that exact moment and choose again.
    const snap = it.fromOffer ? snaps.offer : snaps[String(it.fromTurn)];
    if (snap) {
      const back = el('button', it.fromOffer ? '↺ Go back to your offer letters and choose differently' : `↺ Go back to ${when(it.fromTurn)} and choose differently`, 'rewind');
      back.onclick = () => rewind(snap, it.fromOffer, it.fromTurn);
      li.append(back);
    }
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
  if (e.metaKey || e.ctrlKey || e.altKey || livesActive()) return;
  if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return; // typing in search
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
let downAt: { x: number; y: number } | null = null;
stage.addEventListener('pointerdown', (e) => (downAt = { x: e.clientX, y: e.clientY }), true);
const release = (e: PointerEvent) => {
  // A tap (not a drag) on a place on the city map picks it as where to go.
  if (e.type === 'pointerup' && downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 8 && state.phase === 'life' && camera !== 'fit') {
    const [wx, wy] = toWorld(e.clientX, e.clientY);
    let best: Place | null = null;
    let dist = 70;
    for (const [id, p] of Object.entries(city().places) as [Place, { x: number; y: number }][]) {
      const d = Math.hypot(p.x * 10 - wx, p.y * 10 - wy);
      if (d < dist) [best, dist] = [id, d];
    }
    if (best && !showingResult) chooseTarget(best);
  }
  downAt = null;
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

// Two lives in progress (or #lives: straight into a fresh pair, for screenshots): pick up where you left off.
const lives = location.hash === '#lives' ? split(acceptOffer(content, chooseDegree({ ...fresh(), background: 'middle', money: 6000 }, 'ms'), 'ms-atlanta')) : loadLives();
if (lives) startLives(lives, { fresh: location.hash === '#lives', onNewGame: newRun });
else render();
