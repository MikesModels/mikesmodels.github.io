// The Lab Blueprint walkthrough (index.html): one scroll-driven CSS 3D scene. Ported from the approved prototype in
// the design handoff; the numbers below are its experience spec.
//
//   Lab world: room W1800 × H1000 × D2000 px, origin at screen centre, floor y=+500, back wall z=-2000.
//   Camera: translateZ(P) rotateX(pitch) translateZ(-P) translate3d(-x,-y,-(z+1000-P)), P = clamp(380, .73·vw, 1000).
//   Scroll timeline, in viewport heights: entrance 120, lab dwell 110, fade to the gallery 70, gallery 55 per card,
//   fade to About 40.
//   Phones (coarse pointer and < 820 px, or < 700 px wide) use a paged mode: swipe or ↑ ↓ to step, About slides up.
//
// The three forms send to the forms server (worker/) through src/lib/submit.ts. Which fields each one sends, and
// their labels in Mike's email, come from src/data/form-specs.ts, so the email always mirrors the form.
import '../styles/lab-tokens.css';
import '../styles/lab.css';
import { FORMS, type FormType, type Review } from '../data/form-specs';
import { BUILT_IN, MIN_CARDS, CONTACT_EMAIL, type GalleryItem } from '../data/projects';
import approved from '../data/reviews.json';
import { sendForm, mountSpamCheck, trackEtsyClick } from '../lib/submit';
import { applySiteConfig, commissionsClosed, liveGallery } from '../lib/site-config';

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)] as T[];
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const pad2 = (n: number) => String(n).padStart(2, '0');
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toast(t: string) {
  const e = $('#toast');
  e.textContent = t; e.classList.add('on');
  clearTimeout(Number(e.dataset.t));
  e.dataset.t = String(setTimeout(() => e.classList.remove('on'), 4200));
}
const mailto = (subject: string, body = '') =>
  `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`;

// ---------------------------------------------------------------- gallery cards
// Starts with the built-in list, then shows HQ's (see "live gallery" at the end).
type Card = { p: GalleryItem | null; n: number };
/** One card per item, then "Coming soon" cards up to `least`. */
const cardsFor = (items: GalleryItem[], least: number): Card[] =>
  Array.from({ length: Math.max(items.length, least) }, (_, i) => ({ p: items[i] ?? null, n: i + 1 }));
let CARDS = cardsFor(BUILT_IN, MIN_CARDS), N = CARDS.length;
const PH = '<svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" opacity=".6" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="1"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/></svg>';

// ---------------------------------------------------------------- lab sequence
const M = (matchMedia('(pointer:coarse)').matches && Math.min(innerWidth, innerHeight) < 820) || innerWidth < 700;
if (M) document.body.classList.add('m');
let vs = 0; // paged mode: the virtual scroll position, in viewport heights

const lab = $('#lab'), world = $('#world'), stage = $('.stage');
const hero = $('#hero'), cue = $('#cue'), labui = $('#labui'), base = $('#base');
const exitFade = document.createElement('div');
exitFade.className = 'exitfade'; exitFade.setAttribute('aria-hidden', 'true'); stage.append(exitFade);
const gBot = $('.gui .bot'), gCount = $('#gCount'), hx = $('#hx'), bgc = $('#bgc');
let P = 1000, VH = innerHeight / 100, VW = innerWidth;
const SEG = { hero: 120, dwell: 110, down: 70, gal: N * 55, exit: 40 };
const T0 = SEG.hero, T1 = T0 + SEG.dwell, T2 = T1 + SEG.down;
let T3 = T2 + SEG.gal, TOT = T3 + SEG.exit;

function layoutLab() {
  VH = innerHeight / 100; VW = innerWidth;
  document.documentElement.style.setProperty('--stageH', VH * 100 + 'px');
  lab.style.height = (M ? 100 * VH : (TOT + 100) * VH) + 'px';
  $('#entrance').style.top = '0';
  $('#custom').style.top = (T0 + 30) * VH + 'px';
  $('#gallery').style.top = (T2 + 2) * VH + 'px';
  P = Math.max(380, Math.min(1000, VW * 0.73));
  $('.cam').style.perspective = P + 'px';
  $('.helix').style.perspective = P * 1.1 + 'px';
}
layoutLab();

{ // the lower lab's background: a ring of grid panels (a cylinder) and polar-grid discs above and below
  const Rc = 1500, n = 12; // 12 panels, 790 px wide, close the ring
  let h = '';
  for (let k = 0; k < n; k++) h += `<div class="cyl" style="transform:rotateY(${k * 360 / n}deg) translateZ(-${Rc}px)"></div>`;
  h += '<div class="disc" style="transform:translateY(520px) rotateX(90deg)"></div><div class="disc" style="transform:translateY(-760px) rotateX(90deg);opacity:.5"></div>';
  bgc.innerHTML = h;
}

