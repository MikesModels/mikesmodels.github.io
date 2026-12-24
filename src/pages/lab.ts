// The home page: one scroll-driven sequence of full-screen scenes. Between scenes the page fades all the way to black,
// changes scene while it's dark, and fades back in.
//
//   Scroll timeline, in viewport heights: entrance 15, fade, custom design 45, fade, gallery 50, fade, About. Each fade
//   is FADE: out, dark, in. The gallery (src/gallery3d) loads by itself while the visitor is still further up.
//   Phones (coarse pointer and < 820 px, or < 700 px wide) use a paged mode: swipe or ↑ ↓ to step, About slides up.
//
// The three forms send to the forms server (worker/) through src/lib/submit.ts. Which fields each one sends, and
// their labels in Mike's email, come from src/data/form-specs.ts, so the email always mirrors the form.
import '../styles/lab-tokens.css';
import '../styles/lab.css';
import '../gallery3d/gallery3d.css';
import '../styles/custom.css';
import { FORMS, type FormType, type Review } from '../data/form-specs';
import { BUILT_IN, CONTACT_EMAIL, type GalleryItem } from '../data/projects';
import approved from '../data/reviews.json';
import { sendForm, mountSpamCheck, trackEtsyClick } from '../lib/submit';
import { applySiteConfig, commissionsClosed, liveGallery } from '../lib/site-config';
import { withDisplay } from '../gallery3d/display';
import type { Display, Gallery } from '../gallery3d/stage.js';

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

// ---------------------------------------------------------------- the sequence
const M = (matchMedia('(pointer:coarse)').matches && Math.min(innerWidth, innerHeight) < 820) || innerWidth < 700;
if (M) document.body.classList.add('m');
let vs = 0; // paged mode: the virtual scroll position, in viewport heights

const lab = $('#lab'), stage = $('.stage'), hero = $('#hero'), cue = $('#cue'), cd = $('#cd'), base = $('#base');
const about = $('#about');
const veil = document.createElement('div'); // the black between scenes, over everything but the site's own buttons
veil.className = 'veil'; veil.setAttribute('aria-hidden', 'true'); document.body.append(veil);
let VH = innerHeight / 100, VW = innerWidth;
const FADE = { out: 42, dark: 12, in: 42 }, FADES = FADE.out + FADE.dark + FADE.in;
const F0 = 15, T0 = F0 + FADES, T1 = T0 + 45, T2 = T1 + FADES, T3 = T2 + 50, TOT = T3 + FADES; // scenes start at 0, T0, T2, TOT
const DARK = [F0, T1, T3].map(f => f + FADE.out + FADE.dark / 2); // the middle of each fade, where the scene changes
function layoutLab() {
  VH = innerHeight / 100; VW = innerWidth;
  document.documentElement.style.setProperty('--stageH', VH * 100 + 'px');
  lab.style.height = (M ? 100 * VH : (TOT + 100) * VH) + 'px';
  $('#entrance').style.top = '0';
  $('#custom').style.top = T0 * VH + 'px';
  $('#gallery').style.top = (T2 + 2) * VH + 'px';
}
layoutLab();

const K = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
let sv = 0, phase = 'entrance', aboutOpen = false, turning = false;

function labUpd() {
  const s = M ? vs : (scrollY - lab.offsetTop) / VH;
  sv = s;
  let dark = 0;
  for (const f of M ? [F0, T1] : [F0, T1, T3]) dark = Math.max(dark, Math.min(K((s - f) / FADE.out), K((f + FADES - s) / FADE.in)));
  if (!turning) veil.style.opacity = String(ease(dark));
  phase = s < DARK[0] ? 'entrance' : s < DARK[1] ? 'custom' : s < DARK[2] || M ? 'gallery' : 'about';
  // one scene at a time; the others cost nothing
  hero.style.visibility = phase === 'entrance' ? '' : 'hidden';
  cd.style.visibility = phase === 'custom' ? '' : 'hidden';
  base.style.visibility = phase === 'gallery' ? 'visible' : 'hidden';
  cue.style.opacity = String(1 - K(s / 20));
  cue.style.visibility = s < 18 ? '' : 'hidden'; // it's a link: not clickable once it has faded
  cd.classList.toggle('live', s > T0 - 14 && s < T1 + 14);
  base.classList.toggle('live', s >= T2 - 3 && s < T3 + 5);
  if (!M) { // About waits in place under the black, then scrolls as normal
    about.classList.toggle('shown', phase === 'about');
    about.style.transform = phase === 'about' && s < TOT ? `translateY(${(s - TOT) * VH}px)` : '';
  }
  if (M && aboutOpen) phase = 'about';
}

