// Núcleo da pista: geometria, alturas, superfícies, projeção mundo <-> (s, d) e linha ideal.
// Sem dependências de three.js nem do DOM: corre igual no browser e em Node (testes).
//
// Convenções (IMPORTANTES, valem para o projeto todo):
//   s = distância ao longo da linha central (m), 0 na meta, cresce no sentido da corrida, dá a volta em track.length
//   d = desvio lateral (m), POSITIVO PARA A ESQUERDA de quem conduz
//   frente = (sin h, 0, cos h); esquerda = (cos h, 0, -sin h); h = heading (rad, yaw em torno de +Y)
//   curvature > 0 = curva para a esquerda
import { circuito } from './circuits.js';
import { diz } from './lingua.js';
import { aosPoucos } from './cede.js';
import { LINES as LINES_CABO } from '../sim/lines.data.js'; // linha de tempo mínimo já otimizada (tools/otimiza_linhas.mjs)
import { LINHAS } from '../sim/linhas.circuitos.js'; // o mesmo para os outros circuitos

export const SURFACE = { ASPHALT: 0, KERB: 1, GRASS: 2, GRAVEL: 3, RUNOFF: 4 };
export const SURFACE_NAME = ['asphalt', 'kerb', 'grass', 'gravel', 'runoff'];
export const KERB_WIDTH = 1.5;
const RUN = { grass: SURFACE.GRASS, gravel: SURFACE.GRAVEL, asphalt: SURFACE.RUNOFF };

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// Resto sempre positivo. Quase sempre `a` já está em [-n, 2n[ e basta uma soma (exata), sem a divisão, que é cara. mod() é curta de propósito, para ser embutida em quem a chama.
const mod = (a, n) => (a >= 0 && a < n ? a : resto(a, n));
function resto(a, n) { if (a >= n && a < 2 * n) return a - n; if (a < 0 && a > -n) return a + n; const r = a % n; return r < 0 ? r + n : r; }
/** Igual a Math.hypot(x, y), até ao último bit, mas sem reservar memória a cada chamada. */
export const hipot = (x, y) => { x = Math.abs(x); y = Math.abs(y); if (x < y) { const t = x; x = y; y = t; } if (x === 0) return y; y /= x; return Math.sqrt(1 + y * y) * x; };
const wrapAngle = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

/** Perfil de altura (m) do corretor; u = 0 junto à pista, 1 no lado de fora. */
export const kerbHeight = (u) => 0.05 * smoothstep(0, 0.35, u) * (1 - smoothstep(0.86, 1, u));

function gauss(arr, sigma) { // suavização gaussiana periódica
  const n = arr.length, r = Math.ceil(sigma * 3), k = [], out = new Float64Array(n);
  let sum = 0; for (let j = -r; j <= r; j++) { const w = Math.exp((-j * j) / (2 * sigma * sigma)); k.push(w); sum += w; }
  for (let i = 0; i < n; i++) { let a = 0; for (let j = -r; j <= r; j++) a += k[j + r] * arr[mod(i + j, n)]; out[i] = a / sum; }
  return out;
}
function resample(xs, zs, count) { // reamostra uma linha fechada com espaçamento uniforme
  const n = xs.length, cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; cum[i + 1] = cum[i] + Math.hypot(xs[j] - xs[i], zs[j] - zs[i]); }
  const L = cum[n], m = count || Math.round(L), X = new Float64Array(m), Z = new Float64Array(m);
  for (let i = 0, k = 0; i < m; i++) { const t = (i / m) * L; while (cum[k + 1] < t) k++; const f = (t - cum[k]) / (cum[k + 1] - cum[k] || 1), j = (k + 1) % n; X[i] = xs[k] + (xs[j] - xs[k]) * f; Z[i] = zs[k] + (zs[j] - zs[k]) * f; }
  return { X, Z, L };
}
// Ruído de valor suave e determinístico
function hash2(ix, iz) { let h = (ix * 374761393 + iz * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
export function noise2(x, z) { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10); const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1); return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1; }
export function fbm(x, z, oct = 4) { let a = 0.5, s = 0, f = 1; for (let i = 0; i < oct; i++) { s += a * noise2(x * f + i * 17.3, z * f - i * 9.1); f *= 2.03; a *= 0.5; } return s; }

