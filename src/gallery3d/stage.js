// The gallery controller, shared by both looks. Site-ready: it takes the site's own gallery items and any number of them.
//
//   const g = mountGallery(el, { look: 'case', items, onAsk(item), onSimilar(item), onStart(), onPhotos(item), onEtsy(item), onEdge(dir) });
//   g.setProgress(0..1)  drive it from page scroll        g.goTo(i) / g.overview()        g.destroy()
//
// An item is a site GalleryItem { title, desc, images, story?, specs?, price?, etsy? } plus optional display media:
//   { short?, cutout?, height?, drawings?: [[src, label], ...] }.  With no cutout, its first photo shows as a framed print.
//
// With a mouse, these only work while the pointer is on the wall; around it, the wheel and middle button scroll the page.
// Move: hold and drag (left or middle button, or a finger), wheel, arrow keys, or the arrows. Click something to step in.
import * as T from 'three';
import { vault } from './vault.js';
const LOOKS = { case: vault }, FOV = 34, TAN = Math.tan(FOV / 2 * Math.PI / 180);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function mountGallery(el, { look, items, onAsk, onSimilar, onStart, onPhotos, onEtsy, onEdge, onLost, wheel = true }) {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches, ac = new AbortController(), on = (t, k, f, o) => t.addEventListener(k, f, { signal: ac.signal, ...o });
  el.classList.add('g3'); el.tabIndex = 0; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Project gallery');
  const ui = document.createElement('div'); ui.className = 'g3-ui';
  ui.innerHTML = '<div class="g3-info" aria-live="polite"><h2></h2><p></p><div class="g3-more"></div><button type="button" class="g3-ask"></button></div><div class="g3-ctl"><button type="button" class="g3-all">See all</button><button type="button" aria-label="Previous project">&larr;</button><span></span><button type="button" aria-label="Next project">&rarr;</button></div>';
  el.append(ui);
  const $ = q => ui.querySelector(q), [bAll, bPrev, bNext] = ui.querySelectorAll('.g3-ctl button');
  let ren;
  try { ren = new T.WebGLRenderer({ antialias: true, stencil: true, powerPreference: 'high-performance' }); }
  catch { // no 3D on this device: a plain photo list with the same words
    el.classList.add('g3-flat'); ui.innerHTML = items.map(i => `<figure>${i.images?.[0] ? `<img src="${esc(i.images[0])}" alt="${esc(i.title)}" loading="lazy">` : ''}<figcaption><b>${esc(i.title)}</b> ${esc(i.desc)}</figcaption></figure>`).join('');
    return { goTo() {}, overview() {}, step() {}, setProgress() {}, down() { if (el.scrollTop + el.clientHeight > el.scrollHeight - 20) return false; el.scrollTo({ top: el.scrollHeight, behavior: RM ? 'auto' : 'smooth' }); return true; }, destroy() { gone = true; ac.abort(); ui.remove(); } };
  }
  ren.debug.checkShaderErrors = !!import.meta.env?.DEV; ren.shadowMap.enabled = true; ren.shadowMap.type = T.PCFSoftShadowMap; ren.toneMapping = T.ACESFilmicToneMapping; ren.domElement.setAttribute('aria-hidden', 'true'); el.prepend(ren.domElement);
  // The browser can take the graphics away (sleep, driver update, too many 3D tabs). Once it gives them back, or after a
  // few seconds anyway, ask the page to build the gallery again; otherwise the wall would stay blank.
  let lost = 0; const again = () => { clearTimeout(lost); if (!gone) onLost?.(); };
  on(ren.domElement, 'webglcontextlost', () => { lost = setTimeout(again, 4000); }); on(ren.domElement, 'webglcontextrestored', again);
  const s = new T.Scene(), cam = new T.PerspectiveCamera(FOV, 1, .1, 90), bill = [];
  let awake = 0, vis = false, running = false, ready = false, gone = false; const wake = (ms = 700) => { awake = Math.max(awake, performance.now() + ms); if (vis && ready && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); } };
  let last = 0, W = 0, H = 0, pr = 0, slow = 0, frames = 0;
  // Built in short steps, then each material is drawn once on its own, so the page never stalls while the gallery loads.
  const todo = [], later = f => todo.push(f);
  const A = LOOKS[look]({ s, ren, bill, items, wake, later, phone: el.clientWidth < 700 });
  const warm = () => {
    const by = new Map(); s.traverse(o => { if (o.isMesh || o.isLineSegments || o.isPoints) by.has(o.material) ? by.get(o.material).push(o) : by.set(o.material, [o]); });
    const all = [...by.values()].flat(), was = all.map(o => o.frustumCulled); all.forEach(o => { o.visible = false; });
    for (const set of by.values()) later(() => { set.forEach(o => { o.visible = true; o.frustumCulled = false; }); ren.render(s, cam); set.forEach(o => { o.visible = false; }); });
    later(() => { all.forEach((o, i) => { o.visible = true; o.frustumCulled = was[i]; }); ready = true; el.classList.add('g3-ready'); wake(3000); });
  };
  let warmed = false; const next = () => { if (gone) return; if (!todo.length && !warmed) { warmed = true; warm(); } const f = todo.shift(); if (f) { f(); setTimeout(next, 25); } };
  setTimeout(next, 30);
  const n = A.count;

  // where we are (cur) and where we're heading (to). i = item, x/y = middle of the picture, z = 0 whole view, 1 stepped in
  const grid = A.grid, to = { i: 0, x: 0, y: 0, z: 0 }, cur = { i: 0, x: 0, y: 0, z: 0 };
  let index = 0, px = 0, py = 0, cx = 0, cy = 0, idle;
  const need = w => w / 2 / (TAN * cam.aspect), narrow = () => W / H < .8;
  const dist = z => lerp(need(narrow() ? A.wide[1] : A.wide[0]), Math.max(A.near[0], need(narrow() ? A.near[2] : A.near[1])), z);
  const range = () => { const hv = 2 * TAN * dist(0), top = A.top + (narrow() ? 2.4 : 1.3) - hv / 2, bot = A.bottom + hv / 2 - (narrow() ? 3.5 : 0); return bot > top ? [(top + bot) / 2, (top + bot) / 2] : [bot, top]; };
  const words = () => {
    const over = grid && !to.z, it = items[index]; el.classList.toggle('g3-over', !!over); el.classList.toggle('g3-in', !!to.z);
    $('h2').textContent = over ? 'The work' : it ? it.title : 'Coming soon';
    $('p').textContent = over ? (matchMedia('(pointer:coarse)').matches ? 'Tap a bay to step in.' : 'Click a bay to step in. Hold and drag to look around.') : it ? (to.z ? it.desc || it.short || '' : it.short || it.desc) : 'This spot is waiting for the next project. It could be yours.';
    $('.g3-more').innerHTML = !over && it && to.z ? [it.story && `<p>${esc(it.story)}</p>`, it.specs && `<p class="g3-spec">${esc(it.specs)}</p>`, it.price && `<p class="g3-spec">${esc(it.price)}</p>`, `<div class="g3-links">${onPhotos && it.images?.length ? `<button type="button" class="g3-pics">See photos (${it.images.length})</button>` : ''}<button type="button" class="g3-sim">Want something similar?</button>${/^https:/.test(it.etsy ?? '') ? `<a href="${esc(it.etsy)}" target="_blank" rel="noopener">Buy on Etsy</a>` : ''}</div>`].filter(Boolean).join('') : '';
    $('.g3-ask').textContent = it ? 'Ask about this' : 'Start yours'; $('.g3-ask').hidden = !!over;
    ui.querySelector('.g3-ctl span').textContent = over ? `${items.length} project${items.length === 1 ? '' : 's'}` : `${index + 1} / ${n}`;
    bAll.hidden = !to.z; bAll.textContent = grid ? 'See all' : 'Step back'; wake(1500);
  };
  const goTo = (i, z = grid ? 1 : to.z) => { index = clamp(i, 0, n - 1); to.i = index; to.z = z; if (grid && z) { const p = A.spot(index); to.x = p.x; to.y = p.y; } words(); };
  const overview = () => { to.z = 0; if (grid) { to.x = 0; to.y = clamp(A.spot(index).y, ...range()); } words(); };
  // The arrow under the wall: first to the bottom row, whole view; false once it's (nearly) there, so the page can move on.
  const down = () => { const y = grid ? range()[0] : 0; if (!grid || !to.z && to.y - y < .3 && Math.abs(cur.y - y) < 1) return false; to.z = 0; to.x = 0; to.y = y; from = null; words(); return true; };
  const step = d => { if (grid && !to.z) goTo(index, 1); else goTo(index + d); };
  // where a drag or wheel began. A short, clear move goes on to the next one instead of springing back.
  let from = null; const begin = () => { from ??= { ...to, index }; };
  const settle = () => {
    const f = from; from = null;
    if (f && !grid) { const m = to.i - f.i; if (Math.abs(m) > .1) return goTo(m > 0 ? Math.max(Math.round(to.i), f.index + 1) : Math.min(Math.round(to.i), f.index - 1)); }
    if (f && grid && to.z) { const c = A.nearest(to.x, to.y), mx = to.x - f.x, my = to.y - f.y, col = f.index % 3; if (c === f.index) { if (Math.abs(my) > .4 && Math.abs(my) >= Math.abs(mx)) { const j = f.index + (my < 0 ? 3 : -3); if (j >= 0 && j < n) return goTo(j); } else if (Math.abs(mx) > .4) { const k = mx > 0 ? 1 : -1; if (col + k >= 0 && col + k < 3) return goTo(f.index + k); } } }
    if (!grid) goTo(Math.round(to.i)); else if (to.z) goTo(A.nearest(to.x, to.y));
  };
  /** Move by a drag or wheel distance in pixels. Returns what couldn't be used, so the page can scroll with it. */
  const move = (dx, dy) => {
    let rest = 0; const u = 2 * TAN * dist(cur.z) / H;
    if (!grid) { const v = to.i - dy / H * 1.5 - dx / W * 1.6; to.i = clamp(v, -.15, n - .85); if (v !== to.i) rest = dy; index = clamp(Math.round(to.i), 0, n - 1); }
    else { const b = A.bounds, r = to.z ? [b.y0, b.y1] : range(), v = to.y + dy * u, k = to.z ? 1 : .5; to.y = clamp(v, ...r); if (Math.abs(v - to.y) > .001) rest = dy; to.x = clamp(to.x - dx * u, b.x0 * k, b.x1 * k); if (to.z) index = A.nearest(to.x, to.y); }
    words(); return rest;
  };
  $('.g3-more').onclick = e => { const it = items[index]; if (e.target.closest('.g3-sim')) onSimilar?.(it); else if (e.target.closest('.g3-pics')) onPhotos?.(it); else if (e.target.closest('a')) onEtsy?.(it); };
  bPrev.onclick = () => step(-1); bNext.onclick = () => step(1); bAll.onclick = overview;
  $('.g3-ask').onclick = () => { const it = items[index]; it ? onAsk?.(it) : onStart?.(); };

  // hold and drag: left or middle button, or a finger. A press that doesn't move is a click.
  let d = null;
  on(ren.domElement, 'mousedown', e => { if (e.button === 1 && mine(e)) e.preventDefault(); });
  on(ren.domElement, 'pointerdown', e => { if (e.button > 1 || d || !mine(e)) return; el.focus({ preventScroll: true }); ren.domElement.setPointerCapture(e.pointerId); d = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, far: 0, vx: 0, vy: 0, t: performance.now() }; });
  on(ren.domElement, 'pointermove', e => {
    const r = el.getBoundingClientRect(); px = (e.clientX - r.left) / r.width - .5; py = (e.clientY - r.top) / r.height - .5; wake();
    if (!d || e.pointerId !== d.id) { if (e.pointerType === 'mouse') ren.domElement.style.cursor = hit(e) >= 0 ? 'pointer' : mine(e) ? 'grab' : 'default'; return; }
    const dx = e.clientX - d.x, dy = e.clientY - d.y, t = performance.now(), dt = Math.max(8, t - d.t); d.far = Math.max(d.far, Math.hypot(e.clientX - d.x0, e.clientY - d.y0));
    if (d.far < 6) return; begin();
    ren.domElement.style.cursor = 'grabbing'; d.x = e.clientX; d.y = e.clientY; d.t = t; d.vx = lerp(d.vx, dx / dt, .4); d.vy = lerp(d.vy, dy / dt, .4);
    const rest = move(dx, dy); if (rest && e.pointerType === 'touch') { if (onEdge) d.rest = (d.rest ?? 0) + rest; else scrollBy({ top: -rest, behavior: 'instant' }); }
  });
  const up = e => { if (!d || e.pointerId !== d.id) return; const g = d; d = null; ren.domElement.style.cursor = ''; if (e.type === 'pointercancel') return settle(); if (g.far < 6) { const i = hit(e); if (i >= 0) goTo(i, i === index && to.z ? 0 : grid || i === Math.round(to.i) ? 1 : to.z), grid && !to.z && overview(); return; } if (onEdge && !to.z && Math.abs(g.rest ?? 0) > 50) return onEdge(g.rest > 0 ? -1 : 1); if (performance.now() - g.t < 90) move(g.vx * 180, g.vy * 180); settle(); };
  on(ren.domElement, 'pointerup', up); on(ren.domElement, 'pointercancel', up); on(ren.domElement, 'auxclick', e => e.preventDefault());
  if (wheel) on(ren.domElement, 'wheel', e => { if (e.ctrlKey || !mine(e)) return; const k = e.deltaMode ? 30 : 1, dy = clamp(e.deltaY * k, -160, 160); begin(); const rest = move(0, -dy * (grid && !to.z ? 1.5 : .7)); if (!rest) e.preventDefault(); clearTimeout(idle); idle = setTimeout(settle, 220); }, { passive: false });
  on(el, 'keydown', e => { const k = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: grid ? 3 : 1, ArrowUp: grid ? -3 : -1 }[e.key]; if (k) { e.preventDefault(); if (Math.abs(k) === 3 && !to.z) { move(0, -k * 90); } else if (Math.abs(k) === 3) { if (index + k >= 0 && index + k < n) goTo(index + k); } else step(k); } else if (e.key === 'Escape' && to.z) overview(); else if (e.key === 'Enter' && e.target === el) goTo(index, 1); });
  const v = new T.Vector3(), ndc = e => { const r = el.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2, cam]; }, hit = e => A.hit(...ndc(e), index), mine = e => e.pointerType === 'touch' || !A.inside || A.inside(...ndc(e));

  const size = () => { const w = el.clientWidth, h = el.clientHeight, p = Math.min(devicePixelRatio, w < 700 ? 1.6 : 1.75) * (slow ? .7 : 1); if (w === W && h === H && p === pr) return; const first = !W; W = w; H = h; pr = p; ren.setPixelRatio(p); ren.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (grid && !to.z) { to.y = clamp(first ? 99 : to.y, ...range()); if (first) cur.y = to.y; } };
  const q = new T.Quaternion(), pq = new T.Quaternion();
  function frame(t) {
    if (!vis || !ready || t > awake) { running = false; return; }
    requestAnimationFrame(frame); const raw = t - last, dt = Math.min(.05, raw / 1000); last = t; size();
    if (++frames > 40 && !slow && raw < 200) { frame.avg = lerp(frame.avg ?? 16, raw, .05); if (frame.avg > 30) slow = 1; } // struggling device: fewer pixels, same picture
    const k = RM ? 1 : 1 - Math.exp(-dt * (d ? 16 : 4.2)); let far = 0; for (const a in cur) { far += Math.abs(to[a] - cur[a]); cur[a] = lerp(cur[a], to[a], k); } if (far > .002) awake = Math.max(awake, t + 300);
    cx = lerp(cx, RM ? 0 : px, .06); cy = lerp(cy, RM ? 0 : py, .06);
    const nw = narrow(), { c, at, shift } = A.view(cur, { d: dist(cur.z), narrow: nw, hv: 2 * TAN * dist(cur.z), cx, cy }); A.tick?.(cur, t); s.fog.near = Math.max(A.fog[0], dist(cur.z) + A.fog[1]); s.fog.far = s.fog.near + A.fog[2];
    const sh = nw ? 0 : W * shift; if (Math.abs(sh) > .5) cam.setViewOffset(W, H, -sh, 0, W, H); else cam.clearViewOffset();
    cam.position.set(...c); cam.lookAt(...at);
    bill.forEach(g => { if (g.userData.flat) pq.identity(); else g.parent.getWorldQuaternion(pq).invert(); g.getWorldPosition(v); q.setFromAxisAngle(T.Object3D.DEFAULT_UP, Math.atan2(c[0] - v.x, c[2] - v.z)); g.quaternion.copy(pq.multiply(q)); });
    ren.render(s, cam);
  }
  const io = new IntersectionObserver(([e]) => { vis = e.isIntersecting; if (vis) wake(3000); }, { rootMargin: '80px' }); io.observe(el);
  const ro = new ResizeObserver(() => wake(400)); ro.observe(el);
  words();
  return {
    goTo, overview, step, down,
    setProgress(p) { if (grid) { if (!to.z) { const [a, b] = range(); to.y = lerp(b, a, clamp(p, 0, 1)); } } else { to.i = clamp(p, 0, 1) * (n - 1); index = Math.round(to.i); words(); } wake(); },
    destroy() { gone = true; clearTimeout(lost); ac.abort(); io.disconnect(); ro.disconnect(); vis = false; s.traverse(o => { o.geometry?.dispose(); [o.material].flat().forEach(m => m?.map?.dispose()); }); ren.dispose(); ren.domElement.remove(); ui.remove(); },
    _jump(i, z) { size(); if (z || !grid) goTo(i, z); else overview(); Object.assign(cur, to); wake(4000); }, _info: () => ren.info.render,
  };
}
