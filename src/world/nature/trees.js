// Gerador de vegetação: tufos de folhagem (para cozer em cartões) e malhas de árvores portuguesas em dois níveis de detalhe.
import { BufferGeometry, BufferAttribute, Float32BufferAttribute } from 'three';

export const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const { PI, sin, cos, sqrt, min, max, abs, pow } = Math, TAU = PI * 2;
const lerp = (a, b, t) => a + (b - a) * t, sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x), sst = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Camadas do atlas (texture array)
export const LAYER = { cascaPinheiro: 0, cascaSobreiro: 1, cascaOliveira: 2, cortica: 3, manso: 4, bravo: 5, cipreste: 6, sobreiro: 7, oliveira: 8, arbusto: 9, giesta: 10, cana: 11, vinha: 12, mansoRamo: 13, ramo: 14 };
export const LAYERS = 15;

// ---------- tufos: geometria densa de folhas/agulhas em [-1,1]^2, vista de frente (+z para a câmara) ----------
class Tuft {
  constructor(seed) { this.r = rng(seed); this.p = []; this.c = []; this.n = []; }
  tri(a, b, c, n, ca, cb, cc) { this.p.push(...a, ...b, ...c); this.n.push(...n, ...n, ...n); this.c.push(...ca, ...cb, ...cc); }
  shade(x, y, z, k) { return k; }
  needle(x, y, z, dx, dy, dz, len, w, col, ao0, ao1) {
    const l = Math.hypot(dx, dy) || 1, sx = -dy / l * w, sy = dx / l * w, r = this.r, t = (r() - 0.5) * 1.6;
    const n = norm([-dy / l * t - dx * 0.35, dx / l * t - dy * 0.35, 1]), a = col.map((q) => q * ao0), b = col.map((q) => q * ao1);
    this.tri([x - sx, y - sy, z], [x + sx, y + sy, z], [x + dx * len, y + dy * len, z + dz * len], n, a, a, b);
  }
  // folha: losango alongado com dobra na nervura
  leaf(x, y, z, ang, len, wid, tilt, roll, cTop, cBot, ao) {
    const r = this.r, cd = cos(ang), sd = sin(ang), ct = cos(tilt), st = sin(tilt), d = [cd * ct, sd * ct, st];
    let s = norm(cross([0, 0, 1], d)); const u = cross(d, s); s = [s[0] * cos(roll) + u[0] * sin(roll), s[1] * cos(roll) + u[1] * sin(roll), s[2] * cos(roll) + u[2] * sin(roll)];
    let n = norm(cross(d, s)); const front = n[2] > 0; if (!front) n = n.map((q) => -q);
    const col = (front ? cTop : cBot).map((q) => q * ao * (0.82 + 0.36 * r())), dark = col.map((q) => q * 0.72);
    const P = (t, w) => [x + d[0] * len * t + s[0] * wid * w, y + d[1] * len * t + s[1] * wid * w, z + d[2] * len * t + s[2] * wid * w + abs(w) * wid * 0.25];
    const a = P(0, 0), b1 = P(0.32, 0.5), c1 = P(0.68, 0.42), t = P(1, 0), b2 = P(0.32, -0.5), c2 = P(0.68, -0.42), n1 = norm([n[0] + s[0] * 0.3, n[1] + s[1] * 0.3, n[2]]), n2 = norm([n[0] - s[0] * 0.3, n[1] - s[1] * 0.3, n[2]]);
    this.tri(a, b1, c1, n1, dark, col, col); this.tri(a, c1, t, n1, dark, col, col); this.tri(a, b2, c2, n2, dark, col, col); this.tri(a, c2, t, n2, dark, col, col);
  }
  twig(x0, y0, z0, x1, y1, z1, w, col) { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, sx = -dy / l * w, sy = dx / l * w, c = col, n = [0, 0, 1]; this.tri([x0 - sx, y0 - sy, z0], [x0 + sx, y0 + sy, z0], [x1 + sx * 0.5, y1 + sy * 0.5, z1], n, c, c, c); this.tri([x0 - sx, y0 - sy, z0], [x1 + sx * 0.5, y1 + sy * 0.5, z1], [x1 - sx * 0.5, y1 - sy * 0.5, z1], n, c, c, c); }
  geometry() { const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new Float32BufferAttribute(this.c, 3)); return g; }
}
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Pinheiro: pompons de agulhas nas pontas dos raminhos. */
function pineTuft(seed, { n, rad, len, w, per, c0, c1, twigs, flat = 1, open = 0 }) {
  const T = new Tuft(seed), r = T.r, wood = [0.10, 0.065, 0.04];
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, q = sqrt(r()) * rad, x = cos(a) * q, y = sin(a) * q * flat - 0.04, z = sqrt(max(0, 1 - (q / rad) ** 2)) * (r() * 1.15 - 0.35), up = sat(y / rad * 0.5 + 0.5);
    const depth = sat(z * 0.75 + 0.42), light = lerp(0.14, 1.12, pow(depth, 1.35)) * lerp(0.55, 1.12, up);
    if (twigs && r() < twigs) T.twig(x * 0.25, y * 0.25 - 0.35, z - 0.3, x, y, z - 0.05, 0.006, wood.map((v) => v * (0.4 + depth * 0.7)));
    const dirA = Math.atan2(y + 0.75, x) + (r() - 0.5) * 0.7, col = mixc(c0, c1, sat(r() * 0.55 + up * 0.35 + depth * 0.25));
    for (let k = 0; k < per; k++) { // agulhas em leque, mais densas para fora e para cima
      const s = (r() + r() + r() - 1.5) * (1.5 + open), e = dirA + s, dz = (r() - 0.25) * 1.1, l = len * (0.65 + 0.5 * r()) * (1 - abs(s) * 0.12), m = 1 / sqrt(1 + dz * dz), t = r() * 0.05;
      T.needle(x + cos(dirA) * t, y + sin(dirA) * t, z + dz * 0.02, cos(e) * m, sin(e) * m, dz * m, l, w * (0.7 + 0.6 * r()), col, light * 0.32, light * (0.85 + 0.45 * r()));
    }
  }
  return T.geometry();
}
/** Ramo inteiro de pinheiro: eixo da esquerda para a direita, raminhos alternados com pompons de agulhas. */
function pineBranch(seed, c0, c1) {
  const T = new Tuft(seed), r = T.r, wood = [0.11, 0.07, 0.045], axis = (t) => [-0.98 + 1.72 * t, -0.16 + 0.2 * t * t + 0.03 * sin(t * 9), 0];
  const pom = (x, y, z, d, n, len, li) => { for (let k = 0; k < n; k++) { const e = d + (r() + r() + r() - 1.5) * 1.75, dz = r() * 1.2 - 0.35, m = 1 / sqrt(1 + dz * dz), l = len * (0.6 + 0.55 * r()), ao = li * lerp(0.55, 1.12, sat(sin(e) * 0.5 + 0.5)), b = r() * 0.06; T.needle(x - cos(d) * b, y - sin(d) * b, z + dz * 0.03, cos(e) * m, sin(e) * m, dz * m, l, 0.0058 * (0.7 + 0.6 * r()), mixc(c0, c1, sat(r() * 0.6 + li * 0.45)), ao * 0.34, ao * (0.85 + 0.4 * r())); } };
  let p = axis(0); for (let k = 1; k <= 14; k++) { const q = axis(k / 14); T.twig(p[0], p[1], 0, q[0], q[1], 0, 0.013 * (1.2 - k / 16), wood); p = q; }
  for (let i = 0; i < 27; i++) { const t = 0.16 + 0.82 * (i / 26), a = axis(t), sd = i % 2 ? 1 : -1, z = (r() - 0.5) * 0.9, d = sd * (0.62 + 0.45 * r()) * (1 - t * 0.35) + 0.08, L = (0.52 * pow(1 - t, 0.75) + 0.16) * (0.7 + 0.5 * r()), li = lerp(0.35, 1.08, sat(z + 0.5)); let x = a[0], y = a[1], e = d; const m = max(2, Math.round(L / 0.12)); for (let k = 1; k <= m; k++) { const nx = x + cos(e) * L / m, ny = y + sin(e) * L / m; T.twig(x, y, z * 0.5, nx, ny, z * 0.5 + 0.01, 0.006, wood.map((v) => v * li)); x = nx; y = ny; e += (0.35 - e) * 0.12; if (k > m * 0.35) pom(x, y, z + r() * 0.05, e, k === m ? 78 : 40, k === m ? 0.17 : 0.13, li * (k === m ? 1.05 : 0.8)); } }
  pom(...axis(1), 0.15, 110, 0.18, 1.1); return T.geometry();
}
/** Folhosas: folhas ao longo de raminhos que irradiam do centro/baixo. */
function leafTuft(seed, { twigs, per, len, wid, top, bot, rad = 0.86, oy = -0.2, droop = 0, wood = [0.12, 0.095, 0.07], flowers = 0, fcol, spread = PI * 1.9, flat = 1 }) {
  const T = new Tuft(seed), r = T.r;
  for (let i = 0; i < twigs; i++) {
    const a = PI / 2 + (r() - 0.5) * spread, L = rad * (0.45 + 0.6 * r()), z0 = r() * 1.2 - 0.6, bend = (r() - 0.5) * 0.9; let x = (r() - 0.5) * 0.5, y = oy + (r() - 0.5) * 0.45, z = z0, d = a; const st = L / per;
    for (let k = 0; k < per; k++) {
      const nx = x + cos(d) * st, ny = y + sin(d) * st * flat, nz = z + 0.012; d += (bend / per) - droop * cos(d) * 0.06; const depth = sat(nz * 0.7 + 0.5), ao = lerp(0.14, 1.12, pow(depth, 1.2)) * lerp(0.6, 1.1, sat(ny * 0.5 + 0.5)) * lerp(0.7, 1.05, k / per);
      if (Math.hypot(nx, ny) > 0.93) break; T.twig(x, y, z - 0.02, nx, ny, nz - 0.02, 0.005, wood.map((v) => v * ao));
      for (const sd of [1, -1]) if (r() < 0.93) T.leaf(nx, ny, nz + r() * 0.03, d + sd * (0.55 + 0.6 * r()), len * (0.7 + 0.55 * r()), wid * (0.75 + 0.5 * r()), (r() - 0.4) * 1.3, (r() - 0.5) * 2.4, top, bot, ao);
      if (r() < 0.5) T.leaf(nx, ny, nz + 0.05, d + (r() - 0.5) * 1.6, len * (0.7 + 0.5 * r()), wid, r() * 1.0, (r() - 0.5) * 1.6, top, bot, ao);
      if (flowers && r() < flowers * sat(depth + 0.1)) for (let f = 0; f < 4; f++) T.leaf(nx + (r() - 0.5) * 0.04, ny + (r() - 0.5) * 0.04, nz + 0.12, r() * TAU, len * 0.7, len * 0.55, r() * 0.5, (r() - 0.5) * 0.5, fcol, fcol, lerp(0.7, 1.1, depth));
      x = nx; y = ny; z = nz;
    }
  }
  return T.geometry();
}
function cypressTuft(seed) { // raminhos escamosos a apontar para cima
  const T = new Tuft(seed), r = T.r, c0 = [0.034, 0.062, 0.024], c1 = [0.075, 0.115, 0.042];
  for (let i = 0; i < 230; i++) {
    const y0 = r() * 1.7 - 1, hw = 0.62 * pow(sat(1 - (y0 + 1) / 2.1), 0.45); let x = (r() * 2 - 1) * hw, y = y0, z = r() - 0.5, d = PI / 2 + x * -0.5 + (r() - 0.5) * 0.5; const L = 7 + r() * 8;
    for (let k = 0; k < L; k++) {
      const st = 0.03, nx = x + cos(d) * st, ny = y + sin(d) * st; d += (r() - 0.5) * 0.25; if (ny > 0.95 || abs(nx) > 0.93) break; const depth = sat(z + 0.5), ao = lerp(0.25, 1, depth) * lerp(0.7, 1.15, k / L), col = mixc(c0, c1, r() * 0.6 + 0.4 * k / L);
      for (let q = 0; q < 5; q++) { const e = d + (r() - 0.5) * 2.1, dz = r() * 0.8 - 0.2; T.needle(nx, ny, z, cos(e), sin(e), dz, 0.035 + 0.045 * r(), 0.008, col, ao * 0.55, ao); }
      x = nx; y = ny; z += 0.006;
    }
  }
  return T.geometry();
}
function reedTuft(seed) { // canas: colmos altos com folhas arqueadas e plumas
  const T = new Tuft(seed), r = T.r;
  for (let i = 0; i < 30; i++) {
    const x0 = (r() * 2 - 1) * 0.55, h = 1.25 + 0.6 * r(), lean = x0 * 0.28 + (r() - 0.5) * 0.16, z = r() - 0.5, depth = sat(z + 0.5), ao = lerp(0.35, 1, depth), stem = mixc([0.2, 0.2, 0.08], [0.36, 0.3, 0.15], r()).map((v) => v * ao); let px = x0, py = -1;
    for (let k = 1; k <= 8; k++) { const t = k / 8, nx = x0 + lean * t * t, ny = -1 + h * t; T.twig(px, py, z, nx, ny, z, 0.0075 * (1.3 - t * 0.7), stem);
      if (k > 1) for (const sd of [1, -1]) { if (r() < 0.22) continue; const L = 0.2 + 0.2 * r(), c = mixc([0.1, 0.16, 0.05], [0.22, 0.25, 0.09], r()).map((v) => v * ao * lerp(0.6, 1.1, t)); let a = PI / 2 - sd * (0.45 + 0.3 * r()), lx = nx, ly = ny; const seg = 5; for (let q = 0; q < seg; q++) { const w0 = 0.02 * (1 - q / seg) + 0.003, ex = lx + cos(a) * L / seg, ey = ly + sin(a) * L / seg, w1 = 0.02 * (1 - (q + 1) / seg) + 0.001, sx = -sin(a), sy = cos(a), n = norm([sd * 0.4, 0.5, 1]); T.tri([lx - sx * w0, ly - sy * w0, z + 0.02], [lx + sx * w0, ly + sy * w0, z + 0.02], [ex + sx * w1, ey + sy * w1, z + 0.02], n, c, c, c); T.tri([lx - sx * w0, ly - sy * w0, z + 0.02], [ex + sx * w1, ey + sy * w1, z + 0.02], [ex - sx * w1, ey - sy * w1, z + 0.02], n, c, c, c); lx = ex; ly = ey; a -= sd * (0.35 + 0.15 * r()); } }
      px = nx; py = ny; }
    if (r() < 0.5) for (let q = 0; q < 90; q++) { const t = r(), y = py - 0.02 + t * 0.24, w = 0.045 * sin(PI * min(1, t * 0.9 + 0.12)), e = PI / 2 + (r() - 0.5) * 1.6; T.needle(px + (r() - 0.5) * w, y, z + 0.05, cos(e), sin(e), 0.2, 0.05, 0.004, [0.42, 0.35, 0.24], ao * 0.7, ao); }
  }
  return T.geometry();
}
function vineTuft(seed) { // sebe de videira, repetível na horizontal
  const T = new Tuft(seed), r = T.r, a0 = [0.055, 0.115, 0.022], a1 = [0.16, 0.225, 0.045], add = (x, y, z, s, ang, col) => { const n = norm([(r() - 0.5) * 1.1, r() * 0.8, 1]), P = []; for (let k = 0; k < 10; k++) { const e = ang + k / 10 * TAU, q = s * (k % 2 ? 0.62 : 1) * (k === 5 ? 0.35 : 1); P.push([x + cos(e) * q, y + sin(e) * q * 0.9, z]); } const dk = col.map((v) => v * 0.7); for (let k = 0; k < 10; k++) T.tri([x, y, z + 0.01], P[k], P[(k + 1) % 10], n, dk, col, col); };
  for (let i = 0; i < 1150; i++) { const y = -0.72 + 1.45 * pow(r(), 0.85) + (r() < 0.12 ? 0.18 * r() : 0), z = r() - 0.4, x = r() * 2 - 1, ao = lerp(0.25, 1, sat(z + 0.4)) * lerp(0.55, 1.05, sat(y * 0.6 + 0.6)), s = 0.05 + 0.035 * r(), an = r() * TAU, col = mixc(a0, a1, r()).map((v) => v * ao), st = T.p.length; add(x, min(0.95, y), z, s, an, col); if (x < -0.85 || x > 0.85) { const o = x < 0 ? 2 : -2, e = T.p.length; for (let k = st; k < e; k += 3) { T.p.push(T.p[k] + o, T.p[k + 1], T.p[k + 2]); T.n.push(T.n[k], T.n[k + 1], T.n[k + 2]); T.c.push(T.c[k], T.c[k + 1], T.c[k + 2]); } } }
  for (let i = 0; i < 9; i++) { const x = r() * 1.7 - 0.85, y = -0.5 - 0.2 * r(); for (let k = 0; k < 26; k++) { const q = r(), a = r() * TAU, w = 0.05 * (1 - q * 0.7); add(x + cos(a) * w, y - q * 0.17, 0.7, 0.014, a, [0.035, 0.012, 0.045]); } }
  return T.geometry();
}
/** Lista { layer, geometry, mean } dos tufos a cozer. */
export function buildTufts(k = 1) { // k < 1: menos folhas e mais largas, para texturas pequenas
  const L = LAYER, x = (o) => (k === 1 ? o : { ...o, per: Math.round(o.per * k), ...(o.w ? { w: o.w / k ** 0.8 } : { wid: o.wid / k ** 0.8 }) });
  return [
    { layer: L.manso, geometry: pineTuft(11, x({ n: 260, rad: 0.8, len: 0.17, w: 0.0052, per: 60, c0: [0.042, 0.09, 0.018], c1: [0.125, 0.2, 0.04], twigs: 0.25, flat: 0.86 })) },
    { layer: L.mansoRamo, geometry: pineTuft(12, x({ n: 95, rad: 0.74, len: 0.21, w: 0.0056, per: 62, c0: [0.042, 0.088, 0.018], c1: [0.122, 0.192, 0.04], twigs: 0.9, flat: 0.8, open: 0.4 })) },
    { layer: L.bravo, geometry: pineTuft(13, x({ n: 88, rad: 0.7, len: 0.27, w: 0.0056, per: 66, c0: [0.042, 0.078, 0.02], c1: [0.13, 0.182, 0.044], twigs: 0.8, flat: 0.92, open: 0.6 })) },
    { layer: L.ramo, geometry: pineBranch(21, [0.042, 0.078, 0.02], [0.13, 0.182, 0.044]) },
    { layer: L.cipreste, geometry: cypressTuft(14) },
    { layer: L.sobreiro, geometry: leafTuft(15, x({ twigs: 135, per: 15, len: 0.072, wid: 0.04, top: [0.066, 0.096, 0.036], bot: [0.13, 0.15, 0.095] })) },
    { layer: L.oliveira, geometry: leafTuft(16, x({ twigs: 100, per: 20, len: 0.092, wid: 0.02, top: [0.085, 0.112, 0.055], bot: [0.225, 0.25, 0.185], droop: 0.5 })) },
    { layer: L.arbusto, geometry: leafTuft(17, x({ twigs: 170, per: 13, len: 0.066, wid: 0.03, top: [0.068, 0.108, 0.032], bot: [0.115, 0.145, 0.06], oy: -0.55, spread: PI * 1.25, rad: 1.15 })) },
    { layer: L.giesta, geometry: leafTuft(18, x({ twigs: 170, per: 15, len: 0.055, wid: 0.013, top: [0.075, 0.115, 0.035], bot: [0.1, 0.135, 0.05], oy: -0.6, spread: PI * 1.05, rad: 1.25, flowers: 0.24, fcol: [0.62, 0.4, 0.02] })) },
    { layer: L.cana, geometry: reedTuft(19) },
    { layer: L.vinha, geometry: vineTuft(20) },
  ];
}