// Each item is mounted on a spiral rail: the rail runs from this card to the next one, which sits 38° round and 230 px
// lower on a 760 px radius (the rail runs 40 px behind the cards). Numbers below are that geometry, worked out once.
const RAIL = { len: 569, yaw: -19.06, pitch: 23.84 };
const PHOTO_SPOTS = [[-300, -150, -110, 20], [150, -120, -150, -16], [-290, 110, -70, 12]]; // x, y, z, turn
const makeCards = (): HTMLElement[] => CARDS.map(({ p, n }, i) => {
  const item = document.createElement('div');
  item.className = 'gitem';
  const twist = document.createElement('div');
  twist.className = 'gtwist';
  const c = document.createElement('article');
  c.className = 'gcard strip' + (p ? '' : ' soon');
  c.tabIndex = -1;
  const img = p?.images[0];
  c.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><span class="lbl" style="color:inherit;opacity:.75">Project ${pad2(n)}</span><span class="lbl" style="color:var(--orange)">${esc(p ? p.category : 'Coming soon')}</span></div>`
    + `<div class="slot">${img ? `<img src="${esc(img)}" alt="${esc(p!.title)}" loading="lazy" decoding="async">` : `${PH}<span class="lbl">${p ? 'Photo coming soon' : 'Coming soon'}</span>`}</div>`
    + `<b>${esc(p ? p.title : 'Coming soon')}</b><span class="desc">${esc(p ? p.desc : 'Projects will be added here.')}</span>`;
  c.setAttribute('role', 'button');
  c.setAttribute('aria-label', p ? `Project ${n}: ${p.title}` : `Project ${n}: coming soon`);
  c.addEventListener('click', () => openPj(i));
  c.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPj(i); } });
  // thickness: a back panel and four edges, 16 px deep
  const edges = '<i class="gedge back"></i>'
    + '<i class="gedge" style="left:-160px;top:-200px;width:320px;height:16px;transform-origin:0 0;transform:rotateX(90deg)"></i>'
    + '<i class="gedge" style="left:-160px;top:200px;width:320px;height:16px;transform-origin:0 0;transform:rotateX(90deg);background:#8f9caf"></i>'
    + '<i class="gedge" style="left:-160px;top:-200px;width:16px;height:400px;transform-origin:0 0;transform:rotateY(90deg)"></i>'
    + '<i class="gedge" style="left:160px;top:-200px;width:16px;height:400px;transform-origin:0 0;transform:rotateY(90deg);background:#8f9caf"></i>';
  const photos = (p?.images ?? []).slice(1, 1 + PHOTO_SPOTS.length).map((u, k) => {
    const [x, y, z, t] = PHOTO_SPOTS[k];
    return `<div class="gphoto" style="left:${x}px;top:${y}px;transform:translateZ(${z}px) rotateY(${t}deg)"><img src="${esc(u)}" alt="" loading="lazy" decoding="async"></div>`;
  }).join('');
  twist.innerHTML = edges + photos;
  twist.append(c);
  // the mount: an arm from the card back to the rail, and the rail on to the next card
  const rail = i < CARDS.length - 1
    ? `<i class="grail" style="width:${RAIL.len}px;transform:translate3d(0,120px,-40px) rotateY(${RAIL.yaw}deg) rotateZ(${RAIL.pitch}deg)"></i>`
      + `<i class="grail v" style="width:${RAIL.len}px;transform:translate3d(0,120px,-40px) rotateY(${RAIL.yaw}deg) rotateZ(${RAIL.pitch}deg) rotateX(90deg)"></i>` : '';
  item.innerHTML = rail + '<i class="garm" style="width:12px;height:12px;transform:translateZ(-28px) rotateX(90deg) scaleY(2.4)"></i>';
  item.append(twist);
  return item;
});
let cards = makeCards();
hx.replaceChildren(...cards);

const K = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
type Cam = { pitch: number; x: number; y: number; z: number };
const cam: Cam = { pitch: 0, x: 0, y: 0, z: 0 };
let zoomed = false;
const setCam = (c: Cam) => {
  world.style.transform = `translateZ(${P}px) rotateX(${c.pitch}deg) translateZ(${-P}px) translate3d(${-c.x}px,${-c.y}px,${-(c.z + 1000 - P)}px)`;
};
const PITCH_UP = 58, PITCH_LVL = -32;
let sv = 0, galPos = 0, phase = 'entrance', aboutOpen = false;

function labUpd() {
  const s = M ? vs : (scrollY - lab.offsetTop) / VH;
  sv = s;
  const t1 = ease(K(s / T0)), t3 = K((s - T1) / SEG.down);
  if (!zoomed) {
    cam.pitch = lerp(PITCH_UP, PITCH_LVL, t1); cam.y = lerp(-60, -420, t1);
    cam.z = lerp(-1350, VW < 700 ? -820 : -600, t1) - t3 * 160; cam.x = 0; setCam(cam); // phones stand closer
  }
  const ho = 1 - ease(K(s / (T0 * 0.6))); // the footage fades into the lab
  hero.style.opacity = String(ho);
  hero.style.visibility = ho <= 0 ? 'hidden' : '';
  cue.style.opacity = String(1 - K(s / 20));
  labui.style.opacity = String(K((s - T0 * 0.75) / (T0 * 0.25)) * (1 - K(t3 * 3)));
  const live = s > T0 * 0.8 && t3 < 0.2;
  labui.classList.toggle('live', live);
  labui.style.visibility = Number(labui.style.opacity) > 0 ? '' : 'hidden';
  // the lab fades into the gallery, and the gallery into About
  base.style.opacity = String(ease(t3));
  world.style.visibility = t3 >= 0.999 ? 'hidden' : 'visible';
  base.style.visibility = t3 <= 0.001 ? 'hidden' : 'visible';
  exitFade.style.opacity = String(M ? 0 : ease(K((s - T3 + 10) / (SEG.exit + 10))));
  const gp = (s - T2) / 55;
  galPos = Math.max(0, Math.min(N - 1, Math.round(gp)));
  cards.forEach((c, i) => {
    const r = i - gp, ang = r * 38, y = r * 230, o = r < 0 ? K(1 + r / 1.6) : K(1 - (r - 1.2) / 1.6);
    const show = o > 0 && t3 >= 0.4;
    c.style.visibility = show ? 'visible' : 'hidden';
    if (!show) return; // off-screen cards cost nothing
    c.style.transform = `translateY(${y}px) rotateY(${-ang}deg) translateZ(-760px)`;
    (c.lastElementChild as HTMLElement).style.transform = `rotateY(${ang * 0.35}deg)`;
    c.style.setProperty('--o', o.toFixed(3));
    (c.querySelector('.gcard') as HTMLElement).tabIndex = i === galPos && t3 >= 1 ? 0 : -1;
  });
  hx.style.transform = 'translateZ(560px)';
  bgc.style.transform = `translateZ(560px) translateY(${gp * 40}px) rotateY(${-gp * 16}deg)`;
  gBot.style.opacity = gp > N - 0.6 ? '0' : '1';
  gCount.textContent = `${pad2(galPos + 1)} / ${pad2(N)}`;
  phase = s < T0 * 0.6 ? 'entrance' : s < T1 + SEG.down * 0.5 ? 'custom' : s < T3 + SEG.exit * 0.5 ? 'gallery' : 'about';
  if (!M && scrollY > lab.offsetTop + lab.offsetHeight - VH * 120) phase = 'about';
  if (M && aboutOpen) phase = 'about';
}

function jump(id: string) {
  if (M) {
    if (id === 'about') { openAbout(); return; }
    if (aboutOpen) closeAbout();
    tweenTo(id === 'custom' ? T0 + 30 : id === 'gallery' ? T2 : 0);
    return;
  }
  document.getElementById(id)?.scrollIntoView({ behavior: RM ? 'auto' : 'smooth' });
}
function scrollToS(sVh: number) {
  if (M) { tweenTo(sVh); return; }
  window.scrollTo({ top: lab.offsetTop + sVh * VH + 2, behavior: RM ? 'auto' : 'smooth' });
}
const gTo = (k: number) => scrollToS(T2 + Math.max(0, Math.min(N - 1, k)) * 55);
$('#gPrev').onclick = () => gTo(galPos - 1);
$('#gNext').onclick = () => (galPos >= N - 1 ? jump('about') : gTo(galPos + 1));

// ---------------------------------------------------------------- project detail
const pjModal = $('#pjModal'), pjCard = $('#pjCard');
let pjOpener: Element | null = null;
function openPj(i: number, img = 0) {
  const { p, n } = CARDS[i];
  if (!pjModal.classList.contains('on')) pjOpener = document.activeElement;
  const imgs = (p?.images ?? []).map(esc);
  const main = imgs[img]
    ? `<img src="${imgs[img]}" alt="${esc(p!.title)}${imgs.length > 1 ? `, photo ${img + 1} of ${imgs.length}` : ''}">`
    : `<span class="lbl">${p ? 'Photos coming soon' : 'Coming soon'}</span>`;
  const thumbs = imgs.length > 1
    ? `<div class="pj-thumbs">${imgs.map((u, k) => `<button type="button" data-img="${k}" aria-pressed="${k === img}" aria-label="Photo ${k + 1}"><img src="${u}" alt=""></button>`).join('')}</div>` : '';
  const acts = p
    ? (p.etsy ? `<a class="btn btn-p btn-sm push" href="${esc(p.etsy)}" target="_blank" rel="noopener" data-etsy>Buy on Etsy &#8599;</a>` : '')
      + `<a class="btn btn-sm ${p.etsy ? '' : 'btn-p push'}" href="${mailto(`Question about: ${p.title}`, `Hi Mike,\n\nI saw the ${p.title} on your site and I'm interested. `)}">Ask about this</a>`
      + `<a class="btn btn-sm" href="${mailto(`Something similar to: ${p.title}`, `Hi Mike,\n\nI'd like something similar to the ${p.title}. Here's what I have in mind: `)}">Want something similar?</a>`
    : `<a class="btn btn-p btn-sm push" href="#custom" data-close data-jump="custom">Start a custom project</a><a class="btn btn-sm" href="${mailto('Question from the gallery')}">Email Mike</a>`;
  pjCard.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><span class="lbl">Project ${pad2(n)} of ${pad2(N)}${p?.category ? ` &middot; ${esc(p.category)}` : ''}</span><button type="button" class="btn btn-g btn-sm" data-close>Close <span class="kbd">Esc</span></button></div>`
    + `<div class="pj-img">${main}</div>${thumbs}<h2 style="font-size:28px">${esc(p ? p.title : 'Coming soon')}</h2>`
    + `<p class="pj-text">${esc(p ? p.story || p.desc : 'Projects will be added here. Have something in mind? Start a custom project, or email me.')}</p>`
    + (p?.specs ? `<p class="lbl">${esc(p.specs)}</p>` : '')
    + (p?.etsy && p.price ? `<p class="lbl">${esc(p.price)} on Etsy</p>` : '')
    + `<div class="pj-acts"><button type="button" class="btn btn-sm" data-pn="-1" aria-label="Previous project">&larr; Prev</button><button type="button" class="btn btn-sm" data-pn="1" aria-label="Next project">Next &rarr;</button>${acts}</div>`;
  pjCard.dataset.i = String(i);
  pjModal.classList.add('on');
  pjModal.setAttribute('aria-label', p ? p.title : `Project ${n}`);
  $<HTMLElement>('[data-close]', pjCard).focus();
}
const closeModal = (m: HTMLElement, back?: Element | null) => {
  m.classList.remove('on');
  (back as HTMLElement | null)?.focus?.({ preventScroll: true });
};
pjModal.addEventListener('click', e => {
  const t = e.target as HTMLElement;
  const n = t.closest<HTMLElement>('[data-pn]'), im = t.closest<HTMLElement>('[data-img]'), jp = t.closest<HTMLElement>('[data-jump]');
  if (n) { openPj((Number(pjCard.dataset.i) + Number(n.dataset.pn) + N) % N); return; }
  if (im) { openPj(Number(pjCard.dataset.i), Number(im.dataset.img)); return; }
  if (t.closest('[data-etsy]')) { const c = CARDS[Number(pjCard.dataset.i)]; trackEtsyClick(c.p!.title, pad2(c.n)); return; } // counted, then the link opens Etsy as normal
  if (t === pjModal || t.closest('[data-close]')) {
    closeModal(pjModal, jp ? null : pjOpener);
    if (jp) { e.preventDefault(); jump(jp.dataset.jump!); }
  }
});

// ---------------------------------------------------------------- the table: zoom onto a side, form lies on it
let side: 'l' | 'r' | null = null;
let sideOpener: Element | null = null;
const fwL = $('#fwL'), fwR = $('#fwR'), formL = $<HTMLFormElement>('#formL'), formR = $<HTMLFormElement>('#formR');

const newRef = () => {
  const d = new Date();
  return `MM-${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0')}`;
};
const refs = new Map<HTMLFormElement, string>();
function freshRef(f: HTMLFormElement) {
  const r = newRef();
  refs.set(f, r);
  $$('.reqno', f).forEach(e => (e.textContent = r));
  $$('.tbdate', f).forEach(e => (e.textContent = new Date().toISOString().slice(0, 10)));
}
freshRef(formL); freshRef(formR);

function openSide(s: 'l' | 'r') {
  if (side) return;
  side = s; sideOpener = document.activeElement;
  const fw = s === 'l' ? fwL : fwR;
  if (commissionsClosed()) showClosed(fw.querySelector('form')!); else spamFor(fw.querySelector('form')!);
  const go = () => {
    zoomed = true;
    document.body.classList.add('zoomed');
    world.classList.add('anim');
    setCam({ pitch: -89, x: s === 'l' ? -260 : 260, y: -470, z: -2140 });
    setTimeout(() => {
      fw.classList.remove('off-fast'); fw.classList.add('on'); fw.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      setTimeout(() => {
        if (s === 'r') fitPad();
        (fw.querySelector<HTMLElement>('.stamp.on button') ?? fw.querySelector<HTMLElement>('input:not([type=hidden]):not(.hp), textarea'))?.focus({ preventScroll: true });
      }, RM ? 0 : 700);
    }, RM ? 0 : 450);
  };
  if (Math.abs(sv - (T0 + 30)) > 12) { scrollToS(T0 + 30); setTimeout(go, RM ? 0 : 700); } else go();
}
function closeSide() {
  if (!side) return;
  const fw = side === 'l' ? fwL : fwR;
  fw.classList.add('off-fast'); fw.classList.remove('on'); fw.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  side = null; zoomed = false;
  document.body.classList.remove('zoomed');
  labUpd();
  (sideOpener as HTMLElement | null)?.focus?.({ preventScroll: true });
  setTimeout(() => world.classList.remove('anim'), 1150);
}
$$('[data-side]').forEach(h => {
  h.addEventListener('click', () => openSide(h.dataset.side as 'l' | 'r'));
  if (matchMedia('(hover:hover)').matches) h.addEventListener('mouseenter', () => $$(`[data-side="${h.dataset.side}"]`).forEach(o => o.classList.add('hov')));
  h.addEventListener('mouseleave', () => $$('[data-side]').forEach(o => o.classList.remove('hov')));
});
$$('[data-back]').forEach(b => b.addEventListener('click', () => {
  const st = b.closest('.stamp');
  if (st) resetForm(b.closest('form')!);
  closeSide();
}));
function resetForm(f: HTMLFormElement) {
  f.reset();
  $$('.stamp', f).forEach(x => x.classList.remove('on'));
  freshRef(f);
  if (f === formR) { rStep(1); strokes = []; redraw(); }
  else { specFiles = []; showFiles(); }
}

/** While Mike isn't taking projects, a note in the style of the "received" stamp covers the form. */
function showClosed(f: HTMLFormElement) {
  if ($('.stamp.closed', f)) return;
  const s = document.createElement('div');
  s.className = 'stamp closed on';
  s.innerHTML = `<div class="big">CLOSED</div><h3 style="font-size:24px">Not taking new projects right now</h3><p class="stamp-p">Please check again later. For anything else, email <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p><button type="button" class="btn btn-p">Back to the table</button>`;
  $('button', s).onclick = closeSide;
  for (const c of f.children) (c as HTMLElement).inert = true;
  f.append(s);
}

// ---------------------------------------------------------------- sending (shared by all three forms)
const spam = new Map<HTMLFormElement, Promise<{ token(): string; reset(): void }>>();
function spamFor(f: HTMLFormElement) {
  let p = spam.get(f);
  if (!p) {
    p = mountSpamCheck($('.ts', f));
    p.catch(() => spam.delete(f)); // try again next time
    spam.set(f, p);
  }
  return p;
}

const FILE_OK = /\.(jpe?g|png|webp|gif|heic|heif|pdf|stl|3mf|step|stp|obj)$/i;
const MAX_FILES = 6, MAX_EACH = 8 * 1024 * 1024, MAX_TOTAL = 20 * 1024 * 1024;

/** The form's answers, in the order and with the labels of its spec. Checkboxes join with ", ". */
function answersOf(f: HTMLFormElement, type: FormType, files: Record<string, File[]>) {
  return FORMS[type].fields.map(fs => {
    let value: string;
    if (fs.files) value = (files[fs.name] ?? []).map(x => x.name).join(', ');
    else {
      const els = $$<HTMLInputElement>(`[name="${fs.name}"]`, f);
      value = els.length && (els[0].type === 'radio' || els[0].type === 'checkbox')
        ? els.filter(e => e.checked).map(e => e.value).join(', ')
        : (els[0]?.value ?? '').trim();
    }
    return { name: fs.name, label: fs.label, value };
  });
}
/** What's missing or wrong, as a sentence; '' when the form can go. */
function problems(type: FormType, answers: { name: string; label: string; value: string }[], files: File[]) {
  const def = FORMS[type];
  const missing = def.fields.filter(fs => fs.required && !answers.find(a => a.name === fs.name)?.value).map(fs => fs.label.toLowerCase());
  if (missing.length) return `Add ${missing.join(', ')} to send.`;
  const bad = def.fields.find(fs => fs.email && !EMAIL_RE.test(answers.find(a => a.name === fs.name)?.value ?? ''));
  if (bad) return 'That email address doesn’t look right.';
  if (files.length > MAX_FILES) return `Attach up to ${MAX_FILES} files.`;
  const wrong = files.find(x => x.size > MAX_EACH || !FILE_OK.test(x.name));
  if (wrong) return `${wrong.name} can’t be attached: files must be photos, PDF, STL, 3MF, STEP or OBJ, up to 8 MB each.`;
  if (files.reduce((t, x) => t + x.size, 0) > MAX_TOTAL) return 'The files add up to more than 20 MB. Send fewer or smaller ones.';
  return '';
}

async function send(f: HTMLFormElement, type: FormType, files: Record<string, File[]>, err: HTMLElement, btn: HTMLButtonElement): Promise<boolean> {
  const answers = answersOf(f, type, files);
  const all = Object.values(files).flat();
  const msg = problems(type, answers, all);
  if (msg) { err.textContent = msg; return false; }
  err.textContent = '';
  const label = btn.innerHTML;
  btn.disabled = true; btn.textContent = 'Sending…';
  try {
    const check = await spamFor(f).catch(() => { throw new Error('The spam check didn’t load. Check your connection and try again.'); });
    const data = new FormData();
    data.set('payload', JSON.stringify({ form: type, ref: refs.get(f), edit: false, answers }));
    all.forEach(x => data.append('files', x, x.name));
    data.set('mm_hp', $<HTMLInputElement>('.hp', f).value);
    data.set('cf-turnstile-response', check.token());
    await sendForm(data);
    $$('.stamp .ref', f).forEach(e => (e.textContent = refs.get(f)!));
    return true;
  } catch (e) {
    err.textContent = `Not sent: ${(e as Error).message} You can also email ${CONTACT_EMAIL}.`;
    spam.get(f)?.then(c => c.reset()).catch(() => {});
    return false;
  } finally {
    btn.disabled = false; btn.innerHTML = label;
  }
}

// ---------------------------------------------------------------- left: the spec sheet
const fileIn = $<HTMLInputElement>('#fileIn'), drop = $('#drop'), fileList = $('#fileList');
let specFiles: File[] = [];
function showFiles() { fileList.innerHTML = specFiles.map(f => `<span>${esc(f.name)}</span>`).join(''); }
const addFiles = (fl: FileList | null) => {
  if (!fl) return;
  specFiles = [...specFiles, ...fl].filter((f, i, a) => a.findIndex(o => o.name === f.name && o.size === f.size) === i);
  showFiles(); $('#errL').textContent = '';
};
fileIn.onchange = () => { addFiles(fileIn.files); fileIn.value = ''; };
for (const t of ['dragover', 'dragenter']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); });
for (const t of ['dragleave', 'drop']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); });
drop.addEventListener('drop', e => addFiles((e as DragEvent).dataTransfer?.files ?? null));
formL.addEventListener('submit', async e => {
  e.preventDefault();
  const ok = await send(formL, 'spec', { files: specFiles }, $('#errL'), $<HTMLButtonElement>('button[type=submit]', formL));
  if (ok) { $('.stamp', formL).classList.add('on'); $<HTMLElement>('.stamp button', formL).focus(); }
});
formL.addEventListener('input', () => ($('#errL').textContent = ''));

