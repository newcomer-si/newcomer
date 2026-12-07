import { content } from './engine/content';
import { SEASONS, type Fact } from './engine/types';
import {
  actionsAt,
  by,
  cityOf,
  doAction,
  endDay,
  fmt,
  hasJob,
  join,
  NEEDS,
  openShop,
  pathOf,
  paths,
  perf,
  placeGeo,
  placeName,
  placeOf,
  personAt,
  meet,
  choicesOf,
  switchLife,
  goalOf,
  setupCost,
  lifeDone,
  level,
  levelUps,
  bagOf,
  progress,
  sideQuests,
  SKILL_NAME,
  type Person,
  placesOf,
  quit,
  rules,
  rungCheck,
  setPrice,
  SKILLS,
  strip,
  title,
  tripsFor,
  travel as travelTo,
  sleep as sleepEngine,
  clock,
  DAYS,
  type Mode,
  week,
  weekNet,
  type ActionView,
  type Country,
  type Need,
  type PlaceId,
  type Twins,
} from './engine/life';
import type { City3D, World } from './three/city3d';
import { LOOKS, loadMe, toLook } from './ui/looks';

/**
 * Two lives on one screen: the split, a day in each city, the phone's Careers app, the rest of the
 * season on routine, and at the end, the two lives side by side. The engine is src/engine/life.ts.
 */

const KEY = 'newcomer.lives.v2';
export function loadLives(): Twins | null {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Twins | null;
    return t && t.v === 2 && t.us && t.cn ? t : null;
  } catch {
    return null;
  }
}
export const clearLives = () => localStorage.removeItem(KEY);

const FLAG: Record<Country, string> = { us: '🇺🇸', cn: '🇨🇳' };
/** A place's emoji in the life you're playing. */
const pe = (p: PlaceId) => placeOf(here(), p).emoji;
const NEED_EMOJI: Record<Need, string> = { energy: '⚡', hunger: '🍜', social: '🫶' };
/** 🌅 before noon, ☀️ afternoon, 🌙 from 6 p.m. */
const timeOfDay = (h: number) => (h < 12 ? 0 : h < 18 ? 1 : 2);
const now = () => `${['🌅', '☀️', '🌙'][timeOfDay(here().hour)]} ${DAYS[here().day]} ${clock(here().hour)}`;
/** Nothing left fits in the day. */
const late = () => here().hour >= rules.dayEnd - 1;

type Screen =
  | { k: 'split' }
  | { k: 'where' }
  | { k: 'trip'; to: PlaceId }
  | { k: 'moving' }
  | { k: 'at' }
  | { k: 'price' }
  | { k: 'season'; c: Country; lines: [string, number][]; perf: number; owedNow: number; paid: boolean }
  | { k: 'end' };

let t!: Twins;
let screen: Screen = { k: 'split' };
let keys: (() => void)[] = [];
let toast: { text: string; fx: string } | null = null;
let fact: Fact | null = null;
let onNewGame: () => void = () => {};
let active = false;

const app = () => document.getElementById('app')!;
const hud = () => document.getElementById('hud')!;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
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

const friends = (n: number) => `${n} friend${n === 1 ? '' : 's'}`;
const pill = (text: string, cls = '') => el('span', text, `pill ${cls}`);
const when = (c: Country = t.side) => `${SEASONS[t[c].turn % 4]}, year ${Math.floor(t[c].turn / 4) + 1}`;
const here = () => t[t.side];
const cityName = (c: Country) => cityOf(t[c]).name;
const short = (p: PlaceId) => placeName(here(), p).split(' · ')[0]!;

function save(): void {
  localStorage.setItem(KEY, JSON.stringify(t));
}

/** Hand the screen over to the two lives. */
export function startLives(twins: Twins, opts: { fresh: boolean; onNewGame: () => void }): void {
  t = twins;
  onNewGame = opts.onNewGame;
  active = true;
  document.body.classList.add('lives');
  screen = t.done ? { k: 'end' } : opts.fresh ? { k: 'split' } : { k: 'where' };
  save();
  render();
}

export const livesActive = () => active;

function sheet(cls = ''): HTMLElement {
  return el('section', '', `sheet ${cls}`);
}

function show(sec: HTMLElement): void {
  const credits = document.getElementById('credits')!;
  const restart = el('button', 'New game', 'link');
  restart.onclick = () => {
    if (t.done || confirm('Start over with a new family and new offers?')) newGame();
  };
  const osm = el('a', 'Map © OpenStreetMap contributors');
  osm.href = 'https://www.openstreetmap.org/copyright';
  osm.target = '_blank';
  credits.replaceChildren(`A game, not legal advice · Rules as of ${content.meta.rulesAsOf} · Money is game numbers · `, restart, ' · ', osm);
  credits.hidden = false;
  app().replaceChildren(sec);
  sec.querySelector('h1')?.focus({ preventScroll: true });
}

function newGame(): void {
  active = false;
  clearLives();
  for (const c of ['us', 'cn'] as Country[]) {
    scenes[c]?.dispose();
    delete scenes[c];
  }
  document.body.classList.remove('lives', 'mode-3d');
  document.getElementById('phone')?.remove();
  onNewGame();
}