// ---------- árvores ----------
class Builder {
  constructor() { this.p = []; this.n = []; this.t = []; this.d = []; this.i = []; }
  v(p, n, u, v, layer, ao, wind, leaf) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.t.push(u, v); this.d.push(layer, ao, wind, leaf); return this.p.length / 3 - 1; }
  tube(path, seg, layer, ao0 = 1, ao1 = 0.6, wind0 = 0, wind1 = 0.3) { // path: [x, y, z, raio]
    let ref = [1, 0, 0], len = 0; const rep = max(1, Math.round(path[0][3] * TAU / 0.95)), rows = [];
    for (let k = 0; k < path.length; k++) {
      const a = path[max(0, k - 1)], b = path[min(path.length - 1, k + 1)], d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), q = path[k], t = k / (path.length - 1); if (k) len += Math.hypot(q[0] - path[k - 1][0], q[1] - path[k - 1][1], q[2] - path[k - 1][2]);
      let s = cross(d, ref); if (Math.hypot(...s) < 0.05) s = cross(d, [0, 0, 1]); s = norm(s); const u = cross(s, d); ref = u; const row = [];
      for (let j = 0; j <= seg; j++) { const e = j / seg * TAU, n = [s[0] * cos(e) + u[0] * sin(e), s[1] * cos(e) + u[1] * sin(e), s[2] * cos(e) + u[2] * sin(e)]; row.push(this.v([q[0] + n[0] * q[3], q[1] + n[1] * q[3], q[2] + n[2] * q[3]], n, j / seg * rep, len / 1.25, layer, lerp(ao0, ao1, t), lerp(wind0, wind1, t), 0)); }
      rows.push(row);
    }
    for (let k = 0; k < rows.length - 1; k++) for (let j = 0; j < seg; j++) { const a = rows[k][j], b = rows[k][j + 1], c = rows[k + 1][j], d = rows[k + 1][j + 1]; this.i.push(a, b, c, b, d, c); }
  }
  card(c, right, up, hw, hh, layer, nf, aof, wind, flip = 1, u0 = 0, u1 = 1) {
    const q = (a, b, u, v) => { const p = [c[0] + right[0] * a * hw + up[0] * b * hh, c[1] + right[1] * a * hw + up[1] * b * hh, c[2] + right[2] * a * hw + up[2] * b * hh]; return this.v(p, nf(p), u, v, layer, aof(p), wind, 1); };
    const l = flip > 0 ? u0 : u1, r = flip > 0 ? u1 : u0, a = q(-1, -1, l, 0), b = q(1, -1, r, 0), d = q(-1, 1, l, 1), e = q(1, 1, r, 1); this.i.push(a, b, e, a, e, d);
  }
  geometry() { const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new Float32BufferAttribute(this.t, 2)); g.setAttribute('aData', new Float32BufferAttribute(this.d, 4)); g.setIndex(new BufferAttribute(new Uint16Array(this.i), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; }
}
/** Tufo 3D: cartões cruzados à volta de um centro, com normais arredondadas pelo tufo e pela copa. */
function clump(B, r, c, rad, layer, crown, n, { up = 0.35, layer2 = -1, k = 0.55, stretch = 1, flatTop = 0.35, tilt = 0.55 } = {}) {
  const nf = (p) => norm([(p[0] - c[0]) / rad * k + (c[0] - crown[0]) / crown[3], (p[1] - c[1]) / rad * k + (c[1] - crown[1]) / crown[4] + up, (p[2] - c[2]) / rad * k + (c[2] - crown[2]) / crown[3]]);
  const depth = sat(Math.hypot((c[0] - crown[0]) / crown[3], (c[1] - crown[1]) / crown[4], (c[2] - crown[2]) / crown[3])), aof = (p) => sat(lerp(0.3, 1, sst(0.15, 0.95, depth)) * lerp(0.42, 1.06, sst(-1.05, 0.7, (p[1] - c[1]) / rad)));
  const a0 = r() * PI;
  for (let i = 0; i < n; i++) {
    const top = r() < flatTop && i > 0, a = a0 + i / n * PI + (r() - 0.5) * 0.5, tl = top ? PI / 2 - 0.25 - r() * 0.5 : (r() - 0.5) * tilt, right = [cos(a), (r() - 0.5) * 0.3, sin(a)], f = [-sin(a), 0, cos(a)], upv = norm([f[0] * sin(tl), cos(tl), f[2] * sin(tl)]), s = rad * (0.95 + 0.3 * r()), o = rad * 0.32;
    B.card([c[0] + (r() - 0.5) * o, c[1] + (r() - 0.5) * o + (top ? rad * 0.15 : 0), c[2] + (r() - 0.5) * o], norm(right), upv, s, s * stretch, layer2 >= 0 && r() < 0.4 ? layer2 : layer, nf, aof, 0.6 + 0.5 * r(), r() < 0.5 ? 1 : -1);
  }
}
const bez = (a, b, c, t) => [0, 1, 2].map((i) => lerp(lerp(a[i], b[i], t), lerp(b[i], c[i], t), t));
function limb(B, a, b, c, r0, r1, rings, seg, layer, w0, w1, ao0 = 0.95, ao1 = 0.5) { const path = []; for (let k = 0; k <= rings; k++) { const t = k / rings, p = bez(a, b, c, t); path.push([p[0], p[1], p[2], lerp(r0, r1, pow(t, 0.8))]); } B.tube(path, seg, layer, ao0, ao1, w0, w1); return path; }

