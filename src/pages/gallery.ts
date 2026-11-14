import '../styles/site.css';
import '../styles/gallery.css';
import { CASES, ETSY_SHOP, PRODUCTS, coloursOf, swatchFill, photoUrl, type Product } from '../data/products';
import { bayHtml, wallHtml, caseHtml } from './gallery-markup';
import { trackEtsyClick } from '../lib/submit';
import { initBackNav } from '../lib/nav';
import { pageReady } from '../lib/transition';

// Hallway geometry (px of depth). Cases stand in pairs, one bay (760px) apart; with 12 items this is
// CAMS = [START, 400, 1160, 1920, 2680, 3440, 4200, 4580] and an end wall at 5080. The design started at 0;
// START brings the first view closer to the first pair of cases (START_NARROW is the phone equivalent).
const START = 250, START_NARROW = 220;
const CASE_ANGLE = 35;
// Cases are filled from PRODUCTS in order; the rest are "Coming soon...".
const N = CASES, PAIRS = Math.ceil(N / 2);
const LAST_PAIR_Z = 700 + 760 * (PAIRS - 1);
const END_Z = LAST_PAIR_Z + 580;
const CAMS = [START, ...Array.from({ length: PAIRS }, (_, k) => 400 + 760 * k), LAST_PAIR_Z + 80];
const pad = (n: number) => (n < 10 ? '0' : '') + n;
const item = (i: number): Product | null => PRODUCTS[i] ?? null;
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

type State = { step: number; hideCam: number; sel: number | null; lastSel: number | null; scale: number; narrow: boolean };
const state: State = { step: 0, hideCam: 0, sel: null, lastSel: null, scale: 1, narrow: false };

const main = $('main'), stage = $('[data-stage]'), world = $('[data-world]'), end = $('[data-end]');
const endShade = $('[data-end-shade]'), focus = $('[data-focus]'), panel = $('[data-panel]');
const fwdBtn = $('[data-fwd]'), backBtn = $('[data-walk-back]');

// ---- Build the hall ----
const bays: { parts: HTMLElement[]; shades: HTMLElement[]; zc: number }[] = [];
for (let i = PAIRS; i >= -1; i--) {
  const zc = -(700 + 760 * i);
  const tpl = document.createElement('template');
  tpl.innerHTML = bayHtml(zc) + wallHtml(`translate3d(-650px,-70px,${zc}px) rotateY(90deg)`) + wallHtml(`translate3d(650px,-70px,${zc}px) rotateY(-90deg)`);
  bays.push({ parts: [...tpl.content.querySelectorAll<HTMLElement>('[data-part]')], shades: [...tpl.content.querySelectorAll<HTMLElement>('[data-shade]')], zc });
  world.insertBefore(tpl.content, end);
}
end.style.transform = `translate3d(0px,-70px,${-END_Z}px)`;
$('[data-p="total"]').textContent = pad(N);

const cases: HTMLElement[] = [];
{
  const tpl = document.createElement('template');
  tpl.innerHTML = Array.from({ length: N }, (_, i) => caseHtml(item(i), i, pad(i + 1), i % 2 === 0, photoUrl(item(i)?.image))).reverse().join('');
  tpl.content.querySelectorAll<HTMLElement>('[data-case]').forEach(el => (cases[+el.dataset.case!] = el));
  world.append(tpl.content);
}

const caseList = $('[data-case-list]');
Array.from({ length: N }, (_, i) => item(i)).forEach((p, i) => {
  const li = document.createElement('li'), b = document.createElement('button');
  b.type = 'button';
  b.textContent = `Case ${pad(i + 1)}: ${p ? `${p.name}, ${p.price}` : 'Coming soon'}`;
  b.addEventListener('click', () => open(i));
  li.append(b);
  caseList.append(li);
});

