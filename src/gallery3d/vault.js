// G5: a bank of lit display bays, three wide and as many rows as it needs, standing in a dark hall.
import * as T from 'three';
import { ghost, M, mesh, rbox, cyl, ring, between, frame, platform, product, mirror, light, bake, glowPlane, panel, rnd, tex, canvas } from './parts.js';
const PI = Math.PI, W = 3.9, H = 4, D = 2, ROW = 5.3, at = (o, x, y, z, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; return o; };

const gridTex = (a, b, c, line) => tex(canvas(512, 512, (g, w, h) => {
  const d = g.createRadialGradient(256, 90, 10, 256, 190, 400); d.addColorStop(0, a); d.addColorStop(.45, b); d.addColorStop(1, c); g.fillStyle = d; g.fillRect(0, 0, w, h);
  for (let i = 0; i <= 16; i++) { g.strokeStyle = `rgba(170,205,255,${(i % 4 ? .1 : .26) * line})`; g.lineWidth = i % 4 ? 1 : 1.6; g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, h); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke(); }
}), 1, 1, true);
/** The name plate on the base under each bay. */
function namePlate(i, it, wake) {
  const c = canvas(1024, 200, () => {}), t = tex(c, 1, 1, true), g = c.getContext('2d'); t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
  Promise.all([document.fonts.load('700 92px "Barlow Condensed"'), document.fonts.load('400 48px Barlow')]).then(() => {
    g.fillStyle = it ? '#f26b1d' : '#3c5375'; g.fillRect(0, 0, 10, 200); g.textBaseline = 'alphabetic'; g.fillStyle = it ? '#ffffff' : '#7f9cc4'; g.font = '700 98px "Barlow Condensed"'; g.fillText((it?.title ?? 'Coming soon').toUpperCase(), 44, it?.short ? 98 : 134, 850);
    if (it?.short) { g.fillStyle = '#bcd2f0'; g.font = '400 52px Barlow'; g.fillText(it.short, 46, 172, 940); }
    g.textAlign = 'right'; g.fillStyle = it ? '#7fb0f5' : '#3f5b84'; g.font = '700 64px "Barlow Condensed"'; g.fillText(String(i + 1).padStart(2, '0'), 1006, 72); t.needsUpdate = true; wake(600);
  });
  const m = new T.Mesh(new T.PlaneGeometry(3.24, .633), new T.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, fog: false })); m.renderOrder = 2; return m;
}