function pinheiroManso(seed, lod, { H = 11.5, R = 5.4, lean = 0.6 } = {}) {
  const r = rng(seed), B = new Builder(), L = LAYER, hi = lod === 0, la = r() * TAU, lx = cos(la) * lean, lz = sin(la) * lean, hf = H * (0.5 + 0.07 * r()), fork = [lx * 0.7, hf, lz * 0.7];
  const crown = [lx, H * 0.66, lz, R, H * 0.34]; // ligeiramente baixo: normais em cúpula
  const tp = []; for (let k = 0, m = hi ? 6 : 3; k <= m; k++) { const t = k / m; tp.push([fork[0] * t * t + sin(t * 5 + seed) * 0.09, fork[1] * t - 0.25 * (1 - t), fork[2] * t * t + cos(t * 4 + seed) * 0.09, lerp(0.31, 0.215, t) + 0.12 * pow(1 - t, 6)]); } B.tube(tp, hi ? 9 : 5, L.cascaPinheiro, 0.8, 0.75, 0, 0.12);
  const pts = [], nO = 36; for (let i = 0; i < nO; i++) { const u = (i + 0.5) / nO, q = sqrt(u), a = i * 2.39996 + r() * 0.5, d = q * R * (0.86 + 0.16 * r()), yy = H * 0.785 + H * 0.17 * sqrt(max(0, 1 - q * q * 0.95)) + (r() - 0.5) * 0.45; pts.push([lx + cos(a) * d, yy, lz + sin(a) * d, lerp(1.42, 1.02, q) * (0.8 + 0.42 * r())]); }
  const nL = 6; const ends = []; for (let i = 0; i < nL; i++) { const a = la + i / nL * TAU + (r() - 0.5) * 0.7, d = R * (0.42 + 0.2 * r()), st = [fork[0] * (0.85 + 0.15 * r()), hf * (0.86 + 0.14 * r()), fork[2]], e = [lx + cos(a) * d, H * (0.79 + 0.04 * r()), lz + sin(a) * d], m = [lerp(st[0], e[0], 0.42), lerp(st[1], e[1], 0.62), lerp(st[2], e[2], 0.42)]; limb(B, st, m, e, 0.135, 0.06, hi ? 5 : 2, hi ? 6 : 3, L.cascaPinheiro, 0.1, 0.45); ends.push([m, e, bez(st, m, e, 0.62)]); }
  for (const p of pts) { // cada tufo liga-se à pernada mais próxima
    let b = ends[0], bd = 1e9; for (const e of ends) { const d = Math.hypot(e[1][0] - p[0], e[1][2] - p[2]); if (d < bd) { bd = d; b = e; } } const s = Math.hypot(p[0] - lx, p[2] - lz) < R * 0.4 ? b[2] : b[1];
    if (hi) limb(B, s, [lerp(s[0], p[0], 0.55), lerp(s[1], p[1], 0.25), lerp(s[2], p[2], 0.55)], [p[0], p[1] - p[3] * 0.25, p[2]], 0.05, 0.018, 2, 3, L.cascaPinheiro, 0.4, 0.6, 0.6, 0.4);
    clump(B, r, p, p[3], L.manso, crown, hi ? 8 : 3, { layer2: L.mansoRamo, stretch: 0.8, flatTop: 0.4, up: 0.45 });
  }
  return B.geometry();
}
function pinheiroBravo(seed, lod, { H = 16, R = 3.1 } = {}) {
  const r = rng(seed), B = new Builder(), L = LAYER, hi = lod === 0, wob = (y) => [sin(y * 0.33 + seed) * 0.28 * y / H, cos(y * 0.27 + seed * 2) * 0.28 * y / H], crown = [wob(H * 0.7)[0], H * 0.68, wob(H * 0.7)[1], R, H * 0.36];
  const tp = []; for (let k = 0, m = hi ? 9 : 4; k <= m; k++) { const t = k / m, y = t * H * 0.96, w = wob(y); tp.push([w[0], y - (k ? 0 : 0.25), w[1], lerp(0.26, 0.045, pow(t, 1.1)) + 0.1 * pow(1 - t, 9)]); } B.tube(tp, hi ? 8 : 4, L.cascaPinheiro, 0.8, 0.6, 0, 0.5);
  const nf = (p) => { const w = wob(p[1]); return norm([(p[0] - w[0]) * 0.55, 0.55 + (p[1] - H * 0.6) * 0.09, (p[2] - w[1]) * 0.55]); };
  for (let y = H * 0.4; y < H * 0.945; y += (0.62 + 0.34 * r()) * (hi ? 1 : 1.25)) {
    const t = (y / H - 0.4) / 0.545, len = R * (0.34 + 1.02 * pow(sin(PI * min(1, t * 0.66 + 0.24)), 1.1)) * (1 - t * 0.32), n = t < 0.14 ? 2 : t > 0.85 ? 3 : 4, a0 = r() * TAU;
    for (let i = 0; i < n; i++) { if (r() < 0.12) continue; const a = a0 + i / n * TAU + (r() - 0.5) * 0.8, l = len * (0.66 + 0.5 * r()), w = wob(y), rise = lerp(0.02, 0.75, t) + (r() - 0.5) * 0.3, dir = norm([cos(a), rise, sin(a)]), s = [w[0], y, w[1]], sideV = [-sin(a), 0, cos(a)], hw = l * 0.56, c = [s[0] + dir[0] * hw, s[1] + dir[1] * hw, s[2] + dir[2] * hw], upv = cross(sideV, dir).map((q) => -q), ao = (p) => { const q = Math.hypot(p[0] - w[0], p[2] - w[1]) / len; return sat(lerp(0.34, 1.05, sst(0.1, 0.95, q)) * lerp(0.62, 1, t)); };
      if (hi) limb(B, s, [lerp(s[0], c[0], 0.6), lerp(s[1], c[1], 0.5), lerp(s[2], c[2], 0.6)], c, 0.05, 0.018, 2, 3, L.cascaPinheiro, 0.2, 0.5, 0.6, 0.45);
      const m = hi ? 3 : 2, ro = r() * 0.5; for (let k = 0; k < m; k++) { const e = ro + 0.25 + k / m * PI, u = [upv[0] * cos(e) + sideV[0] * sin(e), upv[1] * cos(e) + sideV[1] * sin(e), upv[2] * cos(e) + sideV[2] * sin(e)], up2 = u[1] < 0 ? u.map((q) => -q) : u; B.card(c, dir, up2, hw * 1.02, hw * (0.92 + 0.2 * r()), L.ramo, nf, ao, 0.45 + 0.4 * t); }
      if (hi && r() < 0.7) clump(B, r, [s[0] + dir[0] * l * 0.9, s[1] + dir[1] * l * 0.9 + 0.1, s[2] + dir[2] * l * 0.9], 0.5 + 0.22 * r(), L.bravo, crown, 2, { flatTop: 0.3, up: 0.4 }); }
  }
  clump(B, r, [wob(H)[0], H * 0.955, wob(H)[1]], 0.8, L.bravo, crown, hi ? 5 : 3, { flatTop: 0, up: 0.6, stretch: 1.2 }); return B.geometry();
}
function cipreste(seed, lod, { H = 10.5, R = 0.95 } = {}) {
  const r = rng(seed), B = new Builder(), hi = lod === 0, L = LAYER; B.tube([[0, -0.2, 0, 0.17], [0, H * 0.3, 0, 0.12]], hi ? 6 : 4, L.cascaOliveira, 0.7, 0.3, 0, 0.1);
  const n = hi ? 104 : 38, prof = (t) => R * pow(sin(PI * min(1, pow(t, 0.62) * 0.985 + 0.012)), 0.62) * (1 - 0.25 * t);
  for (let i = 0; i < n; i++) { const t = pow((i + 0.5) / n, 0.93), y = 0.35 + t * (H - 1.1), a = i * 2.39996 + r() * 0.6, q = prof(t) * (0.62 + 0.25 * r()), out = [cos(a), 0, sin(a)], w = (hi ? 0.62 : 0.98) * lerp(1, 0.55, t), h = (hi ? 0.95 : 1.4) * lerp(1, 0.75, t), yaw = a + (r() - 0.5) * 1.5, right = [-sin(yaw), 0, cos(yaw)], tl = 0.14 + 0.2 * r();
    B.card([out[0] * q, y, out[2] * q], right, norm([-out[0] * tl, 1, -out[2] * tl]), w, h, L.cipreste, (p) => norm([p[0] + out[0] * 0.5, 0.22, p[2] + out[2] * 0.5]), (p) => sat(lerp(0.45, 1.02, sst(0.1, 0.95, Math.hypot(p[0], p[2]) / R)) * lerp(0.7, 1, sat(p[1] / 3))), 0.15 + t * 0.7, r() < 0.5 ? 1 : -1); }
  return B.geometry();
}
function folhosa(seed, lod, { H, R, trunk, tr, bark, bark2 = -1, leaf, nC, rc, squash = 0.62, limbs = 4, gap = 0, open = 0 }) {
  const r = rng(seed), B = new Builder(), hi = lod === 0, la = r() * TAU, fork = [cos(la) * 0.25, trunk, sin(la) * 0.25], cy = lerp(trunk, H, 0.52), ry = (H - cy) * 0.98, crown = [fork[0], cy - ry * 0.15, fork[2], R, ry * 1.1];
  const tp = []; for (let k = 0, m = hi ? 5 : 2; k <= m; k++) { const t = k / m; tp.push([fork[0] * t + sin(t * 4 + seed) * tr * 0.35, trunk * t - 0.2 * (1 - t), fork[2] * t + cos(t * 3.4 + seed) * tr * 0.35, tr * (lerp(1.05, 0.86, t) + 0.35 * pow(1 - t, 4))]); } B.tube(tp, hi ? 9 : 5, bark2 >= 0 ? bark2 : bark, 0.75, 0.75, 0, 0.05);
  const lobes = []; for (let i = 0; i < limbs + 1; i++) { const a = la + i / limbs * TAU + (r() - 0.5) * 0.6, d = i === limbs ? 0.1 : R * (0.45 + 0.16 * r()), e = [fork[0] + cos(a) * d, cy + ry * (i === limbs ? 0.35 : (r() - 0.35) * 0.45), fork[2] + sin(a) * d], m = [lerp(fork[0], e[0], 0.6), lerp(fork[1], e[1], 0.4), lerp(fork[2], e[2], 0.6)]; limb(B, [fork[0], trunk * 0.93, fork[2]], m, e, tr * 0.62, tr * 0.2, hi ? 4 : 2, hi ? 6 : 3, bark, 0.05, 0.35, 0.75, 0.4); lobes.push([e, R * (0.5 + 0.14 * r()), ry * (0.6 + 0.16 * r())]); }
  for (let i = 0; i < nC; i++) { // tufos na superfície de lóbulos sobrepostos: silhueta irregular
    const [c, rx, rz] = lobes[i % lobes.length], u = lerp(-0.42, 1, (((i * 0.618) % 1) + r() * 0.1) % 1), a = i * 2.39996 + r(), q = sqrt(max(0, 1 - u * u)), s = 0.86 + 0.2 * r(), p = [c[0] + cos(a) * q * rx * s, c[1] + u * rz * s, c[2] + sin(a) * q * rx * s], rad = rc * (0.8 + 0.42 * r()); if (r() < gap) continue;
    if (hi && r() < 0.6) limb(B, c, [lerp(c[0], p[0], 0.5), lerp(c[1], p[1], 0.35), lerp(c[2], p[2], 0.5)], p, tr * 0.14, 0.014, 2, 3, bark, 0.35, 0.6, 0.5, 0.4);
    clump(B, r, p, rad, leaf, crown, hi ? 6 : 3, { flatTop: 0.3, up: 0.25, k: 0.5, tilt: 0.9 }); }
  return B.geometry();
}
function arbusto(seed, lod, leaf, { H = 1.6, R = 1.35, n = 9 } = {}) {
  const r = rng(seed), B = new Builder(), hi = lod === 0, crown = [0, 0.1, 0, R, H];
  for (let i = 0; i < n; i++) { const a = i * 2.39996 + r(), q = i === 0 ? 0 : R * sqrt(i / n) * 0.72, rad = 0.72 * (0.8 + 0.4 * r()) * H / 1.6, y = rad * 0.62 + (1 - q / R) * H * 0.38 * r(); clump(B, r, [cos(a) * q, y, sin(a) * q], rad, leaf, crown, hi ? 5 : 2, { flatTop: 0.22, up: 0.4, k: 0.6, tilt: 0.7 }); }
  return B.geometry();
}
function canas(seed, lod) {
  const r = rng(seed), B = new Builder(), hi = lod === 0, n = hi ? 11 : 5;
  for (let i = 0; i < n; i++) { const a = r() * TAU, q = i ? 0.35 + 1.1 * r() : 0, yaw = i / n * PI + r() * 0.4, h = 1.75 + 0.5 * r(), c = [cos(a) * q, h - 0.15, sin(a) * q], out = norm([c[0], 0.6, c[2] + 0.01]); B.card(c, [cos(yaw), 0, sin(yaw)], norm([c[0] * 0.05, 1, c[2] * 0.05]), h * 0.8, h, LAYER.cana, (p) => norm([out[0] + p[0] * 0.3, 0.6, out[2] + p[2] * 0.3]), (p) => lerp(0.4, 1, sst(0, 2.2, p[1])), 1, r() < 0.5 ? 1 : -1); }
  return B.geometry();
}
/** Troço de 6 m de vinha em bardo (postes, arames e sebe). Eixo = X. */
export function vinhaTroco(postes) {
  const B = new Builder(), L = LAYER, nf = (s) => (p) => norm([0, 0.45 + (p[1] - 1.1) * 0.6, s]), ao = (p) => lerp(0.45, 1, sst(0.4, 1.7, p[1]));
  if (!postes) for (const [z, s, o] of [[0.17, 1, 0], [-0.17, -1, 0.37]]) B.card([0, 1.2, z], [1, 0, 0], norm([0, 1, -z * 0.5]), 3.02, 0.82, L.vinha, nf(s), ao, 0.5, 1, o, o + 3);
  if (!postes) { B.card([0, 1.62, 0], [1, 0, 0], [0, 0.12, 1], 3.02, 0.36, L.vinha, () => [0, 1, 0], () => 1, 0.5, 1, 0.2, 3.2); return B.geometry(); }
  B.tube([[-2.9, -0.2, 0, 0.045], [-2.9, 1.95, 0, 0.04]], 4, L.cascaOliveira, 0.8, 0.9, 0, 0); for (const x of [-1.8, -0.6, 0.6, 1.8]) B.tube([[x, -0.1, 0, 0.035], [x + 0.06, 0.4, 0.03, 0.03], [x, 0.85, 0, 0.025]], 3, L.cascaOliveira, 0.6, 0.4, 0, 0.1);
  return B.geometry();
}
/** Mancha de ~7 pinheiros num só impostor (só para as encostas afastadas). */
function bosque(seed, gens, n = 8, raio = 11.5) {
  const r = rng(seed), out = new Builder(); for (let i = 0; i < n; i++) { const g = gens[(r() * gens.length) | 0], a = i * 2.39996 + r(), q = raio * sqrt((i + 0.3) / n), x = cos(a) * q, z = sin(a) * q, s = 0.72 + 0.42 * r(), y = r() * TAU, c = cos(y) * s, k = sin(y) * s, P = g.attributes.position.array, N = g.attributes.normal.array, D = g.attributes.aData.array, U = g.attributes.uv.array, o = out.p.length / 3; for (let j = 0; j < P.length; j += 3) { out.p.push(P[j] * c + P[j + 2] * k + x, P[j + 1] * s, -P[j] * k + P[j + 2] * c + z); out.n.push((N[j] * c + N[j + 2] * k) / s, N[j + 1], (-N[j] * k + N[j + 2] * c) / s); } for (const v of D) out.d.push(v); for (const v of U) out.t.push(v); for (const v of g.index.array) out.i.push(v + o); }
  return out.geometry();
}
/** Espécies: [malha perto, malha média]; `alt` = altura típica para triagem. */
export function buildSpecies() {
  const L = LAYER, sob = { H: 8.6, R: 4.7, trunk: 2.3, tr: 0.36, bark: L.cascaSobreiro, bark2: L.cortica, leaf: L.sobreiro, nC: 46, rc: 1.32, limbs: 4 }, oli = { H: 5.2, R: 2.6, trunk: 1.25, tr: 0.27, bark: L.cascaOliveira, leaf: L.oliveira, nC: 34, rc: 0.86, limbs: 3, gap: 0.05 };
  const S = [['manso', (l) => pinheiroManso(101, l)], ['manso2', (l) => pinheiroManso(207, l, { H: 9.4, R: 4.5, lean: 1.1 })], ['bravo', (l) => pinheiroBravo(303, l)], ['bravo2', (l) => pinheiroBravo(411, l, { H: 13.5, R: 3.4 })], ['cipreste', (l) => cipreste(505, l)], ['sobreiro', (l) => folhosa(606, l, sob)], ['oliveira', (l) => folhosa(707, l, oli)], ['arbusto', (l) => arbusto(808, l, L.arbusto)], ['giesta', (l) => arbusto(909, l, L.giesta, { H: 1.45, R: 1.2, n: 8 })], ['canas', (l) => canas(111, l)]];
  const G = {}; S.push(['bosque', () => bosque(31, [G.bravo, G.bravo2, G.bravo, G.manso2])], ['bosque2', () => bosque(47, [G.manso, G.manso2, G.manso, G.bravo2, G.sobreiro])]);
  return S.map(([id, f]) => { const far = id.startsWith('bosque'), g0 = f(0), lod = far ? [g0, g0] : [g0, f(1)]; G[id] = lod[1]; const b = lod[0].boundingBox, R = max(-b.min.x, b.max.x, -b.min.z, b.max.z), H = b.max.y; return { id, lod, far, R, H, size: max(2 * R, H + 0.1) * 1.03 }; });
}
export const SPECIES = ['manso', 'manso2', 'bravo', 'bravo2', 'cipreste', 'sobreiro', 'oliveira', 'arbusto', 'giesta', 'canas', 'bosque', 'bosque2'];