function jump(id: string) {
  if (M) {
    if (id === 'about') { openAbout(); return; }
    const to = id === 'custom' ? T0 : id === 'gallery' ? T2 : 0;
    if (!aboutOpen && Math.abs(vs - to) < 1) return;
    throughBlack(() => { hideAbout(); vs = to; });
    return;
  }
  const at = ({ entrance: 0, custom: T0, gallery: T2, about: TOT } as Record<string, number>)[id];
  if (at === undefined || phase === id && Math.abs(sv - at) < 3) return;
  throughBlack(() => scrollTo({ top: lab.offsetTop + at * VH + (at ? 2 : 0), behavior: 'instant' }));
}
function scrollToS(sVh: number) {
  if (M) { tweenTo(sVh); return; }
  window.scrollTo({ top: lab.offsetTop + sVh * VH + 2, behavior: RM ? 'auto' : 'smooth' });
}

// ---------------------------------------------------------------- the gallery: a wall of display bays
type Item = GalleryItem & Display;
let items: Item[] = [], gal: Gallery | null = null;
const askLink = (p: Item) => mailto(`Question about: ${p.title}`, `Hi Mike,\n\nI saw the ${p.title} on your site and I'm interested. `);
const similarLink = (p: Item) => mailto(`Something similar to: ${p.title}`, `Hi Mike,\n\nI'd like something similar to the ${p.title}. Here's what I have in mind: `);
const FAILED = '<p class="g3-load">The gallery didn’t load. Refresh the page to try again.</p>';
let rebuilds = 0;
async function openGallery(list: GalleryItem[]) {
  items = withDisplay(list);
  const el = $('#gal');
  try {
    const { mountGallery } = await import('../gallery3d/stage.js');
    el.replaceChildren();
    gal = mountGallery(el, {
      look: 'case', items,
      onAsk: p => { location.href = askLink(p); }, onSimilar: p => { location.href = similarLink(p); },
      onStart: () => jump('custom'), onPhotos: p => openPj(items.indexOf(p)),
      onEtsy: p => trackEtsyClick(p.title, pad2(items.indexOf(p) + 1)),
      onEdge: M ? dir => step(dir) : undefined,
      onLost: () => { // the browser reset its graphics: build the wall again (a few times at most)
        gal?.destroy(); gal = null; el.classList.remove('g3-ready', 'g3-in', 'g3-over');
        if (++rebuilds > 4) { el.innerHTML = FAILED; return; }
        el.innerHTML = '<p class="g3-load">Loading the gallery</p>';
        openGallery(list);
      },
    });
    try { sessionStorage.removeItem('mm-reload'); } catch { /* storage blocked */ }
  } catch {
    // Most likely an old saved copy of this page, asking for a file the last update replaced. Fetch the page again, once.
    try { if (!side && navigator.onLine && !sessionStorage.getItem('mm-reload')) { sessionStorage.setItem('mm-reload', '1'); location.reload(); return; } } catch { /* storage blocked */ }
    el.innerHTML = FAILED;
  }
}