// ---- Camera ----
function cams(narrow: boolean) {
  if (!narrow) return CAMS.map(z => ({ x: 0, z }));
  return [{ x: 0, z: START_NARROW }, ...Array.from({ length: N }, (_, i) => ({ x: i % 2 === 0 ? -460 : 460, z: 280 + 760 * Math.floor(i / 2) })), { x: 0, z: CAMS[CAMS.length - 1] }];
}
function caseGeo(i: number, narrow: boolean) {
  const ang = narrow ? 12 : CASE_ANGLE, left = i % 2 === 0;
  return { left, x: left ? -460 : 460, z: -(700 + 760 * Math.floor(i / 2)), a: left ? ang : -ang };
}
// A camera pose is the world's transform: rotateY(a) translate3d(x, y, z). eq is how far down the hall it
// stands (used to hide what is behind it).
type Pose = { a: number; x: number; y: number; z: number };
const K = ['a', 'x', 'y', 'z'] as const;
const tfOf = (p: Pose) => `rotateY(${p.a.toFixed(3)}deg) translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,${p.z.toFixed(1)}px)`;
const eqOf = (p: Pose) => 1000 + p.z - 1000 * Math.cos(p.a * Math.PI / 180);
function view(st: State): Pose {
  const narrow = st.narrow;
  if (st.sel != null) {
    const g = caseGeo(st.sel, narrow), D = narrow ? 720 : 480, sx = narrow ? 0 : -250, sy = narrow ? -170 : 0;
    const vx = sx * D / 1000, vy = -54 + sy * D / 1000, vz = 1000 - D, r = g.a * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r);
    const cx = g.x - (vx * c + vz * sn), cy = -34 - vy, cz = g.z - (-vx * sn + vz * c);
    return { a: -g.a, x: -cx, y: -cy, z: -cz };
  }
  const C = cams(narrow), p = C[Math.min(st.step, C.length - 1)];
  return { a: 0, x: -p.x, y: 0, z: p.z };
}

// Only write a style when its value changes: each step re-renders the whole hall, and rewriting unchanged
// styles still makes the browser recheck every plane.
const last = new WeakMap<HTMLElement, Record<string, string>>();
function put(el: HTMLElement, prop: 'display' | 'opacity' | 'transform', v: string) {
  let m = last.get(el);
  if (!m) last.set(el, (m = {}));
  if (m[prop] === v) return;
  m[prop] = v;
  el.style[prop] = v;
}

const shade = (d: number) => (Math.max(0, Math.min(1, (d - 700) / 4400)) * 0.5).toFixed(3);

function render() {
  const { narrow, hideCam: hc, step } = state, cam = eqOf(view(state)), isOpen = state.sel != null;
  stage.style.transform = `scale(${state.scale})`;
  for (const b of bays) {
    const disp = b.zc - 380 + hc > 950 ? 'none' : 'block', sh = shade(-b.zc - cam);
    b.parts.forEach(p => put(p, 'display', disp));
    b.shades.forEach(s => put(s, 'opacity', sh));
  }
  cases.forEach((el, i) => {
    const g = caseGeo(i, narrow);
    put(el, 'transform', `translate3d(${g.x}px,330px,${g.z}px) rotateY(${g.a}deg)`);
    put(el, 'display', g.z + hc > 700 ? 'none' : 'block');
  });
  put(endShade, 'opacity', shade(END_Z - cam));

  const last = cams(narrow).length - 1;
  backBtn.setAttribute('aria-disabled', String(step === 0));
  fwdBtn.setAttribute('aria-disabled', String(step === last));
  main.classList.toggle('is-narrow', narrow);
  main.classList.toggle('is-open', isOpen);
  const fx = 800 + (narrow ? 0 : -250), fy = 396 + (narrow ? -170 : 0), rx = narrow ? 300 : 420, ry = narrow ? 380 : 540;
  focus.style.background = `radial-gradient(ellipse ${rx}px ${ry}px at ${fx}px ${fy}px,rgba(7,9,14,0) 50%,rgba(7,9,14,.4) 100%)`; // close-up darkening (halved from .8)
  panel.setAttribute('aria-hidden', String(!isOpen));
  panel.inert = !isOpen;
}

// ---- Close-up menu ----
const shop = $('[data-shop]'), soon = $('[data-soon]'), swatches = $('[data-swatches]'), colourName = $('[data-colour-name]');
const etsy = $<HTMLAnchorElement>('[data-etsy]'), mailto = $<HTMLAnchorElement>('[data-p-mailto]');