// ---------------------------------------------------------------- right: the five-step sketchbook
let rs = 1;
const RN = 5, cheers = ['', 'nice, keep going', 'good', 'almost there', 'last step'];
const rBack = $<HTMLButtonElement>('#rBack'), rNext = $<HTMLButtonElement>('#rNext'), errR = $('#errR');
function rStep(n: number) {
  rs = n;
  $$('#formR .step').forEach(s => s.classList.toggle('on', Number(s.dataset.n) === n));
  $$('#sbar i').forEach((b, i) => (b.className = i < n - 1 ? 'done' : i === n - 1 ? 'cur' : ''));
  rBack.style.visibility = n === 1 ? 'hidden' : 'visible';
  rNext.innerHTML = n === RN ? 'Send my idea &rarr;' : n === 4 ? 'Next (or skip) &rarr;' : 'Next &rarr;';
  $('#encourage').textContent = cheers[n - 1] || '';
  errR.textContent = '';
  if (n === 4) setTimeout(fitPad, 30);
  if (n === RN) summarize();
}
const checked = (name: string) => formR.querySelector<HTMLInputElement>(`[name="${name}"]:checked`)?.value ?? '';
const field = (name: string) => formR.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`)!;
const photoFiles = () => [...(field('photos') as HTMLInputElement).files ?? []];
function summarize() {
  const ph = photoFiles().length;
  $('#summary').innerHTML = `<b>Type:</b> ${esc(checked('kind') || '—')}<br><b>Idea:</b> ${esc(field('idea').value.trim() || '—')}`
    + `<br><b>Photos:</b> ${ph ? ph + ' attached' : 'none'}<br><b>Size:</b> ${esc(checked('size') || '—')}<br><b>Sketch:</b> ${strokes.length ? 'attached' : 'none'}`;
}
rBack.onclick = () => rStep(Math.max(1, rs - 1));
rNext.onclick = async () => {
  let msg = '';
  if (rs === 1 && !checked('kind')) msg = 'Pick the closest option to continue.';
  if (rs === 2 && field('idea').value.trim().length < 8) msg = 'Add a sentence or two about the problem or idea.';
  if (rs === 2 && photoFiles().length > 5) msg = 'Attach up to 5 photos.';
  if (rs === 3 && !checked('size')) msg = 'Pick a rough size.';
  if (msg) { errR.textContent = msg; return; }
  if (rs < RN) { rStep(rs + 1); return; }
  const sketch = strokes.length ? [await sketchFile()] : [];
  const ok = await send(formR, 'guided', { photos: photoFiles(), sketch }, errR, rNext);
  if (ok) { $('.stamp', formR).classList.add('on'); $<HTMLElement>('.stamp button', formR).focus(); }
};
formR.addEventListener('change', e => {
  const t = e.target as HTMLInputElement;
  if (t.type === 'radio' && rs < 4 && t.name !== 'budget') setTimeout(() => rNext.click(), 250);
});
formR.addEventListener('input', () => (errR.textContent = ''));
formR.addEventListener('submit', e => e.preventDefault());

// sketch pad
const cv = $<HTMLCanvasElement>('#cv'), cx = cv.getContext('2d')!;
type Stroke = { c: string; p: [number, number][] };
let strokes: Stroke[] = [], cur: Stroke | null = null, color = '#f26b1d';
const SWATCHES: [string, string][] = [['#f26b1d', 'Orange'], ['#1f5fbf', 'Blue'], ['#2a9d8f', 'Teal'], ['#0e1a2b', 'Ink']];
SWATCHES.forEach(([c, name], i) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'sw' + (i ? '' : ' on'); b.style.background = c; b.setAttribute('aria-label', `${name} pen`);
  b.onclick = () => { color = c; $$('.sw').forEach(o => o.classList.toggle('on', o === b)); };
  $('#swatches').append(b);
});
for (const [label, fn] of [['Undo', () => { strokes.pop(); redraw(); }], ['Clear', () => { strokes = []; redraw(); }]] as const) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'chip'; b.textContent = label; b.onclick = fn;
  $('#swatches').append(b);
}
function fitPad() {
  const r = cv.getBoundingClientRect();
  if (!r.width) return;
  const d = devicePixelRatio || 1;
  cv.width = r.width * d; cv.height = r.height * d;
  cx.setTransform(d, 0, 0, d, 0, 0);
  redraw();
}
function redraw() {
  cx.clearRect(0, 0, cv.width, cv.height);
  cx.lineWidth = 3; cx.lineCap = 'round'; cx.lineJoin = 'round';
  for (const s of strokes) {
    cx.strokeStyle = s.c; cx.beginPath();
    s.p.forEach((p, i) => (i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1])));
    cx.stroke();
  }
}
const pt = (e: PointerEvent): [number, number] => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); cur = { c: color, p: [pt(e)] }; strokes.push(cur); });
cv.addEventListener('pointermove', e => { if (cur) { cur.p.push(pt(e)); redraw(); } });
cv.addEventListener('pointerup', () => (cur = null));
/** The sketch as a PNG on white, for the email. */
function sketchFile(): Promise<File> {
  const out = document.createElement('canvas');
  out.width = cv.width; out.height = cv.height;
  const o = out.getContext('2d')!;
  o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height); o.drawImage(cv, 0, 0);
  return new Promise((res, rej) => out.toBlob(b => (b ? res(new File([b], 'sketch.png', { type: 'image/png' })) : rej(new Error('The sketch could not be saved.'))), 'image/png'));
}
rStep(1);

// ---------------------------------------------------------------- reviews (approved ones, from src/data/reviews.json)
const CAT: Record<string, { key: string; color: string }> = {
  'Custom design': { key: 'custom', color: 'var(--blue)' },
  'Print': { key: 'print', color: 'var(--orange)' },
  'STL file': { key: 'stl', color: 'var(--muted)' },
};
const RV = (approved as Review[]).filter(r => r && r.name && r.text);
let rc = 'all', rmin = 0;
const rvList = $('#rvList'), rvSort = $<HTMLSelectElement>('#rvSort');
const rio = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); }
}), { threshold: 0.2 });
function renderRv() {
  const s = rvSort.value;
  const l = RV.filter(r => (rc === 'all' || CAT[r.cat]?.key === rc) && r.rating >= rmin)
    .sort((a, b) => (s === 'hi' ? b.rating - a.rating : s === 'lo' ? a.rating - b.rating : b.date.localeCompare(a.date)));
  $('#rvSum').textContent = RV.length
    ? `${(RV.reduce((a, r) => a + r.rating, 0) / RV.length).toFixed(1)} avg · ${RV.length} review${RV.length === 1 ? '' : 's'} · showing ${l.length}`
    : 'No reviews yet';
  rvList.innerHTML = !RV.length
    ? '<div class="rv-empty"><b>No reviews yet.</b><p>Bought something or had a custom design made? Be the first to leave a review.</p></div>'
    : l.length ? l.map(r => {
      const c = CAT[r.cat]?.color ?? 'var(--muted)', n = Math.max(0, Math.min(5, r.rating));
      return `<article class="rv"><span class="rv-stripe" style="background:${c}"></span><div style="display:flex;justify-content:space-between;align-items:center"><span class="stars" role="img" aria-label="${n} out of 5 stars">${'★'.repeat(n)}<span style="color:#dde5ee">${'★'.repeat(5 - n)}</span></span><span class="lbl">${esc(r.date)}</span></div><p>${esc(r.text)}</p><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span class="lbl">${esc(r.name)}</span><span class="tag" style="background:${c};color:#fff">${esc(r.cat)}</span></div></article>`;
    }).join('') : '<p class="lbl">No reviews match those filters yet.</p>';
  $$('.rv').forEach((el, i) => {
    if (RM) { el.classList.add('in'); return; }
    el.style.transitionDelay = (i % 2) * 120 + 'ms'; rio.observe(el);
  });
}
$$('[data-rc]').forEach(b => (b.onclick = () => {
  rc = b.dataset.rc!; $$('[data-rc]').forEach(o => o.setAttribute('aria-pressed', String(o === b))); renderRv();
}));
$$('[data-rs]').forEach(b => (b.onclick = () => {
  const v = Number(b.dataset.rs); rmin = rmin === v ? 0 : v;
  $$('[data-rs]').forEach(o => o.setAttribute('aria-pressed', String(Number(o.dataset.rs) === rmin))); renderRv();
}));
rvSort.onchange = renderRv;

// leave a review
const rvModal = $('#rvModal'), rvForm = $<HTMLFormElement>('#rvForm'), rvErr = $('#rvErr'), pick = $('#pick');
const ratingIn = $<HTMLInputElement>('[name=rating]', rvForm);
let rvOpener: Element | null = null;
function setStars(n: number) {
  ratingIn.value = n ? String(n) : '';
  $$<HTMLButtonElement>('button', pick).forEach((o, j) => { o.classList.toggle('on', j < n); o.setAttribute('aria-checked', String(j === n - 1)); });
}
for (let k = 1; k <= 5; k++) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = '★'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
  b.setAttribute('aria-label', `${k} star${k > 1 ? 's' : ''}`);
  b.onclick = () => { setStars(k); rvErr.textContent = ''; };
  pick.append(b);
}
$('#openRv').onclick = () => {
  rvOpener = document.activeElement; refs.set(rvForm, newRef()); spamFor(rvForm);
  rvModal.classList.add('on'); $<HTMLElement>('button', pick).focus();
};
rvModal.addEventListener('click', e => {
  const t = e.target as HTMLElement;
  if (t === rvModal || t.closest('[data-close]')) closeModal(rvModal, rvOpener);
});
rvForm.addEventListener('submit', async e => {
  e.preventDefault();
  const words = rvForm.querySelector<HTMLTextAreaElement>('[name=text]')!.value.trim();
  if (words && words.length < 10) { rvErr.textContent = 'Add a few words about what you got and how it turned out.'; return; }
  const ok = await send(rvForm, 'review', {}, rvErr, $<HTMLButtonElement>('button[type=submit]', rvForm));
  if (!ok) return;
  rvForm.reset(); setStars(0);
  closeModal(rvModal, rvOpener);
  toast('Thanks. Your review was sent, and it will appear here once Mike approves it.');
});
rvForm.addEventListener('input', () => (rvErr.textContent = ''));

// ---------------------------------------------------------------- hints, rail, keys
const HINTS: Record<string, string> = {
  entrance: 'Scroll <span class="kbd">&darr;</span> to enter the lab',
  custom: 'Pick a side &middot; <span class="kbd">&larr;</span> get started &middot; <span class="kbd">&rarr;</span> help me build it &middot; or keep scrolling',
  gallery: '<span class="kbd">&larr;</span><span class="kbd">&rarr;</span> step through projects &middot; click one to open',
  about: 'Filter reviews on the left &middot; <span class="kbd">Home</span> back to top',
};
let lastPh = '';
const hint = $('#hint'), railLinks = $$('.rail a');
function track() {
  labUpd();
  if (phase !== lastPh) {
    lastPh = phase; hint.innerHTML = HINTS[phase];
    railLinks.forEach(a => a.classList.toggle('on', a.dataset.s === phase));
  }
}
let rq = 0;
addEventListener('scroll', () => { if (!rq) rq = requestAnimationFrame(() => { rq = 0; track(); }); }, { passive: true });
addEventListener('resize', () => {
  // Only re-measure on a real resize or rotation: phone URL bars change innerHeight a little while scrolling.
  if (Math.abs(innerWidth - VW) > 2 || Math.abs(innerHeight / 100 - VH) > VH * 0.25) {
    const f = (scrollY - lab.offsetTop) / VH;
    layoutLab();
    if (!M && f > 0 && f < TOT + 100) scrollTo(0, lab.offsetTop + f * VH);
  }
  track();
  if (side === 'r') fitPad();
});
addEventListener('orientationchange', () => setTimeout(() => { layoutLab(); track(); }, 350));
addEventListener('keydown', e => {
  const tag = ((e.target as HTMLElement).tagName || '').toLowerCase(), typing = tag === 'input' || tag === 'textarea' || tag === 'select';
  if (e.key === 'Escape') {
    if (pjModal.classList.contains('on')) return closeModal(pjModal, pjOpener);
    if (rvModal.classList.contains('on')) return closeModal(rvModal, rvOpener);
    if (side) return closeSide();
  }
  if (typing || side || rvModal.classList.contains('on')) return;
  if (pjModal.classList.contains('on')) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); openPj((Number(pjCard.dataset.i) + (e.key === 'ArrowRight' ? 1 : -1) + N) % N); }
    return;
  }
  if (e.key === 'Home') { e.preventDefault(); jump('entrance'); if (!M) scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' }); return; }
  if (phase === 'gallery' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault();
    if (e.key === 'ArrowRight') { if (galPos >= N - 1) jump('about'); else gTo(galPos + 1); } else gTo(galPos - 1);
  } else if (phase === 'custom' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault(); openSide(e.key === 'ArrowLeft' ? 'l' : 'r');
  } else if (phase === 'entrance' && e.key === 'ArrowRight') { e.preventDefault(); scrollToS(T0 + 30); }
});
// Keep focus out of the 3D room's tab order when a form or modal covers it.
document.addEventListener('focusin', e => {
  const fw = side === 'l' ? fwL : side === 'r' ? fwR : null;
  if (fw && !fw.contains(e.target as Node)) fw.querySelector<HTMLElement>('button, input:not(.hp), textarea')?.focus({ preventScroll: true });
});

// ---------------------------------------------------------------- phones: paged mode
let tw = 0;
const stepsFor = (n: number) => [0, T0 + 30, ...Array.from({ length: n }, (_, q) => T2 + q * 55)];
let STEPS = stepsFor(N);
const about = $('#about'), mUp = $<HTMLButtonElement>('#mUp'), mDn = $<HTMLButtonElement>('#mDn');
function tweenTo(t: number) {
  if (tw) cancelAnimationFrame(tw);
  const f = vs, d = Math.abs(t - f), dur = RM ? 0 : Math.max(450, Math.min(1700, d * 9)), st = performance.now();
  const fr = (now: number) => {
    const k = dur ? Math.min(1, (now - st) / dur) : 1, e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    vs = f + (t - f) * e; track();
    if (k < 1) tw = requestAnimationFrame(fr); else { tw = 0; navState(); }
  };
  fr(st);
}
function stepIdx() {
  let b = 0, bd = 1e9;
  STEPS.forEach((v, i) => { const d = Math.abs(v - vs); if (d < bd) { bd = d; b = i; } });
  return b;
}
function openAbout() {
  aboutOpen = true; about.classList.add('open'); about.scrollTop = 0;
  setTimeout(() => { if (aboutOpen) lab.style.visibility = 'hidden'; }, RM ? 0 : 650);
  track(); navState();
}
function closeAbout() {
  aboutOpen = false; lab.style.visibility = ''; about.classList.remove('open');
  track(); navState();
}
function step(dir: number) {
  if (side || tw) return;
  if (aboutOpen) { if (dir < 0) closeAbout(); return; }
  const i = stepIdx() + dir;
  if (i >= STEPS.length) { openAbout(); return; }
  if (i < 0) return;
  tweenTo(STEPS[i]);
}
function navState() { mUp.disabled = !aboutOpen && stepIdx() === 0; mDn.disabled = aboutOpen; }

if (M) {
  document.addEventListener('click', e => {
    const a = (e.target as HTMLElement).closest('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href')!.slice(1);
    if (!['entrance', 'custom', 'gallery', 'about'].includes(id)) return;
    e.preventDefault(); jump(id);
  }, true);
  mUp.onclick = () => step(-1); mDn.onclick = () => step(1);
  about.insertAdjacentHTML('afterbegin', '<button type="button" class="btn btn-sm mback" id="mBack">&uarr; Back to the lab</button>');
  about.append($('footer'));
  $('#mBack').onclick = closeAbout;
  let sx = 0, sy = 0, stt = 0;
  stage.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; stt = Date.now(); }, { passive: true });
  stage.addEventListener('touchmove', e => { if (!(e.target as HTMLElement).closest('input,textarea')) e.preventDefault(); }, { passive: false });
  stage.addEventListener('touchend', e => {
    const t = e.changedTouches[0], dx = sx - t.clientX, dy = sy - t.clientY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 36 || Date.now() - stt > 900) return;
    if (Math.abs(dy) >= Math.abs(dx)) step(dy > 0 ? 1 : -1); else if (phase === 'gallery') step(dx > 0 ? 1 : -1);
  }, { passive: true });
  let ay = 0;
  about.addEventListener('touchstart', e => (ay = e.touches[0].clientY), { passive: true });
  about.addEventListener('touchend', e => { if (about.scrollTop <= 0 && e.changedTouches[0].clientY - ay > 90) closeAbout(); }, { passive: true });
  cue.firstChild!.nodeValue = 'Swipe up to enter the lab';
  HINTS.entrance = '';
  navState();
}

renderRv();
track();

// ---------------------------------------------------------------- deep links
// #custom, #gallery, #about (also where the old pages redirect), and ?form=make|solve|spec|guided to open a form.
{
  const q = new URLSearchParams(location.search).get('form');
  const id = location.hash.slice(1);
  if (['custom', 'gallery', 'about'].includes(id)) {
    if (M) { if (id === 'about') openAbout(); else { vs = id === 'custom' ? T0 + 30 : T2; track(); navState(); } }
    else document.getElementById(id)!.scrollIntoView();
  }
  const s = q === 'make' || q === 'spec' ? 'l' : q === 'solve' || q === 'guided' ? 'r' : null;
  if (s) {
    if (M) { vs = T0 + 30; track(); navState(); } else window.scrollTo(0, lab.offsetTop + (T0 + 30) * VH + 2);
    requestAnimationFrame(() => { track(); openSide(s); });
  }
}

// ---------------------------------------------------------------- live settings and gallery, from HQ
// The gallery can grow or shrink under a visitor who is already past it, or still on the way to #about from a link.
let toAbout = !M && location.hash === '#about';
for (const t of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(t, () => (toAbout = false), { once: true, passive: true });

function setCards(next: Card[]) {
  if (pjModal.classList.contains('on')) closeModal(pjModal);
  const past = !M && sv >= T3, before = TOT;
  CARDS = next; N = CARDS.length;
  SEG.gal = N * 55; T3 = T2 + SEG.gal; TOT = T3 + SEG.exit;
  STEPS = stepsFor(N);
  cards = makeCards();
  hx.replaceChildren(...cards);
  const y = scrollY;
  layoutLab();
  const last = T2 + (N - 1) * 55;
  if (M) vs = Math.min(vs, last);
  else if (toAbout) document.getElementById('about')!.scrollIntoView({ behavior: 'instant' });
  else if (past) scrollTo({ top: y + (TOT - before) * VH, behavior: 'instant' });
  else if (sv > last) scrollTo({ top: lab.offsetTop + last * VH + 2, behavior: 'instant' });
  track();
  if (M) navState();
}
liveGallery().then(items => { if (items && (items.length || BUILT_IN.length)) setCards(cardsFor(items, items.length ? 0 : MIN_CARDS)); });
applySiteConfig(() => { if (side) showClosed(side === 'l' ? formL : formR); });