// ---------------------------------------------------------------- project detail
const pjModal = $('#pjModal'), pjCard = $('#pjCard');
let pjOpener: Element | null = null;
function openPj(i: number, img = 0) {
  const p = items[i], n = i + 1, N = items.length;
  if (!pjModal.classList.contains('on')) pjOpener = document.activeElement;
  const imgs = p.images.map(esc);
  const main = imgs[img] ? `<img src="${imgs[img]}" alt="${esc(p.title)}${imgs.length > 1 ? `, photo ${img + 1} of ${imgs.length}` : ''}">` : '<span class="lbl">Photos coming soon</span>';
  const thumbs = imgs.length > 1
    ? `<div class="pj-thumbs">${imgs.map((u, k) => `<button type="button" data-img="${k}" aria-pressed="${k === img}" aria-label="Photo ${k + 1}"><img src="${u}" alt=""></button>`).join('')}</div>` : '';
  const acts = (p.etsy ? `<a class="btn btn-p btn-sm push" href="${esc(p.etsy)}" target="_blank" rel="noopener" data-etsy>Buy on Etsy &#8599;</a>` : '')
    + `<a class="btn btn-sm ${p.etsy ? '' : 'btn-p push'}" href="${askLink(p)}">Ask about this</a><a class="btn btn-sm" href="${similarLink(p)}">Want something similar?</a>`;
  pjCard.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><span class="lbl">Project ${pad2(n)} of ${pad2(N)}${p.category ? ` &middot; ${esc(p.category)}` : ''}</span><button type="button" class="btn btn-g btn-sm" data-close>Close <span class="kbd">Esc</span></button></div>`
    + `<div class="pj-img">${main}</div>${thumbs}<h2 style="font-size:28px">${esc(p.title)}</h2>`
    + `<p class="pj-text">${esc(p.story || p.desc)}</p>`
    + (p.specs ? `<p class="lbl">${esc(p.specs)}</p>` : '')
    + (p.etsy && p.price ? `<p class="lbl">${esc(p.price)} on Etsy</p>` : '')
    + `<div class="pj-acts"><button type="button" class="btn btn-sm" data-pn="-1" aria-label="Previous project">&larr; Prev</button><button type="button" class="btn btn-sm" data-pn="1" aria-label="Next project">Next &rarr;</button>${acts}</div>`;
  pjCard.dataset.i = String(i);
  pjModal.classList.add('on');
  pjModal.setAttribute('aria-label', p.title);
  $<HTMLElement>('[data-close]', pjCard).focus();
}
const closeModal = (m: HTMLElement, back?: Element | null) => {
  m.classList.remove('on');
  (back as HTMLElement | null)?.focus?.({ preventScroll: true });
};
pjModal.addEventListener('click', e => {
  const t = e.target as HTMLElement;
  const n = t.closest<HTMLElement>('[data-pn]'), im = t.closest<HTMLElement>('[data-img]');
  if (n) { openPj((Number(pjCard.dataset.i) + Number(n.dataset.pn) + items.length) % items.length); return; }
  if (im) { openPj(Number(pjCard.dataset.i), Number(im.dataset.img)); return; }
  if (t.closest('[data-etsy]')) { const k = Number(pjCard.dataset.i); trackEtsyClick(items[k].title, pad2(k + 1)); return; } // counted, then the link opens Etsy as normal
  if (t === pjModal || t.closest('[data-close]')) {
    closeModal(pjModal, pjOpener);
  }
});

// ---------------------------------------------------------------- pick a side: move in on that half, and its form lies on top
// 'r' is the guided form (the idea, on the page's left half); 'l' is the spec form (the blueprint half).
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
    cd.classList.remove('to-l', 'to-r'); cd.classList.add('to-' + s);
    document.body.classList.add('zoomed');
    setTimeout(() => {
      fw.classList.remove('off-fast'); fw.classList.add('on'); fw.setAttribute('aria-hidden', 'false');
      document.documentElement.style.overflowY = 'hidden';
      setTimeout(() => {
        if (s === 'r') fitPad();
        (fw.querySelector<HTMLElement>('.stamp.on button') ?? fw.querySelector<HTMLElement>('input:not([type=hidden]):not(.hp), textarea'))?.focus({ preventScroll: true });
      }, RM ? 0 : 700);
    }, RM ? 0 : 450);
  };
  if (sv < T0 - 14 || sv > T1 + 14) { scrollToS(T0); setTimeout(go, RM ? 0 : 700); } else go();
}
function closeSide() {
  if (!side) return;
  const fw = side === 'l' ? fwL : fwR;
  fw.classList.add('off-fast'); fw.classList.remove('on'); fw.setAttribute('aria-hidden', 'true');
  document.documentElement.style.overflowY = '';
  side = null;
  document.body.classList.remove('zoomed');
  labUpd();
  (sideOpener as HTMLElement | null)?.focus?.({ preventScroll: true });
}
$$('[data-side]').forEach(h => h.addEventListener('click', () => openSide(h.dataset.side as 'l' | 'r')));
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
  s.innerHTML = `<div class="big">CLOSED</div><h3 style="font-size:24px">Not taking new projects right now</h3><p class="stamp-p">Please check again later. For anything else, email <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p><button type="button" class="btn btn-p">Back</button>`;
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
  entrance: 'Scroll <span class="kbd">&darr;</span> to start',
  custom: '<span class="kbd">&larr;</span> your idea &middot; your specs <span class="kbd">&rarr;</span> &middot; or keep scrolling',
  gallery: '', // the wall has its own
  about: 'Filter reviews on the left &middot; <span class="kbd">Home</span> back to top',
};
let lastPh = '';
const hint = $('#hint'), railLinks = $$('.rail a');
function track() {
  labUpd();
  if (phase !== lastPh) {
    if (phase === 'entrance' || phase === 'custom') gal?.setProgress(0); // coming down the page starts at the top of the wall
    lastPh = phase; hint.innerHTML = HINTS[phase];
    railLinks.forEach(a => a.classList.toggle('on', a.dataset.s === phase));
  }
}
let rq = 0;
// Nobody gets left in the dark: if scrolling stops in the black part of a fade, it carries on the way it was going.
let lastY = scrollY, down = true, rest = 0;
addEventListener('scroll', () => {
  if (M) return;
  if (scrollY !== lastY) down = scrollY > lastY;
  lastY = scrollY; clearTimeout(rest);
  rest = window.setTimeout(() => {
    if (side || turning || Number(veil.style.opacity) < 0.35) return;
    const f = [F0, T1, T3].find(v => sv > v && sv < v + FADES);
    if (f !== undefined) scrollToS(down ? f + FADES : f - 2);
  }, 260);
}, { passive: true });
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
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); openPj((Number(pjCard.dataset.i) + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length); }
    return;
  }
  if (e.key === 'Home') { e.preventDefault(); jump('entrance'); return; }
  if (phase === 'gallery' && gal && !e.defaultPrevented && ['ArrowRight', 'ArrowLeft', 'Escape'].includes(e.key)) {
    e.preventDefault(); if (e.key === 'Escape') gal.overview(); else gal.step(e.key === 'ArrowRight' ? 1 : -1);
  } else if (phase === 'custom' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault(); openSide(e.key === 'ArrowLeft' ? 'r' : 'l'); // left half: the idea; right half: the specs
  } else if (phase === 'entrance' && e.key === 'ArrowRight') { e.preventDefault(); scrollToS(T0); }
});
// Keep focus inside the form when a form or modal covers it.
document.addEventListener('focusin', e => {
  const fw = side === 'l' ? fwL : side === 'r' ? fwR : null;
  if (fw && !fw.contains(e.target as Node)) fw.querySelector<HTMLElement>('button, input:not(.hp), textarea')?.focus({ preventScroll: true });
});

// ---------------------------------------------------------------- phones: paged mode
let tw = 0;
const STEPS = [0, T0, T2];
const mUp = $<HTMLButtonElement>('#mUp'), mDn = $<HTMLButtonElement>('#mDn');
function tweenTo(t: number) {
  if (tw) cancelAnimationFrame(tw);
  const f = vs, d = Math.abs(t - f), dur = RM ? 0 : Math.max(450, Math.min(1900, d * 14)), st = performance.now();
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
/** Black out, change, and come back: menu jumps, and About on phones. */
function throughBlack(change: () => void) {
  if (turning) return;
  turning = true; veil.classList.add('timed'); veil.style.opacity = '1';
  setTimeout(() => {
    change(); navState(); track();
    setTimeout(() => { veil.style.opacity = '0'; setTimeout(() => { veil.classList.remove('timed'); turning = false; track(); }, RM ? 0 : 650); }, RM ? 0 : 160);
  }, RM ? 0 : 650);
}
function openAbout() {
  throughBlack(() => { aboutOpen = true; about.classList.add('open'); about.scrollTop = 0; lab.style.visibility = 'hidden'; });
}
function hideAbout() { aboutOpen = false; lab.style.visibility = ''; about.classList.remove('open'); }
function closeAbout() { throughBlack(hideAbout); }
function step(dir: number) {
  if (side || tw || turning) return;
  if (aboutOpen) { if (dir < 0) closeAbout(); return; }
  const i = stepIdx() + dir;
  if (i >= STEPS.length) { openAbout(); return; }
  if (i < 0) return;
  throughBlack(() => { vs = STEPS[i]; });
}
function navState() { mUp.disabled = !aboutOpen && stepIdx() === 0; mDn.disabled = aboutOpen; }

document.addEventListener('click', e => {
  const a = (e.target as HTMLElement).closest('a[href^="#"]');
  if (!a) return;
  const id = a.getAttribute('href')!.slice(1);
  if (!['entrance', 'custom', 'gallery', 'about'].includes(id)) return;
  e.preventDefault();
  if (a.classList.contains('gnext') && gal?.down()) return; // first to the bottom of the wall, then to About
  jump(id);
}, true);
if (M) {
  mUp.onclick = () => step(-1); mDn.onclick = () => { if (phase === 'gallery' && !tw && !turning && gal?.down()) return; step(1); }; // like the desktop arrow: bottom of the wall first
  about.insertAdjacentHTML('afterbegin', '<button type="button" class="btn btn-sm mback" id="mBack">&uarr; Back to the gallery</button>');
  about.append($('footer'));
  $('#mBack').onclick = () => closeAbout();
  let sx = 0, sy = 0, stt = 0;
  stage.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; stt = Date.now(); }, { passive: true });
  stage.addEventListener('touchmove', e => { if (!(e.target as HTMLElement).closest('input,textarea')) e.preventDefault(); }, { passive: false });
  stage.addEventListener('touchend', e => {
    if (phase === 'gallery' && (e.target as HTMLElement).closest('.g3')) return; // the wall handles its own drags
    const t = e.changedTouches[0], dx = sx - t.clientX, dy = sy - t.clientY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 36 || Date.now() - stt > 900) return;
    if (Math.abs(dy) >= Math.abs(dx)) step(dy > 0 ? 1 : -1);
  }, { passive: true });
  let ay = 0;
  about.addEventListener('touchstart', e => (ay = e.touches[0].clientY), { passive: true });
  about.addEventListener('touchend', e => { if (about.scrollTop <= 0 && e.changedTouches[0].clientY - ay > 90) closeAbout(); }, { passive: true });
  cue.firstChild!.nodeValue = 'Swipe up to start';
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
    if (M) { if (id === 'about') openAbout(); else { vs = id === 'custom' ? T0 : T2; track(); navState(); } }
    else document.getElementById(id)!.scrollIntoView();
  }
  const s = q === 'make' || q === 'spec' ? 'l' : q === 'solve' || q === 'guided' ? 'r' : null;
  if (s) {
    if (M) { vs = T0; track(); navState(); } else window.scrollTo(0, lab.offsetTop + (T0) * VH + 2);
    requestAnimationFrame(() => { track(); openSide(s); });
  }
}

// ---------------------------------------------------------------- live settings and gallery, from HQ
liveGallery().then(live => openGallery(live ?? BUILT_IN));
applySiteConfig(() => { if (side) showClosed(side === 'l' ? formL : formR); });