function fillPanel(i: number) {
  const p = item(i);
  const set = (k: string, v: string) => ($(`[data-p="${k}"]`).textContent = v);
  set('num', pad(i + 1));
  set('name', p ? p.name : 'Coming soon...');
  set('desc', p ? p.desc : 'Description: TBD');
  set('price', p ? p.price : 'TBD');
  set('origin', p?.origin ?? '');
  $('[data-p-origin]').hidden = !p?.origin;
  shop.hidden = !p; soon.hidden = !!p;
  mailto.href = 'mailto:mikes3dmodels@gmail.com?subject=' + encodeURIComponent(p ? `Question about the ${p.name}` : `Gallery case ${pad(i + 1)}`);
  etsy.href = p ? p.etsy : ETSY_SHOP;
  panel.scrollTop = 0;
  if (!p) return;

  const cs = coloursOf(p);
  $('[data-colours]').hidden = !cs.length;
  colourName.textContent = '';
  swatches.innerHTML = cs.map(c => `<li class="g-swatch-opt" title="${c.name}" data-name="${c.name}"><span class="g-swatch" style="background:${swatchFill(c)}"></span><span class="sr-only">${c.name}${c.hex.length > 1 ? ' (mixed)' : ''}</span></li>`).join('');
}
// Hovering a swatch shows its name, Amazon-style (display only; colours are picked on Etsy).
swatches.addEventListener('mouseover', e => {
  const n = (e.target as Element).closest<HTMLElement>('[data-name]')?.dataset.name;
  if (n) colourName.textContent = `: ${n}`;
});
swatches.addEventListener('mouseleave', () => (colourName.textContent = ''));
// Count the click (product + case only), then let the link open Etsy as normal. Empty cases link to the shop.
etsy.addEventListener('click', () => {
  if (state.sel == null) return;
  trackEtsyClick(item(state.sel)?.name ?? 'Etsy shop (from an empty case)', pad(state.sel + 1));
});

// Parts behind the camera are hidden (display:none) to keep the hall light. hideCam must never be ahead of
// the camera, so a move lowers it at once; it is raised only once the camera has stopped. One bay behind
// the camera stays shown, so a single step back never has to un-hide (and paint) anything mid-walk.
const BEHIND = 760;
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)');

// The camera glides with a cubic Hermite curve: it leaves at the speed it already has and arrives at rest.
// Each click used to restart a CSS transition from a standstill, so pressing quickly made the camera
// crawl and then rush. The curve is sampled into keyframes and played with the Web Animations API, so it
// still runs on the GPU.
const WALK_MS = 1100, RUSH_MS = 800, SAMPLES = 24;
let glide: { from: Pose; vel: Pose; to: Pose; ms: number; anim: Animation } | null = null;
const hermite = (g: { from: Pose; vel: Pose; to: Pose; ms: number }, s: number) => {
  const s2 = s * s, s3 = s2 * s, h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = 3 * s2 - 2 * s3;
  const d00 = 6 * s2 - 6 * s, d10 = 3 * s2 - 4 * s + 1, d01 = 6 * s - 6 * s2;
  const pos = {} as Pose, vel = {} as Pose;
  for (const k of K) {
    pos[k] = h00 * g.from[k] + h10 * g.ms * g.vel[k] + h01 * g.to[k];
    vel[k] = (d00 * g.from[k] + d10 * g.ms * g.vel[k] + d01 * g.to[k]) / g.ms;
  }
  return { pos, vel };
};
/** Where the camera is right now and how fast it is moving (px or deg per ms). */
function camNow() {
  const rest = { a: 0, x: 0, y: 0, z: 0 };
  if (!glide) return { pos: view(state), vel: rest, moving: false };
  const t = Number(glide.anim.currentTime ?? 0);
  if (t >= glide.ms || glide.anim.playState === 'finished') return { pos: glide.to, vel: rest, moving: false };
  return { ...hermite(glide, Math.max(0, t) / glide.ms), moving: true };
}
/** Glide the camera to `to`; returns the lowest eq along the way. */
function glideTo(to: Pose) {
  const now = camNow(), from = now.pos, ms = now.moving ? RUSH_MS : WALK_MS;
  world.style.transform = tfOf(to);
  const prev = glide?.anim;
  if (REDUCE.matches) { prev?.cancel(); glide = null; return Math.min(eqOf(from), eqOf(to)); }
  // Keep the carried speed from overshooting the new target (a cubic stays on its side of the target while
  // its start tangent is no more than 3x the distance); speed away from it, after a reversal, is halved.
  const vel = {} as Pose;
  for (const k of K) {
    const d = to[k] - from[k];
    // A press while already walking gets going at once: at least 1.5x the average speed of the new glide.
    const m = now.moving && now.vel[k] * d >= 0 ? Math.sign(d) * Math.max(Math.abs(now.vel[k] * ms), 1.5 * Math.abs(d)) : now.vel[k] * ms;
    vel[k] = (m * d > 0 ? Math.sign(m) * Math.min(Math.abs(m), 3 * Math.abs(d)) : m * 0.5) / ms;
  }
  const g = { from, vel, to, ms };
  let low = Infinity;
  const frames = Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const p = hermite(g, i / SAMPLES).pos;
    low = Math.min(low, eqOf(p));
    return { transform: tfOf(p) };
  });
  glide = { ...g, anim: world.animate(frames, { duration: ms, easing: 'linear' }) };
  prev?.cancel();
  return low;
}