export class Track {
  /** @param spec um elemento de CIRCUITOS (circuits.js) */
  constructor(spec = circuito('cabo'), jaToda = true) {
    this.spec = spec; this.id = spec.id; this.name = spec.nome; this.paisagem = spec.paisagem; this.seaLevel = spec.paisagem.nivel;
    if (jaToda) for (const _ of this.obra()) { /* tudo de seguida */ }
  }
  /** A construção em passos curtos: demora meio segundo e, feita de seguida, prendia o menu. */
  *obra() { this.#centreline(); yield; this.#profile(); yield; this.#corners(); this.#edges(); this.#index(); yield; yield* this.#walls(); yield; yield* this.#terrain(); yield; this.#racingLine(); yield; this.#features(); }

  // ---------- construção ----------
  #centreline() {
    const CORNERS = this.spec.cantos, START = this.spec.meta, n = CORNERS.length, xs = [], zs = [], apexXZ = [];
    const C = CORNERS.map((b, i) => { const a = CORNERS[(i + n - 1) % n], c = CORNERS[(i + 1) % n]; const h1 = Math.atan2(b.z - a.z, b.x - a.x), h2 = Math.atan2(c.z - b.z, c.x - b.x), turn = wrapAngle(h2 - h1); return { ...b, h1, h2, turn, tan: b.r * Math.tan(Math.abs(turn) / 2) }; });
    const step = 0.5;
    for (let i = 0; i < n; i++) {
      const b = C[i], a = C[(i + n - 1) % n], sg = Math.sign(b.turn);
      const p0 = [a.x + Math.cos(a.h2) * a.tan, a.z + Math.sin(a.h2) * a.tan], p1 = [b.x - Math.cos(b.h1) * b.tan, b.z - Math.sin(b.h1) * b.tan];
      const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), m = Math.max(1, Math.round(L / step));
      for (let k = 0; k < m; k++) { xs.push(p0[0] + ((p1[0] - p0[0]) * k) / m); zs.push(p0[1] + ((p1[1] - p0[1]) * k) / m); }
      const cx = p1[0] - Math.sin(b.h1) * sg * b.r, cz = p1[1] + Math.cos(b.h1) * sg * b.r, q = Math.max(2, Math.round((b.r * Math.abs(b.turn)) / step));
      for (let k = 0; k < q; k++) { const ang = b.h1 + (b.turn * k) / q; xs.push(cx + Math.sin(ang) * sg * b.r); zs.push(cz - Math.cos(ang) * sg * b.r); if (k === q >> 1) apexXZ.push([xs.at(-1), zs.at(-1)]); }
    }
    let { X, Z } = resample(xs, zs);
    X = gauss(X, 9); Z = gauss(Z, 9);
    let r = resample(X, Z); // ~1 m entre amostras
    let k0 = 0, best = 1e9; for (let i = 0; i < r.X.length; i++) { const q = (r.X[i] - START.x) ** 2 + (r.Z[i] - START.z) ** 2; if (q < best) { best = q; k0 = i; } }
    const N = r.X.length; this.n = N; this.length = r.L; this.ds = r.L / N;
    const F = () => new Float32Array(N);
    this.px = F(); this.py = F(); this.pz = F(); this.tx = F(); this.ty = F(); this.tz = F(); this.lx = F(); this.lz = F();
    this.heading = F(); this.curvature = F(); this.slope = F(); this.bank = F(); this.halfWidth = F();
    this.wallL = F(); this.wallR = F(); this.outerL = F(); this.outerR = F(); this.kerbL = F(); this.kerbR = F();
    this.runL = new Uint8Array(N).fill(SURFACE.GRASS); this.runR = new Uint8Array(N).fill(SURFACE.GRASS); this.cornerId = new Int8Array(N).fill(-1);
    for (let i = 0; i < N; i++) { this.px[i] = r.X[(i + k0) % N]; this.pz[i] = r.Z[(i + k0) % N]; }
    const h = new Float64Array(N);
    for (let i = 0; i < N; i++) { const a = mod(i - 1, N), b = (i + 1) % N; const dx = this.px[b] - this.px[a], dz = this.pz[b] - this.pz[a], l = Math.hypot(dx, dz); this.tx[i] = dx / l; this.tz[i] = dz / l; this.lx[i] = dz / l; this.lz[i] = -dx / l; h[i] = Math.atan2(dx, dz); this.heading[i] = h[i]; }
    const k = new Float64Array(N); for (let i = 0; i < N; i++) k[i] = wrapAngle(h[(i + 2) % N] - h[mod(i - 2, N)]) / (4 * this.ds);
    this.curvature.set(gauss(k, 4));
    // vértices do polígono; os que têm nome são as curvas numeradas, os `liga` prolongam a curva anterior e os `dobra` são só geometria
    this.nos = apexXZ.map(([x, z], i) => { let bi = 0, bd = 1e9; for (let j = 0; j < N; j++) { const q = (this.px[j] - x) ** 2 + (this.pz[j] - z) ** 2; if (q < bd) { bd = q; bi = j; } } return { iApex: bi, spec: CORNERS[i], angle: C[i].turn }; });
    this.corners = []; for (const v of this.nos) { if (v.spec.name) this.corners.push({ index: this.corners.length, number: this.corners.length + 1, name: diz(v.spec.name), iApex: v.iApex, spec: v.spec, angle: v.angle, extra: 0 }); else if (v.spec.liga) { const c = this.corners.at(-1); c.extra = mod(v.iApex - c.iApex, N); c.angle += v.angle; } }
  }

  #profile() {
    const N = this.n, y = new Float64Array(N), c = this.nos.slice();
    if (this.id !== 'cabo') { const a = c.at(-1), b = c[0], L = mod(b.iApex - a.iApex, N), no = (s) => { const i = mod(Math.round(s / this.ds), N), t = mod(i - a.iApex, N) / L; return { iApex: i, spec: { y: a.spec.y + (b.spec.y - a.spec.y) * t } }; }; c.push(no(-400)); c.unshift(no(300)); } // reta da meta com declive constante
    const m = c.length;
    for (let q = 0; q < m; q++) { // Hermite periódico entre altitudes das curvas
      const p0 = c[(q + m - 1) % m], p1 = c[q], p2 = c[(q + 1) % m], p3 = c[(q + 2) % m];
      const d01 = mod(p1.iApex - p0.iApex, N), d12 = mod(p2.iApex - p1.iApex, N), d23 = mod(p3.iApex - p2.iApex, N);
      const m1 = ((p2.spec.y - p1.spec.y) / d12 * d01 + (p1.spec.y - p0.spec.y) / d01 * d12) / (d01 + d12), m2 = ((p3.spec.y - p2.spec.y) / d23 * d12 + (p2.spec.y - p1.spec.y) / d12 * d23) / (d12 + d23);
      for (let k = 0; k < d12; k++) { const t = k / d12, t2 = t * t, t3 = t2 * t; y[(p1.iApex + k) % N] = (2 * t3 - 3 * t2 + 1) * p1.spec.y + (t3 - 2 * t2 + t) * d12 * m1 + (-2 * t3 + 3 * t2) * p2.spec.y + (t3 - t2) * d12 * m2; }
    }
    // ondulações longas e suaves para as retas não serem planas
    for (let i = 0; i < N; i++) y[i] += 1.1 * Math.sin((i / N) * Math.PI * 2 * 9 + 1.3) + 0.6 * Math.sin((i / N) * Math.PI * 2 * 17);
    const ys = gauss(y, 32); this.py.set(ys);
    for (let i = 0; i < N; i++) { const s = (ys[(i + 1) % N] - ys[mod(i - 1, N)]) / (2 * this.ds); this.slope[i] = s; const l = Math.hypot(1, s); this.tx[i] /= l; this.tz[i] /= l; this.ty[i] = s / l; }
    this.tl = new Float64Array(N); for (let i = 0; i < N; i++) this.tl[i] = hipot(this.tx[i], this.tz[i]); // comprimento horizontal da tangente, usado em cada projeção
  }

  #corners() {
    const N = this.n, K = this.curvature;
    for (const c of this.corners) {
      let i = c.iApex, pk = 0; for (let j = -25; j <= 25 + c.extra; j++) { const a = mod(c.iApex + j, N); if (Math.abs(K[a]) > Math.abs(pk)) { pk = K[a]; i = a; } }
      c.dir = Math.sign(pk); c.radius = 1 / Math.abs(pk); const lim = Math.abs(pk) * 0.18;
      let a = c.iApex, b = c.iApex + c.extra; while (K[mod(a - 1, N)] * c.dir > lim) a--; while (K[mod(b + 1, N)] * c.dir > lim) b++;
      c.iStart = mod(a, N); c.iEnd = mod(b, N); c.sStart = c.iStart * this.ds; c.sEnd = c.iEnd * this.ds; c.sApex = c.iApex * this.ds; c.lengthM = (b - a) * this.ds;
      if (c.extra) { c.iApex = mod(c.iApex + Math.round(c.extra / 2), N); c.sApex = c.iApex * this.ds; }
      for (let j = a; j <= b; j++) this.cornerId[mod(j, N)] = c.index;
    }
    this.straights = this.corners.map((c, q) => { const nx = this.corners[(q + 1) % this.corners.length]; return { after: c.number, sStart: c.sEnd, sEnd: nx.sStart, length: mod(nx.sStart - c.sEnd, this.length) }; });
  }

  #edges() {
    const N = this.n, hw = new Float64Array(N).fill(this.spec.largura ? this.spec.largura / 2 : 7.5), bank = new Float64Array(N), kl = new Float64Array(N), kr = new Float64Array(N);
    const range = (a, b, f) => { const L = mod(b - a, N); for (let q = 0; q <= L; q++) f(mod(a + q, N), q, L); };
    range(mod(-420, N), Math.min(640, this.corners[0].iStart), (i) => { hw[i] = 8.4; });
    for (let i = 0; i < N; i++) bank[i] = -Math.sign(this.curvature[i]) * Math.min(0.055, Math.abs(this.curvature[i]) * 5);
    for (const c of this.corners) {
      if (c.spec.bank) range(c.iStart, c.iEnd, (i) => { bank[i] = -c.dir * c.spec.bank; });
      const inn = c.dir > 0 ? kl : kr, out = c.dir > 0 ? kr : kl, len = mod(c.iEnd - c.iStart, N);
      range(mod(c.iStart + Math.round(len * 0.12), N), mod(c.iEnd + 6, N), (i) => { inn[i] = 1; });
      range(mod(c.iApex + Math.round(len * 0.22), N), mod(c.iEnd + 38, N), (i) => { out[i] = 1; });
      if (c.radius < 90) range(mod(c.iStart - 34, N), mod(c.iStart + 6, N), (i) => { out[i] = 1; });
      const ro = c.dir > 0 ? this.runR : this.runL, ri = c.dir > 0 ? this.runL : this.runR;
      range(mod(c.iStart - 25, N), mod(c.iEnd + 55, N), (i) => { ro[i] = RUN[c.spec.run]; });
      range(c.iStart, c.iEnd, (i) => { if (c.radius < 60) ri[i] = SURFACE.GRASS; });
    }
    this.halfWidth.set(gauss(hw, 28)); this.bank.set(gauss(bank, 14));
    const taper = gauss(kl, 2.5), taper2 = gauss(kr, 2.5);
    for (let i = 0; i < N; i++) { this.kerbL[i] = KERB_WIDTH * smoothstep(0.1, 0.9, taper[i]); this.kerbR[i] = KERB_WIDTH * smoothstep(0.1, 0.9, taper2[i]); }
  }

  #index() { // grelha espacial para projeções rápidas
    this.cell = 24; this.gx0 = -2400; this.gz0 = -2200; this.gw = 200; this.gh = 200; this.grid = new Map();
    for (let i = 0; i < this.n; i += 3) { const cx = Math.floor((this.px[i] - this.gx0) / this.cell), cz = Math.floor((this.pz[i] - this.gz0) / this.cell); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const k = (cz + b) * this.gw + cx + a; let l = this.grid.get(k); if (!l) this.grid.set(k, (l = [])); l.push(i); } }
  }
  #nearestIndex(x, z, hint = -1) { // chamada centenas de milhares de vezes ao construir o mundo: sem funções internas nem divisões
    const N = this.n, px = this.px, pz = this.pz; let bi = -1, bd = Infinity, u, v, q;
    if (hint >= 0) { // caminhada local a partir do último índice
      bi = mod(Math.round(hint), N); u = px[bi] - x; v = pz[bi] - z; bd = u * u + v * v;
      for (let st = 16; st > 0; st >>= 2) for (;;) {
        let a = bi - st, b = bi + st, novo = bi; if (a < 0) a += N; if (b >= N) b -= N;
        u = px[a] - x; v = pz[a] - z; q = u * u + v * v; if (q < bd) { novo = a; bd = q; } u = px[b] - x; v = pz[b] - z; q = u * u + v * v; if (q < bd) { novo = b; bd = q; }
        if (novo === bi) break; bi = novo;
      }
      if (bd < 55 * 55) return bi;
      bi = -1; bd = Infinity;
    }
    const l = this.grid.get(Math.floor((z - this.gz0) / this.cell) * this.gw + Math.floor((x - this.gx0) / this.cell));
    if (l) for (let k = 0, m = l.length; k < m; k++) { const i = l[k]; u = px[i] - x; v = pz[i] - z; q = u * u + v * v; if (q < bd) { bd = q; bi = i; } }
    if (bi < 0 || bd > 48 * 48) for (let i = 0; i < N; i += 12) { u = px[i] - x; v = pz[i] - z; q = u * u + v * v; if (q < bd) { bd = q; bi = i; } }
    for (let j = -12, c = bi; j <= 12; j++) { let i = c + j; if (i < 0) i += N; else if (i >= N) i -= N; u = px[i] - x; v = pz[i] - z; q = u * u + v * v; if (q < bd) { bd = q; bi = i; } }
    return bi;
  }

  *#walls() {
    const N = this.n, wantL = new Float64Array(N), wantR = new Float64Array(N);
    const M0 = this.spec.margem ?? 7.5; // m entre o asfalto e o muro
    for (let i = 0; i < N; i++) { wantL[i] = this.halfWidth[i] + M0; wantR[i] = this.halfWidth[i] + M0; }
    for (const c of this.corners) {
      const out = c.dir > 0 ? wantR : wantL, inn = c.dir > 0 ? wantL : wantR, a = c.iStart - 45, b = a + mod(c.iEnd - c.iStart, N) + 45 + 75;
      for (let j = a; j <= b; j++) { const i = mod(j, N), f = smoothstep(a, a + 45, j) * (1 - smoothstep(b - 60, b, j)); out[i] = Math.max(out[i], this.halfWidth[i] + M0 + (c.spec.out - 4) * f); }
      for (let j = c.iStart - 20, e = c.iStart + mod(c.iEnd - c.iStart, N) + 20; j <= e; j++) { const i = mod(j, N); inn[i] = Math.max(inn[i], this.halfWidth[i] + M0 + 1.5); }
    }
    // reta da meta: muro das boxes à direita, muro da bancada à esquerda
    for (let j = -330; j <= 330; j++) { const i = mod(j, N), f = smoothstep(-330, -270, j) * (1 - smoothstep(270, 330, j)); wantR[i] += (this.halfWidth[i] + 3.2 - wantR[i]) * f; wantL[i] += (this.halfWidth[i] + 4.5 - wantL[i]) * f; }
    // limite pelo eixo medial: o ponto lateral tem de continuar a ter esta amostra como a mais próxima
    const free = (i, side) => { let lo = 0; for (let d = 6; d <= 90; d += 2) { const x = this.px[i] + this.lx[i] * d * side, z = this.pz[i] + this.lz[i] * d * side, j = this.#nearestIndex(x, z), dd = Math.hypot(this.px[j] - x, this.pz[j] - z); if (dd < d - 0.35) break; lo = d; } return lo; };
    for (const [want, wall, outer, side] of [[wantL, this.wallL, this.outerL, 1], [wantR, this.wallR, this.outerR, -1]]) {
      const lim = new Float64Array(N); for (let i = 0; i < N; i += 2) { if (i % 256 === 0) yield; lim[i] = free(i, side); lim[(i + 1) % N] = lim[i]; }
      const mn = new Float64Array(N); for (let i = 0; i < N; i++) { let v = 1e9; for (let j = -10; j <= 10; j += 2) v = Math.min(v, lim[mod(i + j, N)]); mn[i] = v; }
      const w = new Float64Array(N); for (let i = 0; i < N; i++) w[i] = Math.min(want[i], Math.max(this.halfWidth[i] + 2.6, mn[i] * 0.8));
      const ws = gauss(w, 7), os = gauss(mn, 5);
      for (let i = 0; i < N; i++) { wall[i] = Math.min(ws[i], Math.max(this.halfWidth[i] + 2.6, mn[i] * 0.88)); outer[i] = Math.max(wall[i] + 1, Math.min(wall[i] + 26, os[i] * 0.97)); }
    }
  }

  *#terrain() { // campo de alturas natural (grelha regular), interpola as cotas da pista e cria colinas/costa
    const c = 10, x0 = -2300, z0 = -1900, w = 441, h = 391; const H = new Float32Array(w * h), D = new Float32Array(w * h);
    const S = []; for (let i = 0; i < this.n; i += 18) S.push(this.px[i], this.pz[i], this.py[i]);
    const P = this.paisagem, M = P.mar, mx = M ? Math.cos(M.ang) : 0, mz = M ? Math.sin(M.ang) : 0, nivel = this.seaLevel, lagos = this.#lagos(P);
    for (let b = 0; b < h; b++) { if (b % 8 === 0) yield; for (let a = 0; a < w; a++) {
      const x = x0 + a * c, z = z0 + b * c; let sw = 0, sy = 0, md = 1e12;
      for (let q = 0; q < S.length; q += 3) { const d2 = (S[q] - x) ** 2 + (S[q + 1] - z) ** 2 + 30; if (d2 < md) md = d2; const ww = 1 / (d2 * d2); sw += ww; sy += ww * S[q + 2]; }
      const dist = Math.sqrt(md), far = smoothstep(35, 380, dist), vfar = smoothstep(350, 1100, dist);
      const u = x * mx + z * mz, v = z * mx - x * mz, west = P.oeste ?? smoothstep(500, -1400, u), n1 = fbm(x / 430 + 3.7, z / 430 - 1.2, 4), n2 = fbm(x / 95, z / 95, 3);
      let y = sy / sw - 0.9 * smoothstep(20, 60, dist) + far * (n1 * 34 + 9) * P.relevo + smoothstep(25, 120, dist) * n2 * 3.2 * Math.min(1, P.relevo) + vfar * (40 + 75 * west + 60 * fbm(x / 800, z / 800 + 5, 3)) * P.serra;
      if (M) { const coast = costa(M, v); let sea = smoothstep(coast - 70, coast + 55, u); if (M.junto) sea *= smoothstep(M.junto, M.junto + 40, dist); y = y * (1 - sea) + (nivel - 16) * sea; }
      for (const l of lagos) { const f = (1 - smoothstep(l.r * 0.75, l.r * 1.25, Math.hypot(x - l.x, z - l.z) + 14 * noise2(x / 45, z / 45))) * smoothstep(38, 85, dist); y = y * (1 - f) + Math.min(y, nivel - 5) * f; }
      H[b * w + a] = y; D[b * w + a] = dist;
    } }
    this.terrain = { cell: c, x0, z0, w, h, H, D };
  }
  /** Lagos: 'dentro' procura o ponto do interior mais afastado da pista. */
  #lagos(P) {
    if (P.lagos !== 'dentro') return P.lagos || []; let b = null; const N = this.n, dentro = (x, z) => { let c = false; for (let i = 0, j = N - 8; i < N; j = i, i += 8) if (this.pz[i] > z !== this.pz[j] > z && x < ((this.px[j] - this.px[i]) * (z - this.pz[i])) / (this.pz[j] - this.pz[i]) + this.px[i]) c = !c; return c; };
    for (let x = -1200; x < 1000; x += 20) for (let z = -1200; z < 1300; z += 20) { let d = 1e9; for (let i = 0; i < N; i += 10) d = Math.min(d, (this.px[i] - x) ** 2 + (this.pz[i] - z) ** 2); if ((!b || d > b.d) && dentro(x, z)) b = { x, z, d }; }
    return b ? [{ x: b.x, z: b.z, r: Math.min(170, Math.sqrt(b.d) * 0.72) }] : [];
  }
  #grid(arr, x, z) { const t = this.terrain, u = clamp((x - t.x0) / t.cell, 0, t.w - 1.001), v = clamp((z - t.z0) / t.cell, 0, t.h - 1.001), a = Math.floor(u), b = Math.floor(v), fu = u - a, fv = v - b, k = b * t.w + a; return (arr[k] * (1 - fu) + arr[k + 1] * fu) * (1 - fv) + (arr[k + t.w] * (1 - fu) + arr[k + t.w + 1] * fu) * fv; }

  #racingLine() { // `lines` = linhas otimizadas deste traçado, ou null;
    const LINES = (this.lines = [this.id === 'cabo' ? LINES_CABO : LINHAS[this.id]].find((l) => l && Math.abs(l.length - this.length) < 0.5) ?? null);
    // a mesma linha que a IA segue; se o traçado mudar, curvatura mínima por relaxação multi-resolução até se voltar a otimizar
    const N = this.n, D = new Float64Array(N), ok = !!LINES;
    if (ok) { const a = LINES.d[0], m = LINES.count; for (let i = 0; i < N; i++) { const x = (i / N) * m, j = Math.floor(x), f = x - j; D[i] = (a[j % m] * (1 - f) + a[(j + 1) % m] * f) / 100; } }
    for (const st of ok ? [] : [64, 32, 16, 8, 4]) {
      const idx = []; for (let i = 0; i < N; i += st) idx.push(i); const m = idx.length;
      const X = (q) => this.px[idx[q]] + this.lx[idx[q]] * D[idx[q]], Z = (q) => this.pz[idx[q]] + this.lz[idx[q]] * D[idx[q]];
      for (let it = 0; it < 420; it++) for (let q = 0; q < m; q++) {
        const i = idx[q], a = mod(q - 2, m), b = mod(q - 1, m), c = (q + 1) % m, d = (q + 2) % m;
        const gx = X(a) - 4 * X(b) - 4 * X(c) + X(d) + 6 * this.px[i], gz = Z(a) - 4 * Z(b) - 4 * Z(c) + Z(d) + 6 * this.pz[i];
        const lim = this.halfWidth[i] - 1.25, t = -(gx * this.lx[i] + gz * this.lz[i]) / 6; D[i] = clamp(D[i] + (t - D[i]) * 0.9, -lim, lim);
      }
      for (let q = 0; q < m; q++) { const a = idx[q], b = idx[(q + 1) % m], L = mod(b - a, N); for (let k = 1; k < L; k++) { const t = k / L, tt = t; D[(a + k) % N] = D[a] * (1 - tt) + D[b] * tt; } }
    }
    this.raceD = new Float32Array(gauss(D, 5)); this.raceK = new Float32Array(N);
    const X = new Float64Array(N), Z = new Float64Array(N); for (let i = 0; i < N; i++) { X[i] = this.px[i] + this.lx[i] * this.raceD[i]; Z[i] = this.pz[i] + this.lz[i] * this.raceD[i]; }
    const k = new Float64Array(N); for (let i = 0; i < N; i++) { const a = mod(i - 5, N), b = (i + 5) % N; const h1 = Math.atan2(X[i] - X[a], Z[i] - Z[a]), h2 = Math.atan2(X[b] - X[i], Z[b] - Z[i]); k[i] = wrapAngle(h2 - h1) / (0.5 * (Math.hypot(X[i] - X[a], Z[i] - Z[a]) + Math.hypot(X[b] - X[i], Z[b] - Z[i]))); }
    this.raceK.set(gauss(k, 5)); // curvatura assinada da linha ideal
  }

  #features() {
    const L = this.length;
    const perto = (s) => this.corners.reduce((a, c) => (Math.abs(c.sStart - s) < Math.abs(a.sStart - s) ? c : a)).sStart;
    this.sectors = this.id === 'cabo' ? [this.corners[4].sStart, this.corners[10].sStart] : [perto(L / 3), perto((2 * L) / 3)]; // fim do setor 1 e do setor 2 (o 3 acaba na meta)
    const st = this.straights.filter((q) => q.length > 230); // zonas de DRS nas três retas maiores
    this.drsZones = [...st].sort((a, b) => b.length - a.length).slice(0, 3).map((q) => ({ sStart: mod(q.sStart + 90, L), sEnd: mod(q.sEnd - 60, L), sDetect: mod(q.sStart - 60, L) })).sort((a, b) => a.sStart - b.sStart);
  }

  // ---------- consulta ----------
  wrap(s) { return mod(s, this.length); }
  /** Diferença assinada a-b ao longo da volta, em [-L/2, L/2]. */
  deltaS(a, b) { const L = this.length; let d = mod(a - b, L); if (d > L / 2) d -= L; return d; }
  index(s) { const i = Math.floor(mod(s, this.length) / this.ds); return i >= this.n ? 0 : i; }
  /** Interpola linearmente qualquer array por amostra (ex.: track.at(track.wallL, s)). */
  at(arr, s) { const n = this.n, u = mod(s, this.length) / this.ds, q = Math.floor(u), i = q >= n ? 0 : q, a = arr[i]; return a + (arr[i + 1 >= n ? 0 : i + 1] - a) * (u - q); }
  headingAt(s) { const u = mod(s, this.length) / this.ds, i = Math.floor(u) % this.n, f = u - Math.floor(u); return this.heading[i] + wrapAngle(this.heading[(i + 1) % this.n] - this.heading[i]) * f; }

  /** (x, z) -> { s, d, i }. Passa hintS (último s conhecido) para ser rápido e não saltar entre troços. */
  project(x, z, hintS = -1, out = {}) {
    const i = this.#nearestIndex(x, z, hintS >= 0 ? hintS / this.ds : -1), dx = x - this.px[i], dz = z - this.pz[i];
    const l = this.tl[i], along = (dx * this.tx[i] + dz * this.tz[i]) / l, d0 = dx * this.lx[i] + dz * this.lz[i];
    const k = this.curvature[i], q = clamp(1 - k * d0, 0.25, 4), ds = clamp(along / q, -this.ds, this.ds);
    out.i = i; out.s = mod(i * this.ds + ds, this.length); out.d = d0 + 0.5 * k * ds * ds * q; return out;
  }
  /** Altura da superfície no corredor da pista (pista, corretor, escapatória). */
  corridorY(s, d) {
    const n = this.n, u = mod(s, this.length) / this.ds, q = Math.floor(u), i = q >= n ? 0 : q, j = i + 1 >= n ? 0 : i + 1, f = u - q, W = this.halfWidth, Y = this.py, B = this.bank; // como at(), com o índice partilhado
    const a = Math.abs(d), hw = W[i] + (W[j] - W[i]) * f; let y = Y[i] + (Y[j] - Y[i]) * f + d * (B[i] + (B[j] - B[i]) * f);
    if (a > hw) { const K = d > 0 ? this.kerbL : this.kerbR, kw = K[i] + (K[j] - K[i]) * f; if (kw > 0.05 && a < hw + kw) y += kerbHeight((a - hw) / kw); else y -= 0.04 * smoothstep(hw + kw, hw + kw + 1.2, a); }
    return y;
  }
  /** Altura do chão em qualquer ponto do mundo (pista + terreno), contínua. */
  groundHeight(x, z, hintS = -1) {
    const p = this.project(x, z, hintS, this.#tmp), a = Math.abs(p.d);
    const w = this.at(p.d > 0 ? this.wallL : this.wallR, p.s), o = this.at(p.d > 0 ? this.outerL : this.outerR, p.s);
    if (a >= o) return this.#grid(this.terrain.H, x, z);
    const y = this.corridorY(p.s, p.d); if (a <= w) return y;
    const t = smoothstep(w, o, a); return y * (1 - t) + this.#grid(this.terrain.H, x, z) * t;
  }
  #tmp = {};
  /** Normal do chão [x, y, z] por diferenças finitas. */
  groundNormal(x, z, e = 0.6) { const a = this.groundHeight(x - e, z), b = this.groundHeight(x + e, z), c = this.groundHeight(x, z - e), d = this.groundHeight(x, z + e), nx = (a - b) / (2 * e), nz = (c - d) / (2 * e), l = Math.hypot(nx, 1, nz); return [nx / l, 1 / l, nz / l]; }
  /** Distância horizontal aproximada (±8 m) à linha central; barata, boa para espalhar vegetação. */
  roughDistance(x, z) { return this.#grid(this.terrain.D, x, z); }
  /** Ponto do mundo em (s, d), com altura h acima do chão. out: { x, y, z } (serve um THREE.Vector3). */
  toWorld(s, d, out = {}, h = 0) {
    const u = mod(s, this.length) / this.ds, i = Math.floor(u) % this.n, j = (i + 1) % this.n, f = u - Math.floor(u), g = 1 - f;
    let lx = this.lx[i] * g + this.lx[j] * f, lz = this.lz[i] * g + this.lz[j] * f; const l = hipot(lx, lz); lx /= l; lz /= l;
    const x = this.px[i] * g + this.px[j] * f + lx * d, z = this.pz[i] * g + this.pz[j] * f + lz * d;
    const w = this.at(d > 0 ? this.wallL : this.wallR, s); out.x = x; out.z = z; out.y = (Math.abs(d) <= w ? this.corridorY(s, d) : this.groundHeight(x, z)) + h; return out;
  }
  /** Código SURFACE.* em (s, d). */
  surfaceAt(s, d) {
    const i = this.index(s), a = Math.abs(d), hw = this.halfWidth[i]; if (a <= hw) return SURFACE.ASPHALT;
    if (a <= hw + (d > 0 ? this.kerbL[i] : this.kerbR[i])) return SURFACE.KERB;
    return d > 0 ? this.runL[i] : this.runR[i];
  }
  /** Lugar k da grelha (0 = pole). Duas filas alternadas, 8 m entre lugares. */
  gridSlot(k) { const s = mod(-(k + 1) * 8 - 4, this.length), d = k % 2 === 0 ? 3.6 : -3.6, o = this.toWorld(s, d); return { s, d, x: o.x, y: o.y, z: o.z, heading: this.headingAt(s) }; }
  /** Número da curva em s ou 0 em reta. */
  cornerAt(s) { return this.cornerId[this.index(s)] + 1; }
}

/** Distância da costa à origem, medida para o lado do mar; v = posição ao longo da costa. */
export const costa = (mar, v) => mar.dist + 55 * noise2(v / 260, 3.1) + 26 * noise2(v / 90, 8.7) - 40 * smoothstep(-450, -900, v);

const feitas = new Map(); let atual = null;
/** Pista partilhada por todos os módulos. Com `id` constrói (uma vez) esse circuito e passa a ser o atual; sem `id` devolve o atual. */
export function getTrack(id) {
  if (!id) return atual || getTrack('cabo');
  const spec = circuito(id); let t = feitas.get(spec.id); if (!t) feitas.set(spec.id, (t = new Track(spec))); return (atual = t);
}
/** O mesmo que getTrack(id), feito aos poucos para o menu continuar a responder. */
export async function preparaPista(id) { const spec = circuito(id); if (!feitas.has(spec.id)) { const t = new Track(spec, false); await aosPoucos(t.obra()); if (!feitas.has(spec.id)) feitas.set(spec.id, t); } return getTrack(spec.id); }
