// Construtor de malhas do pódio: superfícies paramétricas e caixas juntas numa só geometria, com osso, material e cor por vértice.
import * as THREE from 'three';

const E = 1e-3, _a = [0, 0, 0], _b = [0, 0, 0], _c = [0, 0, 0];
/** Cede o processador se já passou `ms` desde a última vez: a construção nunca prende a página muito tempo. */
export function criaCede(ms = 12) { let t = performance.now(); return async () => { if (performance.now() - t < ms) return; await new Promise((r) => setTimeout(r)); t = performance.now(); }; }

export class Malha {
  constructor() { this.p = []; this.n = []; this.uv = []; this.m = []; this.si = []; this.sw = []; this.c = []; this.i = []; this.nv = 0; this.mat = [0.8, 0, 0, 0]; this.osso = 0; this.pesos = null; this.cor = [1, 1, 1]; this.tr = null; }
  /** Material corrente: rugosidade, metal, grupo (0..2 piloto, 3 pódio), emissão. */
  material(r, m = 0, e = 0) { this.mat[0] = r; this.mat[1] = m; this.mat[3] = e; return this; }
  grupo(g) { this.mat[2] = g; return this; }
  em(osso) { this.osso = osso; return this; }
  v(x, y, z, nx, ny, nz, u, v) {
    if (this.tr) { const e = this.tr.elements, a = x, b = y, c = z, p = nx, q = ny, r = nz; x = e[0] * a + e[4] * b + e[8] * c + e[12]; y = e[1] * a + e[5] * b + e[9] * c + e[13]; z = e[2] * a + e[6] * b + e[10] * c + e[14]; nx = e[0] * p + e[4] * q + e[8] * r; ny = e[1] * p + e[5] * q + e[9] * r; nz = e[2] * p + e[6] * q + e[10] * r; } // só rotações e translações
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); this.m.push(this.mat[0], this.mat[1], this.mat[2], this.mat[3]); this.c.push(this.cor[0], this.cor[1], this.cor[2]);
    if (this.pesos) this.pesos(x, y, z, this.si, this.sw); else { this.si.push(this.osso, 0, 0, 0); this.sw.push(1, 0, 0, 0); } return this.nv++;
  }
  /** Superfície f(u, v, saída) com u, v em 0..1; uv = função (u, v) => [s, t] ou ponto fixo [s, t]. A normal sai das derivadas. */
  sup(nu, nv, f, uv, vira = false) {
    const b0 = this.nv, fixo = Array.isArray(uv), s = vira ? -1 : 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, vv = Math.min(1 - E * 2, Math.max(E * 2, v)); f(u + E, vv, _a); f(u - E, vv, _b); const ux = _a[0] - _b[0], uy = _a[1] - _b[1], uz = _a[2] - _b[2]; f(u, vv + E, _a); f(u, vv - E, _b);
      const wx = _a[0] - _b[0], wy = _a[1] - _b[1], wz = _a[2] - _b[2]; let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = s / (Math.hypot(nx, ny, nz) || 1); nx *= l; ny *= l; nz *= l;
      f(u, v, _c); const t = fixo ? uv : uv(u, v); this.v(_c[0], _c[1], _c[2], nx, ny, nz, t[0], t[1]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b0 + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; if (vira) this.i.push(a, c, b, b, c, d); else this.i.push(a, b, c, b, d, c); }
    return this;
  }
  /**
   * Tubo por secções [y, raioX, raioZ, desvioX, desvioZ] (interpolação suave). u = 0,5 é a frente (+Z). `q` > 2 torna a secção mais quadrada.
   */
  tubo(sec, seg, uv, { q = 2, nv = sec.length * 2 - 2, suave = true } = {}) {
    const N = sec.length - 1, cr = (k, i, t) => { const g = (j) => sec[Math.min(N, Math.max(0, j))][k] || 0, a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2); if (!suave) return b + (c - b) * t; return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); };
    const cima = sec[N][0] > sec[0][0]; if (typeof uv === 'function') { const f = uv, y0 = sec[0][0], y1 = sec[N][0]; uv = (u, v) => { const x = Math.min(N - 1e-6, v * N), i = x | 0; return f(u, (sec[i][0] + (sec[i + 1][0] - sec[i][0]) * (x - i) - y0) / (y1 - y0)); }; }
    return this.sup(seg, nv, (u, v, o) => { const x = Math.min(N - 1e-6, Math.max(0, v * N)), i = x | 0, t = x - i, an = (u - 0.5) * Math.PI * 2, s = Math.sin(an), c = Math.cos(an), e = 2 / q; const sx = Math.sign(s) * Math.abs(s) ** e, sz = Math.sign(c) * Math.abs(c) ** e; o[0] = Math.max(0, cr(1, i, t)) * sx + cr(3, i, t); o[1] = sec[i][0] + (sec[i + 1][0] - sec[i][0]) * t; o[2] = Math.max(0, cr(2, i, t)) * sz + cr(4, i, t); }, uv, !cima);
  }
  esfera(x, y, z, rx, ry, rz, nu, nv, uv) { return this.sup(nu, nv, (u, v, o) => { const a = (u - 0.5) * Math.PI * 2, f = v * Math.PI, s = Math.sin(f); o[0] = x + Math.sin(a) * s * rx; o[1] = y - Math.cos(f) * ry; o[2] = z + Math.cos(a) * s * rz; }, uv); }
  /** Caixa centrada em (x, y, z). faces: 'xXyYzZ' a desenhar; uvZ = [s0, t0, s1, t1] para a face da frente. */
  caixa(x, y, z, w, h, d, uv = [0, 0], { faces = 'xXyYzZ', uvZ = null, rot = 0 } = {}) {
    const a = w / 2, b = h / 2, c = d / 2, cs = Math.cos(rot), sn = Math.sin(rot);
    const F = { X: [[1, 0, 0], [a, -b, c], [a, -b, -c], [a, b, -c], [a, b, c]], x: [[-1, 0, 0], [-a, -b, -c], [-a, -b, c], [-a, b, c], [-a, b, -c]], Y: [[0, 1, 0], [-a, b, c], [a, b, c], [a, b, -c], [-a, b, -c]], y: [[0, -1, 0], [-a, -b, -c], [a, -b, -c], [a, -b, c], [-a, -b, c]], Z: [[0, 0, 1], [-a, -b, c], [a, -b, c], [a, b, c], [-a, b, c]], z: [[0, 0, -1], [a, -b, -c], [-a, -b, -c], [-a, b, -c], [a, b, -c]] };
    for (const k of faces) { const [n, ...q] = F[k], b0 = this.nv; q.forEach((p, i) => { const t = k === 'Z' && uvZ ? [i === 0 || i === 3 ? uvZ[0] : uvZ[2], i < 2 ? uvZ[1] : uvZ[3]] : uv; this.v(x + p[0] * cs + p[2] * sn, y + p[1], z - p[0] * sn + p[2] * cs, n[0] * cs + n[2] * sn, n[1], -n[0] * sn + n[2] * cs, t[0], t[1]); }); this.i.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3); }
    return this;
  }
  /** Barra fina entre dois pontos (treliças, mastros). */
  barra(x0, y0, z0, x1, y1, z1, r, uv = [0, 0]) {
    const d = [x1 - x0, y1 - y0, z1 - z0], l = Math.hypot(...d) || 1, t = d.map((q) => q / l), h = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], a = [h[1] * t[2] - h[2] * t[1], h[2] * t[0] - h[0] * t[2], h[0] * t[1] - h[1] * t[0]], la = Math.hypot(...a), A = a.map((q) => q / la), B = [t[1] * A[2] - t[2] * A[1], t[2] * A[0] - t[0] * A[2], t[0] * A[1] - t[1] * A[0]], b0 = this.nv, S = 4;
    for (let k = 0; k <= S; k++) { const an = k / S * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), n = [0, 1, 2].map((q) => A[q] * c + B[q] * s); this.v(x0 + n[0] * r, y0 + n[1] * r, z0 + n[2] * r, ...n, uv[0], uv[1]); this.v(x1 + n[0] * r, y1 + n[1] * r, z1 + n[2] * r, ...n, uv[0], uv[1]); }
    for (let k = 0; k < S; k++) { const q = b0 + k * 2; this.i.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } return this;
  }
  geometria({ pele = false, cor = false, mat = true, uv = true } = {}) {
    const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n); g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', F(this.n, 3)); if (uv) g.setAttribute('uv', F(this.uv, 2)); if (mat) g.setAttribute('aMat', F(this.m, 4)); if (cor) g.setAttribute('color', F(this.c, 3));
    if (pele) { g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(this.si), 4)); g.setAttribute('skinWeight', F(this.sw, 4)); }
    g.setIndex(this.nv > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1)); return g;
  }
}