// ---------- The comparison strip ----------

function renderHud(): void {
  const row = el('div', '', 'twins');
  for (const c of ['us', 'cn'] as Country[]) {
    const s = strip(t, c);
    const card = el('div', '', `twin${c === t.side && screen.k !== 'end' ? ' on' : ''}`);
    card.append(el('strong', `${FLAG[c]} ${cityName(c)}`));
    const m = el('span', `💵 ${s.money}`);
    if (s.owed) m.append(el('em', ` · owes ${s.owed}`));
    card.append(m, el('span', s.job, 'job'), el('span', `🫶 ${friends(s.friends)} · 🏮 family ${s.family}`));
    if (s.visa) card.append(el('span', s.visa, 'visa'));
    card.append(el('span', lifeDone(t[c]) ? '✓ Year one lived' : `📅 ${when(c)} · ${DAYS[t[c].day]!.slice(0, 3)} ${clock(t[c].hour)}`, 'when'));
    // Tap the other life's card to switch to it.
    if (c !== t.side && canSwitch()) {
      card.classList.add('other');
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
      card.title = `Switch to the you in ${cityName(c)}`;
      card.onclick = doSwitch;
    }
    row.append(card);
  }
  const bar = el('div', '', 'hud-bars');
  bar.append(pill('Newcomer', 'brand'));
  const goal = goalOf(here());
  if (goal && !t.done && screen.k !== 'split') {
    const g = el('button', `📜 ${goal.text}`, 'pill goal');
    g.title = 'Open the quest log';
    g.onclick = openQuests;
    bar.append(g);
  }
  if (screen.k !== 'end' && screen.k !== 'split') {
    for (const n of NEEDS) {
      const v = here().needs[n];
      const m = el('span', '', 'pill meter');
      m.setAttribute('role', 'img');
      m.setAttribute('aria-label', `${n}: ${v < 25 ? 'low' : v < 60 ? 'okay' : 'good'}`);
      const track = el('i');
      const fill = el('b', '', v < 25 ? 'low' : '');
      fill.style.width = `${v}%`;
      track.append(fill);
      m.append(el('span', NEED_EMOJI[n]), el('span', n, 'meter-label'), track);
      bar.append(m);
    }
    const quests = el('button', '📜 Quests', 'pill phone-btn rpg-btn');
    quests.onclick = openQuests;
    const me = el('button', '🎒 Me', 'pill phone-btn rpg-btn');
    me.onclick = openMe;
    const phone = el('button', '📱 Careers', 'pill phone-btn');
    phone.onclick = openPhone;
    bar.append(quests, me, phone);
    if (canSwitch()) {
      const sw = el('button', `⇄ ${t.side === 'us' ? '🇨🇳 Shanghai' : `🇺🇸 ${cityName('us')}`}`, 'pill phone-btn switch-btn');
      sw.title = 'Switch to your other life. This one waits where you left it.';
      sw.onclick = doSwitch;
      bar.append(sw);
    }
  }
  hud().replaceChildren(row, bar);
}

/** You can switch lives between things, not mid-walk or mid-conversation. */
const canSwitch = () => ['where', 'at', 'season'].includes(screen.k) && !lifeDone(t[t.side === 'us' ? 'cn' : 'us']);

function doSwitch(): void {
  if (!canSwitch()) return;
  document.getElementById('phone')?.remove();
  t = switchLife(t);
  const o = t[t.side];
  const last = o.log[o.log.length - 1];
  toast = { text: `⇄ Back in ${cityName(t.side)}. ${DAYS[o.day]}, ${clock(o.hour)}, ${when()}.${last ? ` Last season: ${last.won ? '🎯 goal met' : 'goal missed'}.` : ''}`, fx: '' };
  go({ k: o.at === 'home' && o.hour === rules.dayStart ? 'where' : 'at' });
}

// ---------- 3D: one paper city per life ----------

const worlds = import.meta.glob<World>('../content/world/*.json', { import: 'default' });
const scenes: Partial<Record<Country, City3D>> = {};
const loading: Partial<Record<Country, boolean>> = {};
const webgl = (() => {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
})();
const origins: Partial<Record<Country, [number, number]>> = {};

function xz(c: Country, p: PlaceId): { x: number; z: number } {
  const [lat0, lon0] = origins[c]!;
  const [lat, lon] = placeGeo(t[c], p);
  return { x: (lon - lon0) * Math.cos((lat0 * Math.PI) / 180) * 111320, z: (lat0 - lat) * 110540 };
}