let settle = 0;
function move(patch: Partial<State>) {
  clearTimeout(settle);
  Object.assign(state, patch);
  // Hide nothing the camera will pass on its way (its path can dip a little behind where it is now).
  state.hideCam = Math.min(state.hideCam, glideTo(view(state)));
  render();
  settle = window.setTimeout(() => { state.hideCam = eqOf(view(state)) - BEHIND; render(); }, 1200);
}
function go(step: number) {
  step = Math.max(0, Math.min(cams(state.narrow).length - 1, step));
  if (step === state.step || state.sel != null) return;
  move({ step });
}
let returnFocus: HTMLElement | null = null;
function open(i: number) {
  if (state.sel === i) return;
  returnFocus = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  fillPanel(i);
  move({ sel: i, lastSel: i, step: state.narrow ? i + 1 : Math.floor(i / 2) + 1 });
  // Focus the panel once it has faded in, so keyboard users land on its actions.
  setTimeout(() => {
    if (state.sel !== i) return;
    etsy.focus({ preventScroll: true });
  }, 720);
}
function close() {
  if (state.sel == null) return;
  move({ sel: null });
  returnFocus?.focus({ preventScroll: true });
  returnFocus = null;
}

// ---- Input ----
world.addEventListener('click', e => {
  const c = (e.target as Element).closest<HTMLElement>('[data-case]');
  if (c) { e.stopPropagation(); open(+c.dataset.case!); }
});
focus.addEventListener('click', close);
panel.querySelector('[data-close]')!.addEventListener('click', close);
fwdBtn.addEventListener('click', () => go(state.step + 1));
backBtn.addEventListener('click', () => go(state.step - 1));

window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && state.sel != null) return close();
  if (state.sel != null) return;
  if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); go(state.step + 1); }
  else if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); go(state.step - 1); }
});

// One step per scroll gesture. A trackpad flick (or a smooth-scrolling wheel) keeps sending shrinking
// "momentum" events for a second or two, which used to walk several cases at once. After a step, input is
// ignored until it pauses for 200ms, or, if it keeps coming, until the walk has played and a firm push
// (not a fading momentum tail) arrives.
let acc = 0, lastWheel = -1e9, armed = true, steppedAt = -1e9;
window.addEventListener('wheel', e => {
  if (state.sel != null) return;
  e.preventDefault();
  const now = e.timeStamp, dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1);
  if (now - lastWheel > 200) { armed = true; acc = 0; }
  lastWheel = now;
  if (!armed && now - steppedAt > 1100 && Math.abs(dy) >= 30) armed = true;
  if (!armed) return;
  acc += dy;
  if (Math.abs(acc) >= 40) { go(state.step + (acc < 0 ? 1 : -1)); acc = 0; armed = false; steppedAt = now; }
}, { passive: false });

// Touch: swipe up walks forward, swipe down steps back.
let touchY: number | null = null;
main.addEventListener('touchstart', e => {
  touchY = state.sel == null && !(e.target as Element).closest('button, a, [data-panel]') ? e.touches[0].clientY : null;
}, { passive: true });
main.addEventListener('touchend', e => {
  if (touchY == null) return;
  const dy = e.changedTouches[0].clientY - touchY;
  touchY = null;
  if (Math.abs(dy) >= 40) go(state.step + (dy < 0 ? 1 : -1));
}, { passive: true });

let placed = false;
function onResize() {
  const W = innerWidth, H = innerHeight, narrow = W < 700 && W < H;
  state.scale = Math.max(W / 1600, H / 900);
  if (narrow !== state.narrow || !placed) {
    placed = true;
    Object.assign(state, { narrow, step: 0, sel: null });
    glide?.anim.cancel(); glide = null;
    world.style.transform = tfOf(view(state));
    state.hideCam = eqOf(view(state)) - BEHIND;
  }
  render();
}
window.addEventListener('resize', onResize);
onResize();
pageReady();
initBackNav(() => { if (state.sel != null) { close(); return true; } return false; });