export function vault({ s, ren, bill, items, wake, phone, later }) {
  const rows = Math.max(3, Math.ceil(items.length / 3)), count = rows * 3, X = i => (i % 3 - 1) * W, Y = i => -Math.floor(i / 3) * ROW, base = -(rows - 1) * ROW, floorY = base - 1.75;
  const sun = light(s, ren, { fog: 0x050d1a, near: 15, far: 46, key: 1.7, phone, later });
  const lit = gridTex('#3a82e6', '#1a50ab', '#0b2452', 1), dim = gridTex('#163a73', '#0d254d', '#071429', .7);
  const back = (map, k) => new T.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: k, roughness: .55, metalness: .1 }), B1 = back(lit, .5), B0 = back(dim, .35);

  const row = (j, flip) => {
    const root = new T.Group(), st = new T.Group(), top = j === 0; root.add(st); root.position.y = -j * ROW;
    if (top) st.add(rbox(W * 3 + .9, .42, D + .6, M.graphite, 0, H + .46, -.6, .07), rbox(W * 3 + .92, .05, .05, M.orange, 0, H + .3, .72, .01), rbox(W * 3 - 1, .16, .3, M.dark, 0, H + .74, .1));
    for (const q of [-1, 1]) { // side frame, with a conduit run and clamps
      st.add(rbox(.4, ROW, D + .5, M.graphite, q * (W * 1.5 + .2), H + .3 - ROW / 2, -.6, .06), rbox(.03, ROW, .05, M.blue, q * (W * 1.5 + .2), H + .3 - ROW / 2, .66, .008));
      for (const [k, r] of [[.6, .09]]) st.add(cyl(r, ROW, r > .08 ? M.alu : M.rubber, q * (W * 1.5 + k), H + .3 - ROW / 2, -.2, 18)); st.add(rbox(.4, .16, .3, M.graphite, q * (W * 1.5 + .58), 1.9, -.2));
    }
    // the base strip: name plates sit here
    st.add(rbox(W * 3 + .1, .98, D + .5, M.dark, 0, -.6, -.52, .07), rbox(W * 3 + .1, .035, .05, M.led, 0, -.13, .74, .01));
    for (let c = 0; c < 3; c++) {
      const i = j * 3 + c, it = items[i], g = at(new T.Group(), X(i), 0, 0), led = it ? M.led : M.off; st.add(g);
      g.add(at(frame(W - .56, H - .3, .26, .42, M.alu, .16), 0, H / 2 + .06, .3), at(frame(W - .6, H - .34, .02, .1, led, .14), 0, H / 2 + .06, .13));
      for (const x of [-1, 1]) for (const y of [.4, 3.7]) { const b = cyl(.04, .04, M.graphite, x * (W / 2 - .14), y, .52, 6); b.rotation.x = PI / 2; g.add(b); }
      g.add(mesh(new T.PlaneGeometry(W - .3, H), it ? B1 : B0, 0, H / 2, -1.5), rbox(W, .1, D, M.dark, 0, -.05, -.6), rbox(W, .1, D, M.dark, 0, H + .1, -.6), rbox(W - .9, .03, .8, led, 0, H + .02, -.6));
      for (const q of [-1, 1]) { g.add(rbox(.1, H, D, M.panel2, q * (W / 2 - .14), H / 2, -.6));  g.add(rbox(.03, H - .8, .04, it ? M.blue : M.off, q * (W / 2 - .19), H / 2, -1.05, .008)); }
      g.add(rbox(3.44, .74, .06, M.panel2, 0, -.6, .74, .03));
      g.add(at(platform(1.0, .16), 0, .3, -.45), ring(.62, 0, .14, M.graphite, .03, .1));
      (it?.drawings ?? []).slice(0, 2).forEach((d, k) => { const q = k ? 1 : -1; g.add(at(panel(d, 1.0, 1.32, wake), q * 1.02, 2.22, -.95, -q * .3), between([q * 1.02, 2.2, -.98], [q * 1.02, 2.02, -1.5], .035, M.alu), rbox(.24, .24, .08, M.graphite, q * 1.02, 2.0, -1.46)); });
      if (!it) { const e = ghost(.85); e.position.x = X(i); e.position.z = -.45; root.add(e, at(glowPlane(2.4, 2.4, 0x3a7de0, .16), X(i), .95, -.5)); }
      else {
        root.add(at(product(it, .95, bill, wake, flip), X(i), .31, -.45)); if (!flip) root.add(at(mirror(it, .95, .9, bill, wake), X(i), .305, -.45));
        root.add(at(glowPlane(3.1, 3.7, 0x7fb2ff, .2, true), X(i), H / 2 + .1, -.7));
      }
      root.add(at(namePlate(i, it, wake), X(i), -.6, .785));
    }
    bake(st); return root;
  };
  for (let j = 0; j < rows; j++) later(() => s.add(row(j))); // one merged piece per row, so rows out of view cost nothing
  later(() => { const last = new T.Group(); last.add(row(rows - 1, true)); last.scale.y = -1; last.position.y = floorY * 2; s.add(last); }); // its reflection in the floor

  // the hall behind and around it
  const hall = new T.Group(), top = 13, tall = top - floorY + 4;
  for (let i = -5; i <= 5; i++) { if (Math.abs(i) < 1) continue; const x = i * 4.6, z = -9 - (Math.abs(i) % 2) * 2.2; hall.add(rbox(3.6, tall, .7, M.panel, x, (top + floorY) / 2, z, .1), rbox(.09, tall, .1, i % 2 ? M.blue : M.off, x + 2.1, (top + floorY) / 2, z + .5, .02)); for (let y = floorY + 2; y < top; y += 3.4) hall.add(rbox(2.7, 2.6, .12, M.panel2, x, y, z + .4, .06)); }
  bake(hall); hall.children.forEach(o => o.castShadow = false); s.add(hall);
  for (const x of [-9.5, 9.5]) for (let j = 0; j < rows; j += 2) s.add(at(glowPlane(6, 12, 0x4d8ff0, .16, true), x, 3 - j * ROW, -5));
  s.add(at(glowPlane(38, 26, 0x1f59b8, .28), 0, 0, -12), at(glowPlane(38, 26, 0x1f59b8, .22), 0, base, -12));
  const tiles = tex(canvas(512, 512, (g, w, h) => { g.fillStyle = '#101b2a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { const x = rnd() * w, y = rnd() * h, r = 40 + rnd() * 90, d = g.createRadialGradient(x, y, 0, x, y, r); d.addColorStop(0, 'rgba(50,80,125,.16)'); d.addColorStop(1, 'rgba(50,80,125,0)'); g.fillStyle = d; g.fillRect(0, 0, w, h); } g.strokeStyle = '#04080e'; g.lineWidth = 5; g.strokeRect(0, 0, w, h); g.strokeStyle = 'rgba(120,165,230,.22)'; g.lineWidth = 1.5; g.strokeRect(5, 5, w - 10, h - 10); }), 18, 16, true);
  const fl = new T.Mesh(new T.PlaneGeometry(46, 40), new T.MeshStandardMaterial({ map: tiles, transparent: true, opacity: .82, roughness: .3, metalness: .4, envMapIntensity: .5 })); fl.rotation.x = -PI / 2; fl.position.set(0, floorY, 4); fl.receiveShadow = true; fl.renderOrder = -3; s.add(fl);

  const v = new T.Vector3(), MID = 1.72;
  return {
    grid: true, fog: [15, -1, 31], count, top: H + .7, bottom: floorY - .3, wide: [15.2, 12.3], near: [7.7, 5.4, 4.05],
    bounds: { x0: -W, x1: W, y0: base + MID, y1: MID },
    spot: i => ({ x: X(i), y: Y(i) + MID }),
    nearest: (x, y) => Math.max(0, Math.min(rows - 1, Math.round((MID - y) / ROW))) * 3 + Math.max(0, Math.min(2, Math.round(x / W) + 1)),
    hit(x, y, cam) { v.set(x, y, .5).unproject(cam).sub(cam.position); const k = (.3 - cam.position.z) / v.z, a = cam.position.x + v.x * k, b = cam.position.y + v.y * k; if (Math.abs(a) > W * 1.5 || b > H + .3 || b < base - 1.1) return -1; return Math.floor((H + .3 - b) / ROW) * 3 + Math.min(2, Math.floor(a / W + 1.5)); },
    view({ x, y, z }, { d, narrow, hv, cx, cy }) { const low = narrow ? hv * .12 * z : 0; return { at: [x, y - low, -.6 * z], c: [x + (narrow ? 0 : 1.1) * (1 - z) + z * .55 + cx * (3.2 - z * 1.6), y - low + .5 + (1 - z) * .5 - cy * (1.6 - z * .8), d], shift: .11 * z }; },
    tick({ y }) { sun.aim(0, y); },
  };
}
