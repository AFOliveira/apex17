// Ferramentas de construção: acumula caixas, tubos, painéis e varrimentos em poucos blocos fundidos (um só material).
import * as THREE from 'three';

// camadas do material único: [camada, metros por mosaico, rugosidade, metal]
export const MATS = {
  concrete: [0, 3, 1.05, 0], floor: [1, 4, 1.35, 0], paint: [2, 2.5, 1, 0], galv: [3, 1.6, 1, 0.85], sheet: [4, 2.2, 1, 0.1],
  tile: [5, 3, 1, 0], plaster: [6, 3, 1, 0], stone: [7, 3, 1, 0], seat: [8, 2, 1, 0], glass: [9, 3, 1, 0], ad: [255, 1, 1, 0],
};
const HEX = new Map();
const hex = (c) => { let v = HEX.get(c); if (!v) { const n = parseInt(c.slice(1), 16); HEX.set(c, (v = [n >> 16, (n >> 8) & 255, n & 255])); } return v; };
export const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const shade = (c, k) => '#' + hex(c).map((v) => clamp(Math.round(v * k), 0, 255).toString(16).padStart(2, '0')).join('');

/** Linha no mundo com o seu lado de fora: x = ao longo, y = acima do chão, z = para fora da pista. */
export class Path {
  /** pts: [{x, z, nx, nz, y}] igualmente espaçados de `step` metros */
  constructor(pts, step) { this.pts = pts; this.step = step; this.length = (pts.length - 1) * step; }
  static along(track, s0, len, side, dist, { level = null, step = 1 } = {}) {
    const raw = [], n = Math.max(2, Math.ceil(len)); const o = {};
    for (let k = 0; k <= n; k++) { const s = s0 + (len * k) / n, d = typeof dist === 'function' ? dist(s) : dist; track.toWorld(s, d * side, o); raw.push([o.x, o.z]); }
    if (side > 0) raw.reverse();
    const cum = [0]; for (let k = 1; k < raw.length; k++) cum.push(cum[k - 1] + Math.hypot(raw[k][0] - raw[k - 1][0], raw[k][1] - raw[k - 1][1]));
    const L = cum.at(-1), m = Math.max(1, Math.round(L / step)), pts = [];
    for (let k = 0, j = 0; k <= m; k++) { const t = (L * k) / m; while (j < cum.length - 2 && cum[j + 1] < t) j++; const f = (t - cum[j]) / (cum[j + 1] - cum[j] || 1); pts.push({ x: raw[j][0] + (raw[j + 1][0] - raw[j][0]) * f, z: raw[j][1] + (raw[j + 1][1] - raw[j][1]) * f }); }
    for (let k = 0; k <= m; k++) { const a = pts[Math.max(0, k - 2)], b = pts[Math.min(m, k + 2)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, tx = (b.x - a.x) / l, tz = (b.z - a.z) / l; pts[k].nx = -tz; pts[k].nz = tx; }
    const path = new Path(pts, L / m); for (const p of pts) p.y = level ? level(p.x, p.z, p) : track.groundHeight(p.x, p.z); return path;
  }
  sample(x, o) {
    const u = x / this.step, i = clamp(Math.floor(u), 0, this.pts.length - 2), f = u - i, a = this.pts[i], b = this.pts[i + 1];
    o.x = a.x + (b.x - a.x) * f; o.z = a.z + (b.z - a.z) * f; o.y = a.y + (b.y - a.y) * f; const g = clamp(f, 0, 1); let nx = a.nx + (b.nx - a.nx) * g, nz = a.nz + (b.nz - a.nz) * g; const l = Math.hypot(nx, nz); o.nx = nx / l; o.nz = nz / l; return o;
  }
}
const S = {};
/** Referencial rígido: yaw em torno de Y (mesma convenção do heading: +z local aponta para (sin, cos)). */
export const rigid = (x, y, z, yaw = 0, k = 1) => { const c = Math.cos(yaw), s = Math.sin(yaw), C = c * k, S = s * k; return { p: (a, b, d, o) => { o[0] = x + a * C + d * S; o[1] = y + b * k; o[2] = z - a * S + d * C; }, n: (a, b, d, _x, o) => { o[0] = a * c + d * s; o[1] = b; o[2] = -a * s + d * c; } }; };
/** Referencial que acompanha um Path (dobra a geometria com a pista). */
export const along = (path, x0 = 0, y0 = 0, z0 = 0) => ({
  p: (a, b, d, o) => { path.sample(a + x0, S); o[0] = S.x + S.nx * (d + z0); o[1] = S.y + y0 + b; o[2] = S.z + S.nz * (d + z0); },
  n: (a, b, d, x, o) => { path.sample(x + x0, S); o[0] = S.nz * a + S.nx * d; o[1] = b; o[2] = -S.nx * a + S.nz * d; },
});

const T = [0, 0, 0], Q = [0, 0, 0];
export class Builder {
  constructor(name) { this.name = name; this.P = []; this.N = []; this.U = []; this.C = []; this.M = []; this.S = [[], [], []]; this.I = this.S[0]; this.k = 0; this.frame = rigid(0, 0, 0); this.use('paint', '#ffffff'); this.off = [0, 0, 0, 1, 0]; }
  use(mat, color = '#ffffff', { emit = 0, rough = 1, metal = null, tile = 1 } = {}) { const m = MATS[mat]; this.lay = m[0]; this.tl = 1 / (m[1] * tile); this.r = clamp(Math.round(m[2] * rough * 128), 0, 255); this.mt = Math.round((metal ?? m[3]) * 255); this.e = clamp(Math.round(emit * 32), 0, 255); this.rgb = hex(color); return this; }
  /** Detalhe das faces seguintes: 0 sempre, 1 só ao perto, 2 só ao longe. */
  level(k) { this.I = this.S[k]; return this; }
  at(frame) { this.frame = frame; this.off = [0, 0, 0, 1, 0]; return this; }
  move(x = 0, y = 0, z = 0, yaw = 0) { this.off = [x, y, z, Math.cos(yaw), Math.sin(yaw)]; return this; }
  v(x, y, z, nx, ny, nz, u, v, ao = 1) {
    const o = this.off, X = o[0] + x * o[3] + z * o[4], Y = o[1] + y, Z = o[2] - x * o[4] + z * o[3], NX = nx * o[3] + nz * o[4], NZ = -nx * o[4] + nz * o[3];
    this.frame.p(X, Y, Z, T); this.frame.n(NX, ny, NZ, X, Q); this.P.push(T[0], T[1], T[2]); this.N.push(Q[0], Q[1], Q[2]); this.U.push(u, v);
    this.C.push(this.rgb[0], this.rgb[1], this.rgb[2], Math.round(ao * 255)); this.M.push(this.lay, this.r, this.mt, this.e); return this.k++;
  }
  /** Vértice já em coordenadas do mundo. */
  w(x, y, z, nx, ny, nz, u, v, ao = 1) { this.P.push(x, y, z); this.N.push(nx, ny, nz); this.U.push(u, v); this.C.push(this.rgb[0], this.rgb[1], this.rgb[2], Math.round(ao * 255)); this.M.push(this.lay, this.r, this.mt, this.e); return this.k++; }
  face(a, b, c, d) { this.I.push(a, b, c, a, c, d); }
  /** Quadrilátero a,b,c,d anti-horário visto de fora. uv = [u0,v0,u1,v1] ou nulo para metros. ao = [4] */
  quad(a, b, c, d, uv = null, ao = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const lu = Math.hypot(ux, uy, uz) * this.tl, lv = Math.hypot(vx, vy, vz) * this.tl, o = uv || [(a[0] + a[2]) * this.tl, a[1] * this.tl, (a[0] + a[2]) * this.tl + lu, a[1] * this.tl + lv], q = ao || [1, 1, 1, 1];
    this.face(this.v(...a, nx, ny, nz, o[0], o[1], q[0]), this.v(...b, nx, ny, nz, o[2], o[1], q[1]), this.v(...c, nx, ny, nz, o[2], o[3], q[2]), this.v(...d, nx, ny, nz, o[0], o[3], q[3]));
  }
  tri(a, b, c, ao = 1) { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1, t = this.tl, f = (p) => this.v(...p, nx / l, ny / l, nz / l, (p[0] + p[2]) * t, p[1] * t, ao); this.I.push(f(a), f(b), f(c)); }
  /** Caixa: (x, z) no centro, y na base. bevel = chanfro; no = faces a omitir ('b' base, 't' topo, 'f' frente -z, 'k' trás +z, 'l' -x, 'r' +x); ao = oclusão junto à base */
  box(x, y, z, w, h, d, o = {}) { // chanfros pequenos: só ao perto; ao longe a mesma caixa lisa
    if (!(o.bevel > 0 && o.bevel < 0.09) || this.I !== this.S[0]) return this.#box(x, y, z, w, h, d, o);
    this.I = this.S[1]; this.#box(x, y, z, w, h, d, o); this.I = this.S[2]; this.#box(x, y, z, w, h, d, { ...o, bevel: 0 }); this.I = this.S[0]; return this;
  }
  #box(x, y, z, w, h, d, { bevel = 0, no = 'b', ao = 1, top = 1 }) {
    const X0 = x - w / 2, X1 = x + w / 2, Y0 = y, Y1 = y + h, Z0 = z - d / 2, Z1 = z + d / 2, e = bevel, t = this.tl, A = (py) => ao + (top - ao) * clamp((py - Y0) / Math.min(h, 1.5), 0, 1);
    const F = (n, p, uv) => { const i = p.map((q, k) => this.v(q[0], q[1], q[2], n[0], n[1], n[2], uv[k][0] * t, uv[k][1] * t, A(q[1]))); this.face(...i); };
    const yb = no.includes('b') ? Y0 : Y0 + e;
    if (!no.includes('f')) F([0, 0, -1], [[X1 - e, yb, Z0], [X0 + e, yb, Z0], [X0 + e, Y1 - e, Z0], [X1 - e, Y1 - e, Z0]], [[-X1 + e, yb], [-X0 - e, yb], [-X0 - e, Y1 - e], [-X1 + e, Y1 - e]]);
    if (!no.includes('k')) F([0, 0, 1], [[X0 + e, yb, Z1], [X1 - e, yb, Z1], [X1 - e, Y1 - e, Z1], [X0 + e, Y1 - e, Z1]], [[X0 + e, yb], [X1 - e, yb], [X1 - e, Y1 - e], [X0 + e, Y1 - e]]);
    if (!no.includes('l')) F([-1, 0, 0], [[X0, yb, Z0 + e], [X0, yb, Z1 - e], [X0, Y1 - e, Z1 - e], [X0, Y1 - e, Z0 + e]], [[Z0 + e, yb], [Z1 - e, yb], [Z1 - e, Y1 - e], [Z0 + e, Y1 - e]]);
    if (!no.includes('r')) F([1, 0, 0], [[X1, yb, Z1 - e], [X1, yb, Z0 + e], [X1, Y1 - e, Z0 + e], [X1, Y1 - e, Z1 - e]], [[-Z1 + e, yb], [-Z0 - e, yb], [-Z0 - e, Y1 - e], [-Z1 + e, Y1 - e]]);
    if (!no.includes('t')) F([0, 1, 0], [[X0 + e, Y1, Z1 - e], [X1 - e, Y1, Z1 - e], [X1 - e, Y1, Z0 + e], [X0 + e, Y1, Z0 + e]], [[X0, -Z1], [X1, -Z1], [X1, -Z0], [X0, -Z0]]);
    if (!no.includes('b')) F([0, -1, 0], [[X0 + e, Y0, Z0 + e], [X1 - e, Y0, Z0 + e], [X1 - e, Y0, Z1 - e], [X0 + e, Y0, Z1 - e]], [[X0, Z0], [X1, Z0], [X1, Z1], [X0, Z1]]);
    if (e > 0) { // chanfros do topo e das arestas verticais
      const q = Math.SQRT1_2;
      const E = (n, p) => F(n, p, [[0, 0], [w, 0], [w, e], [0, e]]);
      E([0, q, -q], [[X1 - e, Y1 - e, Z0], [X0 + e, Y1 - e, Z0], [X0 + e, Y1, Z0 + e], [X1 - e, Y1, Z0 + e]]); E([0, q, q], [[X0 + e, Y1 - e, Z1], [X1 - e, Y1 - e, Z1], [X1 - e, Y1, Z1 - e], [X0 + e, Y1, Z1 - e]]);
      E([-q, q, 0], [[X0, Y1 - e, Z0 + e], [X0, Y1 - e, Z1 - e], [X0 + e, Y1, Z1 - e], [X0 + e, Y1, Z0 + e]]); E([q, q, 0], [[X1, Y1 - e, Z1 - e], [X1, Y1 - e, Z0 + e], [X1 - e, Y1, Z0 + e], [X1 - e, Y1, Z1 - e]]);
      E([-q, 0, -q], [[X0 + e, yb, Z0], [X0, yb, Z0 + e], [X0, Y1 - e, Z0 + e], [X0 + e, Y1 - e, Z0]]); E([q, 0, -q], [[X1, yb, Z0 + e], [X1 - e, yb, Z0], [X1 - e, Y1 - e, Z0], [X1, Y1 - e, Z0 + e]]);
      E([q, 0, q], [[X1 - e, yb, Z1], [X1, yb, Z1 - e], [X1, Y1 - e, Z1 - e], [X1 - e, Y1 - e, Z1]]); E([-q, 0, q], [[X0, yb, Z1 - e], [X0 + e, yb, Z1], [X0 + e, Y1 - e, Z1], [X0, Y1 - e, Z1 - e]]);
    }
    return this;
  }
  /** Tubo entre dois pontos locais. */
  tube(a, b, r, seg = 5, o = {}) { const I = this.I; if (r < 0.046 && !o.fixo && I === this.S[0]) this.I = this.S[1]; /* tubo fino: menos de um píxel ao longe; fixo = segura alguma coisa, fica sempre */ this.#tube(a, b, r, seg, o); this.I = I; return this; }
  #tube(a, b, r, seg, { r2 = r, cap = false, ao0 = 1, ao1 = 1, smooth = true }) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1, tx = dx / L, ty = dy / L, tz = dz / L; let ux, uy, uz; if (Math.abs(ty) > 0.9) { ux = 1; uy = 0; uz = 0; } else { ux = 0; uy = 1; uz = 0; }
    let vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux; const l = Math.hypot(vx, vy, vz); vx /= l; vy /= l; vz /= l; ux = vy * tz - vz * ty; uy = vz * tx - vx * tz; uz = vx * ty - vy * tx; const t = this.tl, ring = [];
    const off = seg === 4 ? Math.PI / 4 : 0;
    for (let k = 0; k <= seg; k++) { const g = (k / seg) * Math.PI * 2 + off, c = Math.cos(g), s = Math.sin(g), nx = ux * c + vx * s, ny = uy * c + vy * s, nz = uz * c + vz * s; ring.push([nx, ny, nz, (k / seg) * 6.283 * r * t]); }
    if (smooth && seg > 4) { const i = ring.map((q) => [this.v(a[0] + q[0] * r, a[1] + q[1] * r, a[2] + q[2] * r, q[0], q[1], q[2], q[3], 0, ao0), this.v(b[0] + q[0] * r2, b[1] + q[1] * r2, b[2] + q[2] * r2, q[0], q[1], q[2], q[3], L * t, ao1)]); for (let k = 0; k < seg; k++) this.face(i[k][0], i[k][1], i[k + 1][1], i[k + 1][0]); } else for (let k = 0; k < seg; k++) { const p = ring[k], q = ring[k + 1], nx = p[0] + q[0], ny = p[1] + q[1], nz = p[2] + q[2], m = Math.hypot(nx, ny, nz); const V = (g, e, R, y, ao) => this.v(e[0] + g[0] * R, e[1] + g[1] * R, e[2] + g[2] * R, nx / m, ny / m, nz / m, g[3], y, ao); this.face(V(p, a, r, 0, ao0), V(p, b, r2, L * t, ao1), V(q, b, r2, L * t, ao1), V(q, a, r, 0, ao0)); }
    if (cap) { const c0 = this.v(...b, tx, ty, tz, 0.5, 0.5, ao1), e = ring.map((q) => this.v(b[0] + q[0] * r2, b[1] + q[1] * r2, b[2] + q[2] * r2, tx, ty, tz, q[3], 0, ao1)); for (let k = 0; k < seg; k++) this.I.push(c0, e[k + 1], e[k]); }
    return this;
  }
  /** Corpo de revolução vertical: prof = [[r, y], ...] de baixo para cima. */
  lathe(x, y, z, prof, seg = 16, { smooth = true, aoFn = null } = {}) {
    let acc = 0; for (let j = 0; j < prof.length - 1; j++) { const [r0, y0] = prof[j], [r1, y1] = prof[j + 1], L = Math.hypot(r1 - r0, y1 - y0), nr = (y1 - y0) / L, ny = (r0 - r1) / L, a = aoFn ? aoFn(y0) : 1, b = aoFn ? aoFn(y1) : 1, t = this.tl, id = [], rep = Math.max(1, Math.round(2 * Math.PI * Math.max(r0, r1) * t));
      for (let k = 0; k <= seg; k++) { const g = (k / seg) * Math.PI * 2, c = Math.cos(g), s = Math.sin(g), u = (k / seg) * rep; id.push([this.v(x + c * r0, y + y0, z + s * r0, c * nr, ny, s * nr, u, acc * t, a), this.v(x + c * r1, y + y1, z + s * r1, c * nr, ny, s * nr, u, (acc + L) * t, b)]); }
      for (let k = 0; k < seg; k++) this.face(id[k][0], id[k][1], id[k + 1][1], id[k + 1][0]); acc += L; }
    return this;
  }
  /** Painel do atlas virado para a pista (-z). r = [u0,v0,u1,v1]; pitch inclina o topo para a frente. */
  ad(x, y, z, w, h, r, { emit = 0, tint = '#ffffff', back = null, rough = 1, flip = false, lean = 0 } = {}) {
    this.use('ad', tint, { emit, rough }); const f = flip ? 1 : -1, z1 = z + f * lean;
    if (!flip) this.quad([x + w / 2, y, z], [x - w / 2, y, z], [x - w / 2, y + h, z1], [x + w / 2, y + h, z1], r); else this.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z1], [x - w / 2, y + h, z1], r);
    if (back) { this.use('paint', back); this.box(x, y - 0.04, z + 0.05 * (flip ? -1 : 1), w + 0.08, h + 0.08, 0.09, { no: '' }); } return this;
  }
  /** Treliça de secção quadrada entre dois pontos (horizontal ou vertical). */
  truss(a, b, w, h, bay, r = 0.05, rd = 0.03) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz), n = Math.max(1, Math.round(L / bay)), vert = Math.abs(dy) > L * 0.7; const lx = -dz / (Math.hypot(dx, dz) || 1), lz = dx / (Math.hypot(dx, dz) || 1);
    const c = vert ? [[-w / 2, 0, -h / 2], [w / 2, 0, -h / 2], [w / 2, 0, h / 2], [-w / 2, 0, h / 2]] : [[lx * w / 2, 0, lz * w / 2], [-lx * w / 2, 0, -lz * w / 2], [-lx * w / 2, h, -lz * w / 2], [lx * w / 2, h, lz * w / 2]];
    const P = (k, t) => [a[0] + dx * t + c[k][0], a[1] + dy * t + c[k][1], a[2] + dz * t + c[k][2]];
    for (let k = 0; k < 4; k++) this.tube(P(k, 0), P(k, 1), r, 6, { fixo: true }); for (let q = 0; q < n; q++) for (let k = 0; k < 4; k++) { const j = (k + 1) % 4, t0 = q / n, t1 = (q + 1) / n; if (q % 2) this.tube(P(k, t0), P(j, t1), rd, 4); else this.tube(P(j, t0), P(k, t1), rd, 4); }
    for (const t of [0, 1]) for (let k = 0; k < 4; k++) this.tube(P(k, t), P((k + 1) % 4, t), rd, 4); return this;
  }
  build() {
    const g = new THREE.BufferGeometry(), n = this.k, N = new Int8Array(n * 4); for (let i = 0; i < n; i++) { N[i * 4] = Math.round(this.N[i * 3] * 127); N[i * 4 + 1] = Math.round(this.N[i * 3 + 1] * 127); N[i * 4 + 2] = Math.round(this.N[i * 3 + 2] * 127); }
    // posições relativas ao centro do bloco: mais precisão e caixas certas
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.P), 3)); g.computeBoundingBox(); const c = this.pivot ? new THREE.Vector3() : g.boundingBox.getCenter(new THREE.Vector3()); g.translate(-c.x, -c.y, -c.z);
    g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.U), 2)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.C), 4, true)); g.setAttribute('mat', new THREE.BufferAttribute(new Uint8Array(this.M), 4)); const [sc, sp, sl] = this.S, I = sl.concat(sc, sp); g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1)); g.userData.seg = [sl.length, sc.length, sp.length];
    g.computeBoundingSphere(); g.computeBoundingBox(); this.P = this.N = this.U = this.C = this.M = this.I = this.S = null; return { geometry: g, center: c };
  }
}
/** Conjunto de blocos por chave. */
export class Blocks { constructor() { this.map = new Map(); } get(k) { let b = this.map.get(k); if (!b) this.map.set(k, (b = new Builder(k))); return b; } }
export const CHUNK = 200;
export const chunkKey = (track, s) => 't' + Math.floor(track.wrap(s) / CHUNK);