/** The city for this life, built once; null while it loads (the sheet still works). */
function scene(c: Country): City3D | null {
  if (scenes[c]) return scenes[c]!;
  const id = cityOf(t[c]).world;
  const load = worlds[`../content/world/${id}.json`];
  if (!webgl || !load || loading[c]) return null;
  loading[c] = true;
  void Promise.all([load(), import('./three/city3d')]).then(([w, mod]) => {
    loading[c] = false;
    if (!active) return;
    origins[c] = w.origin;
    const host = el('div', '', 'city-host');
    document.getElementById('stage3d')!.append(host);
    const s = new mod.City3D(host, w);
    s.setMeLook(toLook(loadMe()));
    s.onSign = (pid) => (t.side === c ? chooseTarget(pid as PlaceId) : undefined);
    // Walk anywhere: tap the street or use WASD. Walk up to a place's sign to go in.
    const arriveNear = () => {
      if (t.side !== c || screen.k !== 'where') return;
      const me = s.meAt;
      let best: PlaceId | null = null, d = 70;
      for (const p of placesOf(t[c])) {
        const q = xz(c, p);
        const dd = Math.hypot(q.x - 26 - me.x, q.z + 14 - me.z);
        if (dd < d) [best, d] = [p, dd];
      }
      if (!best || best === t[c].at) return;
      const walk = tripsFor(t, best).find((x) => x.mode === 'walk')!;
      if (!walk.ok) return;
      t = travelTo(t, best, 'walk');
      toast = { text: `🚶 You walked to ${short(best)}. It's ${clock(here().hour)}.`, fx: '' };
      go({ k: 'at' });
    };
    s.onGround = (x, z) => {
      if (t.side !== c || screen.k !== 'where') return;
      void s.walkTo(x, z).then(arriveNear);
    };
    s.onStop = arriveNear;
    s.onProp = (prop) => {
      if (t.side !== c || screen.k !== 'at') return;
      if (prop === 'door') return leave();
      const v = actionsAt(t, t[c].at).find((x) => x.action.prop === prop && x.ok);
      if (v) run(v);
    };
    s.placeMe(xz(c, t[c].at).x, xz(c, t[c].at).z);
    s.focus(xz(c, t[c].at).x, xz(c, t[c].at).z, 900);
    scenes[c] = s;
    if (c !== t.side) s.pause();
    render();
  });
  return null;
}

function stage(): void {
  const c = t.side;
  // Warm up the other city in the background, so switching lives is instant.
  scene(c === 'us' ? 'cn' : 'us');
  const s = scene(c);
  for (const o of ['us', 'cn'] as Country[]) if (o !== c) scenes[o]?.pause();
  if (!s) {
    document.body.classList.remove('mode-3d');
    return;
  }
  if (!document.body.classList.contains('mode-3d') || s !== current) {
    s.resume();
    current = s;
  }
  document.body.classList.add('mode-3d');
  const l = here();
  s.setSeason(l.turn % 4);
  s.setTimeOfDay(timeOfDay(l.hour));
  s.setSigns(placesOf(l).map((p, i) => ({ id: p, label: short(p), emoji: pe(p), ...xz(c, p), key: i + 1, event: !!personAt(t, p) })));
  s.freeRoam = screen.k === 'where';
  if (screen.k === 'at') {
    const tags = actionsAt(t, t[c].at).filter((v) => v.ok && v.action.prop).map((v) => ({ prop: v.action.prop!, text: `${v.action.emoji} ${v.label}` }));
    s.enterRoom(placeOf(l, t[c].at).room, tags);
    return;
  }
  if (screen.k === 'moving' || screen.k === 'price') return;
  s.leaveRoom();
}
let current: City3D | null = null;

// ---------- Screens ----------

function render(): void {
  if (!active) return;
  keys = [];
  save();
  renderHud();
  if (screen.k === 'split') return renderSplit();
  if (screen.k === 'end') return renderEnd();
  stage();
  if (screen.k === 'season') return renderSeason(screen);
  if (screen.k === 'where') return renderWhere();
  if (screen.k === 'trip') return renderTrip(screen.to);
  if (screen.k === 'at') return renderAt();
  if (screen.k === 'price') return renderPrice();
  app().replaceChildren();
}

/** The morning after the offer letters: a paper folds, and there are two of you. */
function renderSplit(): void {
  document.body.classList.remove('mode-3d');
  const sec = sheet('split');
  const fold = el('div', '', 'fold');
  const half = (c: Country, text: string) => {
    const h = el('div', '', `half ${c}`);
    h.append(el('span', FLAG[c], 'big-emoji'), el('strong', cityName(c)), el('small', text));
    return h;
  };
  fold.append(half('us', 'F-1 student'), el('span', '✈️', 'plane'), half('cn', 'stays in China'));
  sec.append(el('p', 'The morning after the offer letters', 'kicker'), el('h1', 'There are two of you now'), fold);
  sec.append(el('p', `One of you flies to ${cityName('us')} on a student visa. The other stays in China and starts in Shanghai. Same family, same degree, same morning.`, 'body'));
  sec.append(el('p', 'Each season you live a week, hour by hour: eat, sleep, see people, work, study. Each life has its own goal each season. In the US, the visa clock; in Shanghai, family and the exam. Switch between the two of you any time with ⇄. Watch them pull apart.', 'hint'));
  sec.querySelector('h1')!.tabIndex = -1;
  sec.append(button(`Start in ${cityName('us')} ▶`, () => go({ k: 'where' }), 1, 'cta'));
  sec.append(button('Start in Shanghai ▶', () => ((t = switchLife(t)), go({ k: 'where' })), 2, 'cta'));
  show(sec);
}

