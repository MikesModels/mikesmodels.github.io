// Realistic building blocks for the second round of galleries: machined metal, bolts, edge-lit drawing panels.
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
const tex = (c, rx = 1, ry = 1, srgb) => { const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; if (srgb) t.colorSpace = T.SRGBColorSpace; return t; };
const brushed = canvas(512, 512, (g, w, h) => { g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { const v = 95 + rnd() * 110 | 0; g.strokeStyle = `rgba(${v},${v},${v},.35)`; const y = rnd() * h, x = rnd() * w; g.beginPath(); g.moveTo(x - 160, y); g.lineTo(x + 160, y); g.stroke(); } });
const worn = canvas(512, 512, (g, w, h) => {
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 240; i++) { const x = rnd() * w, y = rnd() * h, r = 12 + rnd() * 70, d = g.createRadialGradient(x, y, 0, x, y, r), v = rnd() > .5 ? 210 : 70; d.addColorStop(0, `rgba(${v},${v},${v},.13)`); d.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = d; g.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(230,230,230,${.05 + rnd() * .15})`; g.beginPath(); const x = rnd() * w, y = rnd() * h; g.moveTo(x, y); g.lineTo(x + rnd() * 50 - 25, y + rnd() * 14 - 7); g.stroke(); }
});
const metal = (color, roughness, metalness = 1, map = brushed, bump = .4) => new T.MeshStandardMaterial({ color, metalness, roughness, roughnessMap: tex(map, 1, 1), bumpMap: tex(map, 1, 1), bumpScale: bump });
const glow = (hex, k) => new T.MeshBasicMaterial({ color: new T.Color(hex).multiplyScalar(k), fog: false });
export const M = {
  alu: metal(0xc3ccd6, .5), steel: metal(0x8794a3, .52), chrome: new T.MeshStandardMaterial({ color: 0xe8eef5, metalness: 1, roughness: .1 }),
  graphite: metal(0x46525f, .78, .85, worn, .5), dark: metal(0x1c2530, .8, .7, worn, .6), panel: metal(0x34465c, .95, .55, worn, .9), panel2: metal(0x243242, .9, .6, worn, .9),
  rubber: new T.MeshStandardMaterial({ color: 0x0b0f15, roughness: .75 }), orange: new T.MeshPhysicalMaterial({ color: 0xf26b1d, roughness: .42, clearcoat: .6, clearcoatRoughness: .3 }),
  off: new T.MeshStandardMaterial({ color: 0x2a4468, roughness: .4 }),
  top: new T.MeshPhysicalMaterial({ color: 0x101c2e, roughness: .22, metalness: .1, clearcoat: 1, clearcoatRoughness: .12 }),
  led: glow(0xdcebff, 2.6), blue: glow(0x3f8dff, 2.2), amber: glow(0xff8a3c, 1.8),
};
export const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = !m.isMeshBasicMaterial; return o; };
export const rbox = (w, h, d, m, x, y, z, r = .03) => mesh(new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), m, x, y, z);
export const cyl = (r, h, m, x = 0, y = 0, z = 0, s = 32) => mesh(new T.CylinderGeometry(r, r, h, s), m, x, y, z);
/** Turned part: every profile segment gets its own surface, so machined edges stay crisp. */
export function lathe(pts, m, seg = 72, a0 = 0, a1 = Math.PI * 2) {
  const g = new T.Group();
  for (let i = 1; i < pts.length; i++) { const o = mesh(new T.LatheGeometry([new T.Vector2(...pts[i - 1]), new T.Vector2(...pts[i])], seg, a0, a1), m); g.add(o); }
  return g;
}
/** A band with chamfered edges, r outside, from y0 to y1. */
export const ring = (r, y0, y1, m, c = .03, r0 = .1, seg = 72) => lathe([[r0, y0], [r - c, y0], [r, y0 + c], [r, y1 - c], [r - c, y1], [r0, y1]], m, seg);
export const between = (a, b, r, m, s = 20, r2 = r) => { const A = new T.Vector3(...a), B = new T.Vector3(...b), o = mesh(new T.CylinderGeometry(r2, r, A.distanceTo(B), s), m); o.position.copy(A).lerp(B, .5); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.sub(A).normalize()); return o; };
export const tube = (pts, r, m, n = 40) => mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), n, r, 10), m);
export const boltRing = (R, y, n, m = M.alu, s = .035, up = true) => { const g = new T.Group(); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; if (up) g.add(cyl(s, .035, m, R * Math.sin(a), y, R * Math.cos(a), 6)); else { const b = cyl(s, .035, m, R * Math.sin(a), y, R * Math.cos(a), 6); b.rotation.set(Math.PI / 2, 0, -a, 'YXZ'); b.rotation.set(Math.PI / 2, a, 0, 'YXZ'); g.add(b); } } return g; };
/** Flat plate cut from a profile, with bevelled edges and cut-outs. pts/holes are [x, y]. */
export function plate(pts, holes, t, m, bevel = .015) {
  const s = new T.Shape(pts.map(p => new T.Vector2(...p)));
  holes.forEach(h => s.holes.push(h.r ? new T.Path().absarc(h.x, h.y, h.r, 0, Math.PI * 2, true) : new T.Path(h.map(p => new T.Vector2(...p)))));
  const g = new T.ExtrudeGeometry(s, { depth: t - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 20 }); g.translate(0, 0, -t / 2 + bevel);
  return mesh(g, m);
}
export function frame(w, h, b, d, m, r = .14) { // rounded frame, opening w x h, border b
  const rr = (P, W, H, R) => { const x = -W / 2, y = -H / 2; P.moveTo(x + R, y); P.lineTo(x + W - R, y); P.quadraticCurveTo(x + W, y, x + W, y + R); P.lineTo(x + W, y + H - R); P.quadraticCurveTo(x + W, y + H, x + W - R, y + H); P.lineTo(x + R, y + H); P.quadraticCurveTo(x, y + H, x, y + H - R); P.lineTo(x, y + R); P.quadraticCurveTo(x, y, x + R, y); return P; };
  const s = rr(new T.Shape(), w + b * 2, h + b * 2, r + b); s.holes.push(rr(new T.Path(), w, h, r));
  const g = new T.ExtrudeGeometry(s, { depth: d - .06, bevelThickness: .03, bevelSize: .03, bevelSegments: 2, curveSegments: 8 }); g.translate(0, 0, -d / 2 + .03);
  return mesh(g, m);
}
/** Merge everything static under root into one mesh per material: far fewer draws, so phones keep up. */
export function bake(root) {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), by = new Map(), gone = [];
  root.traverse(o => { if (!o.isMesh || o.userData.keep || Array.isArray(o.material)) return; let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); g.clearGroups(); g.applyMatrix4(inv.clone().multiply(o.matrixWorld)); (by.get(o.material) ?? by.set(o.material, []).get(o.material)).push(g); gone.push(o); });
  gone.forEach(o => o.removeFromParent()); by.forEach((gs, m) => root.add(mesh(mergeGeometries(gs), m)));
  return root;
}
const halo = tex(canvas(256, 256, (g) => { const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(.35, 'rgba(255,255,255,.28)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }));
const shaft = tex(canvas(128, 256, (g, w, h) => { for (let y = 0; y < h; y++) { const k = (1 - y / h) ** 1.4, half = w * (.16 + .32 * y / h), r = g.createLinearGradient(w / 2 - half, 0, w / 2 + half, 0); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(.5, `rgba(255,255,255,${.5 * k})`); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, y, w, 1); } }));
const add = (map, color, opacity) => new T.MeshBasicMaterial({ map, color, opacity, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false, side: T.DoubleSide });
/** Soft light: a flat glow, or a visible beam from above. No post-processing, so it's cheap. */
export const glowPlane = (w, h, color, o, beam) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), add(beam ? shaft : halo, color, o)); m.userData.keep = true; m.renderOrder = 3; return m; };
/** An edge-lit acrylic panel with the technical drawing engraved in light. Origin at the middle of its bottom edge. */
export function panel([src, name], w, h, wake = () => {}) {
  const g = new T.Group(), W = 512, H = Math.round(512 * h / w), c = canvas(W, H, () => {}), x = c.getContext('2d'), t = tex(c, 1, 1, true); t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
  const base = i => {
    x.clearRect(0, 0, W, H); x.strokeStyle = 'rgba(150,195,255,.16)'; x.lineWidth = 1; for (let k = 32; k < W; k += 32) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k, H); x.stroke(); } for (let k = 32; k < H; k += 32) { x.beginPath(); x.moveTo(0, k); x.lineTo(W, k); x.stroke(); }
    x.strokeStyle = 'rgba(215,232,255,.9)'; x.lineWidth = 3; const m = 22, l = 46; for (const [a, b, p, q] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) { x.beginPath(); x.moveTo(a + p * l, b); x.lineTo(a, b); x.lineTo(a, b + q * l); x.stroke(); }
    if (i) { const k = Math.min((W - 90) / i.width, (H - 170) / i.height); x.drawImage(i, (W - i.width * k) / 2, (H - 64 - i.height * k) / 2, i.width * k, i.height * k); }
    x.fillStyle = '#fff'; x.font = '700 40px "Barlow Condensed"'; x.textAlign = 'center'; x.fillText(name.toUpperCase(), W / 2, H - 38); t.needsUpdate = true; wake(600);
  };
  Promise.all([img(src), document.fonts.load('700 40px "Barlow Condensed"')]).then(([i]) => base(i));
  const pane = new T.Mesh(new RoundedBoxGeometry(w, h, .04, 2, .015), new T.MeshLambertMaterial({ color: 0x1c57b8, emissive: 0x0c2f70, emissiveIntensity: .6, transparent: true, opacity: .74 }));
  const art = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false })); art.position.z = .026;
  pane.renderOrder = 1; art.renderOrder = 2; pane.userData.keep = art.userData.keep = true;
  const p = new T.Group(); p.position.y = h / 2; p.add(pane, art); g.add(p);
  g.add(rbox(w * .74, .1, .13, M.graphite, 0, -.01, 0), rbox(w + .01, .014, .046, M.led, 0, .004, 0, .005), rbox(.012, h, .046, M.blue, -w / 2, h / 2, 0, .004), rbox(.012, h, .046, M.blue, w / 2, h / 2, 0, .004));
  for (const s of [-1, 1]) { const b = cyl(.022, .02, M.alu, s * w * .3, -.01, .07, 6); b.rotation.x = Math.PI / 2; g.add(b); }
  return g;
}
/** Dark studio with long softboxes, so metal shows real highlights. */
export function studio(ren, tint = 0x9cc4ff) {
  const s = new T.Scene(); s.background = new T.Color(0x070b11);
  const soft = (w, h, x, y, z, c, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  soft(2.2, 14, -9, 1, 5, 0xffffff, 9); soft(1.2, 14, 9, 1, 4, tint, 9); soft(10, 5, 0, 10, 3, 0xffffff, 5); soft(.7, 12, -4, 0, -9, tint, 6); soft(.7, 12, 5, 0, -8, 0xffffff, 5); soft(14, .5, 0, -2, 10, 0xffffff, 3); soft(12, 6, 0, -10, 0, 0x16305c, 1.4); soft(3, 1, 7, -3, 8, 0xff9a55, 4);
  return new T.PMREMGenerator(ren).fromScene(s, .015).texture;
}
const cache = {};
export const img = u => cache[u] ??= new Promise((r, no) => { const i = new Image(); if (/^https?:/.test(u)) i.crossOrigin = 'anonymous'; i.onload = () => r(i); i.onerror = no; i.src = /^https?:/.test(u) ? u + (u.includes('?') ? '&' : '?') + '3d' : u; });
const blob = tex(canvas(128, 128, g => { const r = g.createRadialGradient(64, 64, 4, 64, 64, 62); r.addColorStop(0, 'rgba(2,6,12,.85)'); r.addColorStop(1, 'rgba(2,6,12,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }));
/** Wireframe cube: an empty spot, or a photo that couldn't load. */
export function ghost(y) { const e = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(.85, .85, .85)), new T.LineBasicMaterial({ color: 0x4d8fe8, transparent: true, opacity: .7 })); e.position.y = y + .1; e.rotation.y = .6; return e; }
/** What stands on a shelf: the model with no background, or its photo as a framed print when there's no cutout yet. */
export function product(it, k, bill, wake, flat) {
  const g = new T.Group(), src = it.cutout ?? it.images?.[0], h = (it.cutout ? it.height ?? 1.75 : 1.7) * k; if (flat) g.userData.flat = 1;
  if (src) img(src).then(i => {
    const t = new T.Texture(i); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; const w = Math.min(h * i.width / i.height, 2.1), H = w * i.height / i.width;
    const m = mesh(new T.PlaneGeometry(w, H), new T.MeshBasicMaterial({ map: t, transparent: !!it.cutout, alphaTest: it.cutout ? .4 : 0, toneMapped: false, fog: false }), 0, H / 2 - .02, 0); m.castShadow = true; m.receiveShadow = false;
    if (!it.cutout) { m.position.set(0, H / 2 + .12, .035); g.add(rbox(w + .1, H + .1, .05, M.graphite, 0, H / 2 + .12, 0)); }
    const b = new T.Mesh(new T.PlaneGeometry(w * 1.5, Math.max(.5, w * .55)), new T.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false })); b.rotation.x = -Math.PI / 2; b.position.y = .012; g.add(m, b); wake(600);
  }).catch(() => { g.add(ghost(.55 * k)); wake(600); }); else g.add(ghost(.55 * k));
  bill.push(g); return g;
}
/** Faint reflection of a standing model in the platform's gloss. */
export function mirror(it, k, r, bill, wake) {
  const g = new T.Group(), o = new T.Group(); if (!it.cutout) return o; const h = (it.height ?? 1.75) * k;
  img(it.cutout).then(i => {
    const t = new T.Texture(i); t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; const w = h * i.width / i.height, geo = new T.PlaneGeometry(w, h, 1, 6), n = geo.attributes.position.count, a = new Float32Array(n * 4);
    for (let j = 0; j < n; j++) a.set([1, 1, 1, Math.max(0, .34 - (geo.attributes.position.getY(j) / h + .5) * .8)], j * 4); geo.setAttribute('color', new T.BufferAttribute(a, 4));
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ map: t, vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: T.DoubleSide, stencilWrite: true, stencilRef: 1, stencilFunc: T.EqualStencilFunc })); m.scale.y = -1; m.position.y = -h / 2 + .02; m.renderOrder = -1; g.add(m); wake(600);
  }).catch(() => {});
  const mask = new T.Mesh(new T.CircleGeometry(r, 64), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilZPass: T.ReplaceStencilOp })); mask.rotation.x = -Math.PI / 2; mask.position.y = .006; mask.renderOrder = -2;
  bill.push(g); o.add(mask, g); return o;
}
/** Round display platform. Its glossy top shows a faint reflection of whatever stands on it. */
export function platform(r, h = .2) {
  const g = new T.Group();
  g.add(lathe([[.2, -h], [r - .16, -h], [r - .02, -h + .09], [r, -h + .1], [r, -.035], [r - .03, 0], [r - .07, 0]], M.alu, 96), lathe([[r - .07, 0], [r - .07, -.012], [r - .1, -.012]], M.led, 96), lathe([[r - .1, -.012], [r - .1, .002], [0, .002]], M.top, 96), lathe([[r + .004, -.085], [r + .004, -.06]], M.orange, 96));
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, b = rbox(.05, .1, r * .62, M.graphite, Math.sin(a) * r * .52, -h - .04, Math.cos(a) * r * .52, .015); b.rotation.y = a; g.add(b); }
  g.add(ring(r * .3, -h - .16, -h, M.graphite), boltRing(r * .24, -h - .17, 8));
  return g;
}
/** Lights and air. Returns the key light, which follows the camera so shadows stay sharp. */
export function light(s, ren, { fog, near, far, key, phone, later = f => f() }) {
  s.background = new T.Color(fog); s.fog = new T.Fog(fog, near, far); later(() => { s.environment = studio(ren); }); s.environmentIntensity = .85; ren.toneMappingExposure = 1.12;
  const k = new T.DirectionalLight(0xf3f7ff, key); k.castShadow = true; k.shadow.mapSize.setScalar(phone ? 1024 : 2048); Object.assign(k.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, far: 30 }); k.shadow.bias = -.0004; k.shadow.normalBias = .02; k.shadow.radius = 5;
  const rim = new T.DirectionalLight(0x5b9dff, 1.6); rim.position.set(6, 3, -6); s.add(k, k.target, rim); k.aim = (x, y) => { k.position.set(x - 4.5, y + 9, 8); k.target.position.set(x, y, 0); }; k.aim(0, 0); return k;
}
export { rnd, tex, canvas };