function go(s: Screen): void {
  screen = s;
  render();
}

function heading(text: string): HTMLHeadingElement {
  const h = el('h1', text);
  h.tabIndex = -1;
  return h;
}

function renderToast(sec: HTMLElement): void {
  if (toast) {
    sec.append(el('p', `${toast.text}${toast.fx ? `  ${toast.fx}` : ''}`, 'toast'));
    if (fact) sec.append(factBox(fact));
  }
  toast = null;
  fact = null;
}

function renderWhere(): void {
  const l = here();
  const isLate = late();
  const sec = sheet('bubble where-lives');
  sec.append(el('p', `${FLAG[t.side]} ${cityName(t.side)} · ${now()} · ${when()}`, 'kicker'));
  renderToast(sec);
  sec.append(heading(isLate ? 'It’s late' : 'Where to?'));
  if (!isLate) {
    const grid = el('div', '', 'places');
    placesOf(l).forEach((p, i) => {
      const b = el('button', '', `place-btn${p === here().at ? ' here' : ''}`);
      b.append(el('span', pe(p)), el('span', short(p)));
      // Someone's waiting there: the same ❗ that floats over the sign in the city.
      if (personAt(t, p)) {
        b.classList.add('event');
        b.append(el('b', '❗'));
      }
      const go2 = () => chooseTarget(p);
      b.onclick = go2;
      keys[i] = go2;
      grid.append(b);
    });
    sec.append(grid);
  }
  const n = placesOf(l).length + 1;
  const last = l.day + 1 >= rules.daysPerWeek;
  const bed = last ? '😴 Sleep: the week is done' : '😴 Go home and sleep';
  sec.append(button(isLate ? `${bed} ▶` : bed, goToBed, isLate ? 1 : n, isLate ? 'cta' : 'choice ghost'));
  show(sec);
}

function chooseTarget(p: PlaceId): void {
  if (screen.k !== 'where' || late()) return;
  if (p === here().at) return go({ k: 'at' });
  go({ k: 'trip', to: p });
}

function renderTrip(to: PlaceId): void {
  const sec = sheet('bubble');
  sec.append(el('p', `${pe(to)} ${placeName(here(), to)}`, 'kicker'), heading(`Go to ${short(to)}`));
  const c = t.side;
  sec.append(el('p', `It's ${now()}.`, 'hint'));
  tripsFor(t, to).forEach((x, i) => {
    const mins = Math.round(x.hours * 60);
    const b = button(`${x.label} · ${mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60 ? `${mins % 60} min` : ''}` : `${mins} min`} · ${x.cost ? fmt(c, x.cost) : 'free'}${x.ok ? '' : ` · ${x.why}`}`, () => travel(to, x.mode, x.seconds), x.ok ? i + 1 : undefined);
    b.disabled = !x.ok;
    sec.append(b);
  });
  sec.append(button('Back', () => go({ k: 'where' }), 4, 'choice ghost'));
  show(sec);
}

function travel(to: PlaceId, mode: Mode, seconds: number): void {
  const c = t.side;
  t = travelTo(t, to, mode);
  const s = scenes[c];
  screen = { k: 'moving' };
  render();
  const arrive = () => {
    // A long ride can leave the camera behind on a slow phone: look at where you got off.
    s?.focus(xz(c, to).x, xz(c, to).z);
    go({ k: 'at' });
  };
  if (!s || matchMedia('(prefers-reduced-motion: reduce)').matches) return arrive();
  s.freeRoam = false;
  // Always set off from the street, never from inside the last room.
  s.leaveRoom();
  void s.travel(xz(c, to).x, xz(c, to).z, seconds * 1.6).then(arrive);
}

/** Someone is here and wants something. They talk first. */
function renderPerson(x: Person): void {
  const c = t.side;
  const s = scenes[c];
  const g = s?.inRoom ? s.roomGuest() : null;
  if (s && g) s.showGuest(g.x - 22, g.z - 12, { ...LOOKS[x.who.look % LOOKS.length]!, figure: x.who.figure ?? 0, outfit: x.who.outfit ?? 0 });
  const sec = sheet('dialogue');
  const look = LOOKS[x.who.look % LOOKS.length]!;
  const face = el('div', '', 'portrait');
  face.style.setProperty('--skin', look.skin);
  face.style.setProperty('--hair', look.hair);
  face.style.setProperty('--shirt', look.shirt);
  face.classList.toggle('fem', x.who.figure === 1);
  face.append(el('i', '', 'hair'), el('i', '', 'head'), el('i', '', 'body'));
  const plate = el('div', '', 'nameplate');
  plate.append(el('strong', x.who.name), el('span', x.who.role));
  const head = el('div', '', 'dialogue-head');
  head.append(face, plate);
  sec.append(head);
  if (x.because) sec.append(el('p', '↺ This goes back to something you chose earlier.', 'because'));
  const line = el('p', '', 'body line');
  sec.append(line);
  typewrite(line, x.text);
  choicesOf(t, x).forEach(({ ch, i }, k) => {
    sec.append(button(ch.label, () => {
      const before = t;
      const r = meet(t, x.id, i);
      t = r.t;
      toast = { text: `💬 ${r.text}`, fx: fxOf(before, t, r.money) };
      fact = r.fact ?? null;
      s?.showGuest(0, 0, null);
      questDone = `${x.who.name}`;
      go(late() ? { k: 'where' } : { k: 'at' });
    }, k + 1));
  });
  show(sec);
}

function renderAt(): void {
  const l = here();
  const p = here().at;
  const who = personAt(t, p);
  if (who) return renderPerson(who);
  const sec = sheet('bubble');
  sec.append(el('p', `${pe(p)} ${placeName(l, p)} · ${now()}`, 'kicker'), heading(short(p)));
  renderToast(sec);
  const views = actionsAt(t, p);
  if (scenes[t.side]?.inRoom) sec.append(el('p', 'Tap something in the room, or pick below.', 'hint'));
  let k = 1;
  for (const v of views) {
    const b = button(`${v.action.emoji} ${v.label}${v.ok ? cost(v) : ` · ${v.why}`}`, () => run(v), v.ok ? k++ : undefined);
    b.disabled = !v.ok;
    sec.append(b);
    if (!v.ok && v.fact) sec.append(factBox(v.fact));
  }
  if (p === 'office' || p === 'hospital') {
    const hint = careerHint(p);
    if (hint) sec.append(el('p', hint, 'hint'));
  }
  sec.append(button('🚪 Leave', leave, k, 'choice ghost'));
  if (here().hour >= 18) sec.append(button('😴 Head home and sleep', goToBed, k + 1, 'choice ghost'));
  show(sec);
}

/** A nudge toward the Careers app when there's nothing for you here yet. */
function careerHint(p: PlaceId): string | null {
  const id = p === 'office' ? 'swe' : 'doctor';
  if (hasJob(here(), id)) return null;
  return p === 'hospital' ? 'Start the doctor path in 📱 Careers to shadow here.' : null;
}

function cost(v: ActionView): string {
  const m = by(v.action.money, t.side) ?? 0;
  return m < 0 ? ` · ${fmt(t.side, -m)}` : '';
}

const fxOf = (before: Twins, after: Twins, money: number) => {
  const c = before.side;
  const out: string[] = [];
  if (money) out.push(`${money > 0 ? '+' : '−'}${fmt(c, Math.abs(money))}`);
  for (const n of NEEDS) {
    const d = after[c].needs[n] - before[c].needs[n];
    if (Math.abs(d) >= 5) out.push(`${NEED_EMOJI[n]}${d > 0 ? '▲' : '▼'}`);
  }
  for (const s of SKILLS) {
    const d = after[c].skill[s] - before[c].skill[s];
    if (d > 0) out.push(`${s} +${d}`);
  }
  if (after[c].friends > before[c].friends) out.push('a new friend');
  const fam = after[c].family - before[c].family;
  if (fam) out.push(`🏮${fam > 0 ? '▲' : '▼'}`);
  for (const u of levelUps(before[c], after[c])) out.push(`⬆️ ${SKILL_NAME[u.skill]} Lv ${u.lv}!`);
  return out.join(' · ');
};

function run(v: ActionView): void {
  if (v.action.shop === 'price') return go({ k: 'price' });
  const go2 = () => {
    const before = t;
    const r = doAction(t, v.action.id);
    t = r.t;
    toast = { text: `${v.action.emoji} ${r.text}`, fx: fxOf(before, t, r.money) };
    fact = r.fact ?? null;
    screen = late() ? { k: 'where' } : { k: 'at' };
    render();
  };
  const s = scenes[t.side];
  if (s?.inRoom && v.action.prop) {
    app().replaceChildren();
    void s.walkToProp(v.action.prop).then(go2);
  } else go2();
}

function leave(): void {
  const s = scenes[t.side];
  if (s?.inRoom) {
    app().replaceChildren();
    void s.walkToProp('door').then(() => go({ k: 'where' }));
  } else go({ k: 'where' });
}

function renderPrice(): void {
  const l = here();
  const city = cityOf(l);
  const sec = sheet('bubble');
  sec.append(el('p', `🧋 Your shop · now ${fmt(t.side, l.shop!.price)} a cup`, 'kicker'), heading('Set the price'));
  sec.append(el('p', 'Cheaper brings more people in. Dearer earns more on each cup. Each cup costs you about ' + fmt(t.side, city.tea.cupCost) + ' to make.', 'hint'));
  city.tea.prices.forEach((p, i) => {
    sec.append(button(`${fmt(t.side, p)}${p === l.shop!.price ? ' (now)' : ''}`, () => {
      t = setPrice(t, p);
      toast = { text: `💲 New price: ${fmt(t.side, p)} a cup.`, fx: '' };
      go({ k: 'at' });
    }, i + 1));
  });
  sec.append(button('Back', () => go({ k: 'at' }), city.tea.prices.length + 1, 'choice ghost'));
  show(sec);
}

/** Bed. Tomorrow starts at 7; after Sunday the rest of the season runs on routine. */
function goToBed(): void {
  const c = t.side;
  const l = here();
  if (l.day + 1 < rules.daysPerWeek) {
    const slept = Math.round(24 + rules.dayStart - Math.max(l.hour, 20));
    t = sleepEngine(t);
    toast = { text: `😴 ${slept} hours of sleep. It's ${DAYS[here().day]}.`, fx: '' };
    scenes[c]?.placeMe(xz(c, 'home').x, xz(c, 'home').z);
    scenes[c]?.focus(xz(c, 'home').x, xz(c, 'home').z);
    return go({ k: 'where' });
  }
  const w = week(t, c);
  const weeks = rules.weeksPerSeason;
  const rest = weeks - 1;
  const lines: [string, number][] = [[c === 'us' ? 'Family, loan, or stipend (your I-20 money)' : 'From your parents', w.allowance * weeks]];
  for (const j of w.jobs) if (j.pay) lines.push([j.title, j.pay * rest]);
  if (here().shop) lines.push(['Your shop, after rent and staff', w.shop * rest]);
  lines.push([c === 'us' ? 'Rent' : 'Dorm', -w.rent * weeks], ['Food', -w.food * rest]);
  const owed = here().owed;
  const p = perf(here().needs);
  t = endDay(t);
  screen = { k: 'season', c, lines, perf: p, owedNow: t[c].owed - owed, paid: w.jobs.length > 0 || !!t[c].shop };
  scenes[c]?.placeMe(xz(c, 'home').x, xz(c, 'home').z);
  scenes[c]?.focus(xz(c, 'home').x, xz(c, 'home').z);
  render();
}

function renderSeason(s: Extract<Screen, { k: 'season' }>): void {
  const c = s.c;
  const lastTurn = t[c].log[t[c].log.length - 1]!.turn;
  const sec = sheet('bubble');
  const log = t[c].log[t[c].log.length - 1]!;
  sec.append(el('p', `${FLAG[c]} ${cityName(c)} · the end of ${SEASONS[lastTurn % 4]}`, 'kicker'), heading(log.won ? '🎯 Goal met' : 'Goal missed'));
  if (log.goal) sec.append(el('p', `“${log.goal}”: ${log.note}`, log.won ? 'toast' : 'lock'));
  sec.append(el('p', `${rules.weeksPerSeason - 1} more weeks like the one you just lived. In ${currency(c)}:`, 'hint'));
  const list = el('ul', '', 'ledger');
  for (const [label, n] of s.lines) {
    const li = el('li');
    li.append(el('span', label), el('b', `${n >= 0 ? '+' : '−'}${fmt(c, Math.abs(n))}`, n >= 0 ? 'up' : 'down'));
    list.append(li);
  }
  sec.append(list);
  if (s.perf < 1 && s.paid) sec.append(el('p', `You ended the day running on empty, so the season's pay was ${Math.round((1 - s.perf) * 100)}% lower. Eat, sleep, see people.`, 'lock'));
  if (s.owedNow > 0) sec.append(el('p', `The money ran out. Your parents covered ${fmt(c, s.owedNow)}. They didn't mention it. You noticed.`, 'lock'));
  sec.append(el('p', `Now: ${fmt(c, t[c].money)}${weekNet(week(t, c)) < 0 ? ' · spending more than comes in' : ''}`, 'result'));
  if (t.done) sec.append(button('See both lives side by side ▶', () => go({ k: 'end' }), 1, 'cta'));
  else {
    const o: Country = t.side === 'us' ? 'cn' : 'us';
    if (t.side !== c) sec.append(el('p', `This life has lived its year. On to the other you.`, 'hint'));
    sec.append(button(`${t.side === c ? 'Keep going' : 'Go'}: ${when()} in ${cityName(t.side)} ▶`, () => go({ k: 'where' }), 1, 'cta'));
    if (!lifeDone(t[o]) && t.side === c) sec.append(button(`⇄ Switch to ${cityName(o)} (${when(o)})`, doSwitch, 2, 'choice'));
  }
  show(sec);
}

const currency = (c: Country) => (c === 'us' ? 'dollars' : 'yuan');

/** Dialogue text that types itself out, like an RPG. Tap to skip; reduced motion shows it at once. */
let typing = 0;
function typewrite(p: HTMLElement, text: string): void {
  window.clearInterval(typing);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return void (p.textContent = text);
  let i = 0;
  p.textContent = '';
  p.onclick = () => ((i = text.length), (p.textContent = text));
  typing = window.setInterval(() => {
    i += 2;
    p.textContent = text.slice(0, i);
    if (i >= text.length) window.clearInterval(typing);
  }, 18);
}

/** The person you just talked to, for the quest log's "done" line. */
let questDone = '';

function panel(title: string, kicker: string): HTMLElement {
  document.getElementById('phone')?.remove();
  const box = el('div', '', 'phone rpg-panel');
  box.id = 'phone';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', title);
  const close = el('button', '✕', 'phone-close');
  close.setAttribute('aria-label', 'Close');
  close.onclick = () => box.remove();
  box.append(close, el('p', kicker, 'kicker'), heading(title));
  document.body.append(box);
  return box;
}

/** 📜 The quest log: this season's main quest with a checklist, and who's waiting for you. */
function openQuests(): void {
  const l = here();
  const box = panel('Quest log', `📜 ${FLAG[t.side]} ${cityName(t.side)} · ${when()}`);
  const goal = goalOf(l);
  if (goal) {
    const main = el('div', '', 'quest main');
    main.append(el('strong', `⭐ Main quest: ${goal.text}`), el('p', `Ends Sunday night. ${7 - l.day} day${7 - l.day === 1 ? '' : 's'} left this season.`, 'hint'));
    const ul = el('ul', '', 'checklist');
    for (const p of progress(l, goal.check)) ul.append(el('li', `${p.done ? '✅' : '⬜'} ${p.text}`, p.done ? 'done' : ''));
    main.append(ul);
    box.append(main);
  }
  const side = sideQuests(l);
  box.append(el('h2', 'Side quests'));
  if (!side.length) box.append(el('p', 'Nobody new is waiting right now. People turn up as the seasons pass.', 'hint'));
  for (const q of side.slice(0, 8)) {
    const row = el('div', '', `quest${q.followUp ? ' follow' : ''}`);
    row.append(el('strong', `❗ ${q.who}`), el('span', ` at ${pe(q.at)} ${short(q.at)}${q.followUp ? ' · ↺ about something you chose' : ''}`));
    box.append(row);
  }
  if (l.log.length) {
    box.append(el('h2', 'Finished'));
    for (const x of l.log) box.append(el('p', `${x.won ? '⭐' : '✗'} ${SEASONS[x.turn % 4]}: ${x.goal}`, x.won ? 'ok' : 'hint'));
  }
  if (questDone) box.append(el('p', `Last talked to: ${questDone}`, 'hint'));
}

/** 🎒 You: levels with XP bars, the bag, and your ties. */
function openMe(): void {
  const l = here();
  const c = t.side;
  const box = panel('You', `🎒 ${FLAG[c]} ${cityName(c)} · ${when()}`);
  const sheetEl = el('div', '', 'stats');
  for (const k of (c === 'cn' ? ['code', 'med', 'biz', 'exam'] : ['code', 'med', 'biz']) as (keyof typeof SKILL_NAME)[]) {
    const lv = level(l.skill[k]);
    const row = el('div', '', 'stat');
    const bar = el('i');
    const fill = el('b');
    fill.style.width = `${(lv.xp / lv.next) * 100}%`;
    bar.append(fill);
    row.append(el('strong', `${SKILL_NAME[k]}`), el('span', `Lv ${lv.lv}`, 'lv'), bar, el('small', `${lv.xp}/${lv.next} XP`));
    sheetEl.append(row);
  }
  box.append(sheetEl);
  box.append(el('p', `🫶 ${friends(l.friends)} · 🏮 family ${l.family} · 💵 ${fmt(c, l.money)}`, 'hint'));
  box.append(el('h2', 'Bag'));
  const bag = el('div', '', 'bag');
  for (const it of bagOf(l)) {
    const cell = el('div', '', 'item');
    cell.append(el('span', it.emoji, 'item-emoji'), el('strong', it.name), el('small', it.text));
    bag.append(cell);
  }
  box.append(bag);
}

// ---------- The phone: Careers ----------

function openPhone(): void {
  document.getElementById('phone')?.remove();
  if (screen.k === 'season' || screen.k === 'end' || screen.k === 'split') return;
  const c = t.side;
  const l = here();
  const box = el('div', '', 'phone');
  box.id = 'phone';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Careers');
  const close = el('button', '✕', 'phone-close');
  close.setAttribute('aria-label', 'Close');
  close.onclick = () => box.remove();
  box.append(close, el('p', `📱 Careers · ${FLAG[c]} ${cityName(c)}`, 'kicker'), heading('Be anyone'));
  box.append(el('p', `Skills: 💻 code ${l.skill.code} · 🩺 med ${l.skill.med} · 🧋 business ${l.skill.biz}${c === 'cn' ? ` · 📝 考研 prep ${l.skill.exam}` : ''}`, 'hint'));
  const refresh = () => {
    box.remove();
    render();
    openPhone();
  };
  for (const p of paths) {
    if (p.country && p.country !== c) continue;
    const card = el('div', '', 'career');
    card.append(el('strong', `${p.emoji} ${p.name}`), el('p', p.blurb));
    card.append(el('p', p.rungs.map((r) => title(c, r)).join(' → '), 'ladder'));
    const mine = hasJob(l, p.id);
    const chk = rungCheck(t, c, p.id);
    if (mine) {
      card.classList.add('mine');
      const j = l.jobs.find((x) => x.path === p.id)!;
      card.append(el('p', `✓ You're: ${title(c, p.rungs[j.rung]!)}`, 'ok'));
      const next = rungCheck(t, c, p.id, j.rung + 1);
      if (p.rungs[j.rung + 1]) card.append(el('p', `Next: ${title(c, p.rungs[j.rung + 1]!)} · ${next.why}`, 'hint'));
      const f = by(p.fact, c);
      if (f && p.id === 'doctor') card.append(factBox(rules.facts[f]!));
      card.append(button(p.id === 'tea' ? 'Close the shop' : 'Quit', () => {
        if (p.id === 'tea' && !confirm('Close your shop? The setup money is gone.')) return;
        t = quit(t, p.id);
        refresh();
      }, undefined, 'choice ghost'));
    } else if (!chk.ok) {
      card.append(el('p', `🔒 ${chk.why}`, chk.visa ? 'lock' : 'hint'));
      if (chk.visa && chk.fact) card.append(factBox(chk.fact));
    } else if (p.id === 'tea') {
      for (const s of cityOf(l).spots) {
        const can = l.money >= setupCost(l, s);
        const b = button(`Open: ${s.name} · ${fmt(c, setupCost(l, s))} to set up${setupCost(l, s) < s.setup ? ' (with Lin Xiao)' : ''} · rent ${fmt(c, s.rent)}/week · about ${s.traffic} cups a day`, () => {
          t = openShop(t, s.id);
          toast = { text: `🧋 Your shop is open: ${s.name}. It's on the map.`, fx: `−${fmt(c, setupCost(l, s))}` };
          box.remove();
          go({ k: 'where' });
        });
        b.disabled = !can;
        card.append(b);
      }
      if (cityOf(l).spots.every((s) => l.money < setupCost(l, s))) card.append(el('p', `You have ${fmt(c, l.money)}. Save up, or come back when you've earned it.`, 'hint'));
    } else if (p.rungs[0]!.interview) {
      card.append(el('p', `✅ You can apply. Go to the ${pe(p.place)} ${short(p.place)} and interview.`, 'ok'));
    } else {
      card.append(button(`Start: ${title(c, p.rungs[0]!)}`, () => {
        t = join(t, p.id);
        toast = { text: `${p.emoji} You're now: ${title(c, p.rungs[0]!)}. Go to the ${short(p.place)} to work it.`, fx: '' };
        refresh();
      }));
      const f = by(p.fact, c);
      if (f && c === 'us') card.append(factBox(rules.facts[f]!));
    }
    box.append(card);
  }
  box.append(el('p', 'More paths come in the next build: finance, research, design, and the civil service exam in China.', 'hint'));
  document.body.append(box);
}

// ---------- The end of the year: two passport pages ----------

function renderEnd(): void {
  document.body.classList.remove('mode-3d');
  for (const c of ['us', 'cn'] as Country[]) scenes[c]?.pause();
  const sec = sheet('recap lives-end');
  sec.append(el('p', `One year, two ways · ${content.backgrounds.find((b) => b.id === t.background)!.label} family`, 'kicker'), heading('Which life would you choose?'));
  const pages = el('div', '', 'pages');
  for (const c of ['us', 'cn'] as Country[]) {
    const s = strip(t, c);
    const l = t[c];
    const page = el('div', '', `page ${c}${t.pick === c ? ' picked' : ''}`);
    page.append(el('strong', `${FLAG[c]} ${cityName(c)}`, 'page-head'));
    page.append(el('p', s.job, 'job'));
    const ul = el('ul');
    const won = l.log.filter((x) => x.won).length;
    for (const line of [`🎯 ${won} of ${l.log.length} season goals`, `💵 ${s.money}${s.owed ? ` · parents covered ${s.owed}` : ''}`, `🏠 ${s.home}`, `🫶 ${friends(s.friends)}`, `🏮 family ${s.family}`, `💻 ${l.skill.code} · 🩺 ${l.skill.med} · 🧋 ${l.skill.biz}${c === 'cn' ? ` · 📝 ${l.skill.exam}` : ''}`, ...(s.visa ? [s.visa] : [])]) ul.append(el('li', line));
    for (const x of l.log) ul.append(el('li', `${x.won ? '✓' : '✗'} ${SEASONS[x.turn % 4]}: ${x.goal}`, x.won ? 'won' : 'missed'));
    page.append(ul);
    if (!t.pick) page.append(button(`This one: ${cityName(c)}`, () => ((t = { ...t, pick: c }), render()), c === 'us' ? 1 : 2, 'cta'));
    else if (t.pick === c) page.append(el('p', '✓ Your choice', 'ok'));
    pages.append(page);
  }
  sec.append(pages);
  if (t.pick) {
    sec.append(el('p', `You'd choose ${cityName(t.pick)}. That's year one. The next build plays all ten years, with the big moments on both sides: the visa lottery and the green card, the graduate exam and buying an apartment.`, 'body'));
    sec.append(button('Play again: new family, new offers', newGame, 1, 'cta'));
  }
  show(sec);
}

document.addEventListener('keydown', (e) => {
  if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
  if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
  if (e.key === 'Escape') document.getElementById('phone')?.remove();
  const n = Number(e.key);
  if (n >= 1 && n <= keys.length && keys[n - 1] && !document.getElementById('phone')) {
    e.preventDefault();
    e.stopImmediatePropagation();
    keys[n - 1]!();
  }
}, true);
