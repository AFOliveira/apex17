// Geometria do chão: fita de asfalto + corretores, faixas laterais (escapatórias, relva, boxes) e terreno adaptativo.
import * as THREE from 'three';
import { SURFACE, kerbHeight, smoothstep } from '../../core/track.js';
import { getZones } from '../../core/zones.js';
import { clamp } from './util.js';

export const TILE = 400; // as coordenadas de textura repetem-se a cada 400 m (todos os períodos usados dividem 400)
const KU = [0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.62, 0.85, 0.89, 0.93, 0.965, 1];
const AF = [-1, -0.8, -0.55, -0.28, 0, 0.28, 0.55, 0.8, 1];

/** Extensão das boxes (lado direito): metros a partir do centro até onde a faixa lateral vai, ou 0. */
export function pitInfo(track) {
  const z = getZones(track).find((q) => q.kind === 'pit'); if (!z) return null;
  const mid = track.wrap(z.s0 + z.len / 2), half = z.len / 2;
  return { d0: z.d0, d1: z.d1, mid, half, lim(s) { const a = Math.abs(track.deltaS(s, mid)); return (z.d1 + 5) * (1 - smoothstep(half + 6, half + 46, a)); }, active: (s) => Math.abs(track.deltaS(s, mid)) < half + 46 };
}
/** Distância assinada (m, ao longo de s) à fronteira da escapatória mais próxima (+ dentro) e o seu tipo (0 gravilha, 1 asfalto). */
export function runInfo(track) {
  const N = track.n, mk = (run) => {
    const dist = new Float32Array(N).fill(-40), kind = new Float32Array(N), b = [];
    for (let i = 0; i < N; i++) if (run[i] !== run[(i + N - 1) % N]) b.push(i);
    if (!b.length) { dist.fill(run[0] === SURFACE.GRASS ? -40 : 40); return { dist, kind }; }
    for (let i = 0; i < N; i++) { let best = 1e9; for (const q of b) { let e = i - q; e = ((e % N) + N) % N; if (e > N / 2) e -= N; if (Math.abs(e + 0.5) < Math.abs(best)) best = e + 0.5; }
      const inside = run[i] !== SURFACE.GRASS; dist[i] = clamp((inside ? 1 : -1) * Math.abs(best) * track.ds, -40, 40);
      if (inside) kind[i] = run[i] === SURFACE.RUNOFF ? 1 : 0; else { let k = 0; for (let q = 1; q < 60; q++) { const u = run[(i + q) % N], v = run[(i - q + N) % N]; if (u !== SURFACE.GRASS || v !== SURFACE.GRASS) { k = (u !== SURFACE.GRASS ? u : v) === SURFACE.RUNOFF ? 1 : 0; break; } } kind[i] = k; } }
    return { dist, kind };
  };
  return { L: mk(track.runL), R: mk(track.runR) };
}

class Builder {
  constructor(attrs) { this.a = attrs; this.d = {}; for (const k in attrs) this.d[k] = []; this.idx = []; this.n = 0; }
  push(v) { for (const k in this.a) for (const q of v[k]) this.d[k].push(q); return this.n++; }
  build(origin) {
    const g = new THREE.BufferGeometry(), P = this.d.position; for (let i = 0; i < P.length; i += 3) { P[i] -= origin.x; P[i + 1] -= origin.y; P[i + 2] -= origin.z; }
    for (const k in this.a) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(this.d[k]), this.a[k]));
    g.setIndex(this.n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
const origin = (track, i) => new THREE.Vector3(Math.round(track.px[i] / 50) * 50, Math.round(track.py[i]), Math.round(track.pz[i] / 50) * 50);

export function chunkRows(track, count = 32, leve = false) { // leve: menos linhas (flecha da corda abaixo de 3 cm)
  const N = track.n, out = [];
  for (let k = 0; k < count; k++) { const a = Math.round((k * N) / count), b = Math.round(((k + 1) * N) / count), rows = [a]; let i = a; while (i < b) { let c = 0; for (let q = 0; q <= 4; q++) c = Math.max(c, Math.abs(track.curvature[(i + q) % N])); const st = leve ? (c > 1 / 45 ? 2 : c > 1 / 300 ? 3 : 6) : c > 1 / 45 ? 1 : c > 1 / 300 ? 2 : 4; i = Math.min(b, i + st); rows.push(i); } out.push(rows); }
  return out;
}

/** Asfalto + corretores de um bloco. aSD = (s local, d, s absoluto, u do corretor + 2 | -1) ; aLn = (linha ideal, meia largura, travagem, tipo de corretor) */
export function roadGeometry(track, rows, prof, run, scaleS) {
  const b = new Builder({ position: 3, normal: 3, aTan: 3, aSD: 4, aLn: 4 }), N = track.n, o = origin(track, rows[rows.length >> 1] % N), base = Math.floor((rows[0] * track.ds * scaleS) / TILE) * TILE;
  const strip = (cols, f) => { let prev = null; for (const r of rows) { const cur = f(r); if (prev && cur) for (let c = 0; c < cols - 1; c++) { const p = prev[c], q = prev[c + 1], u = cur[c], v = cur[c + 1]; b.idx.push(p, u, q, q, u, v); } prev = cur; } };
  const nrm = (i, sl) => { const Tx = track.tx[i], Ty = track.ty[i], Tz = track.tz[i], lx = track.lx[i], lz = track.lz[i], x = Ty * lz - Tz * sl, y = Tz * lx - Tx * lz, z = Tx * sl - Ty * lx, l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
  const vert = (r, d, y, sl, w, kk) => { const i = r % N, s = r * track.ds; return b.push({ position: [track.px[i] + track.lx[i] * d, y, track.pz[i] + track.lz[i] * d], normal: nrm(i, sl), aTan: [track.tx[i], track.ty[i], track.tz[i]], aSD: [s * scaleS - base, d, s, w], aLn: [track.raceD[i], track.halfWidth[i], prof.brake[i], kk] }); };
  strip(AF.length, (r) => { const i = r % N, hw = track.halfWidth[i]; return AF.map((f) => vert(r, f * hw, track.py[i] + f * hw * track.bank[i], track.bank[i], -1, 0)); });
  for (const side of [1, -1]) {
    const K = side > 0 ? track.kerbL : track.kerbR, inf = side > 0 ? run.L : run.R;
    strip(KU.length, (r) => {
      const i = r % N, kw = K[i]; if (kw < 0.05 && K[(i + 1) % N] < 0.05 && K[(i + N - 1) % N] < 0.05) return null;
      const hw = track.halfWidth[i], us = side > 0 ? KU : [...KU].reverse(), kk = inf.kind[i] > 0.5 && inf.dist[i] > -25 ? 1 : 0;
      return us.map((u) => { const d = side * (hw + u * kw), e = 0.02, dh = (kerbHeight(Math.min(1, u + e)) - kerbHeight(Math.max(0, u - e))) / ((Math.min(1, u + e) - Math.max(0, u - e)) * Math.max(0.3, kw)); return vert(r, d, track.py[i] + d * track.bank[i] + (kw > 0.05 ? kerbHeight(u) : 0), track.bank[i] + side * dh, 2 + u, kk); });
    });
  }
  return { geometry: b.build(o), origin: o };
}

/** Faixas laterais dos dois lados: do limite do corretor até outerL/outerR (ou até ao fim do paddock).
 *  aSD = (s local, d, s, distância à borda interior) ; aM = (distância à fronteira da escapatória, tipo, distância ao muro, distância ao limite) */
export function vergeGeometry(track, rows, run, pit, scaleS, leve = false) {
  const b = new Builder({ position: 3, normal: 3, aSD: 4, aM: 4, aLat: 2 }), N = track.n, o = origin(track, rows[rows.length >> 1] % N), base = Math.floor((rows[0] * track.ds * scaleS) / TILE) * TILE, S0 = rows[0] * track.ds, S1 = rows.at(-1) * track.ds, tmp = {};
  for (const side of [1, -1]) {
    const K = side > 0 ? track.kerbL : track.kerbR, W = side > 0 ? track.wallL : track.wallR, O = side > 0 ? track.outerL : track.outerR, inf = side > 0 ? run.L : run.R;
    const inPit = side < 0 && pit && (pit.active(S0) || pit.active(S1) || pit.active((S0 + S1) / 2)), nOut = inPit ? 22 : leve ? 5 : 7, nIn = leve ? 3 : 4; let prev = null;
    for (const r of rows) {
      const i = r % N, s = r * track.ds, inn = track.halfWidth[i] + K[i], w = W[i], lim = Math.max(O[i], inPit ? pit.lim(s) : 0), q = w - inn, a = Math.min(0.35, q * 0.15), c1 = Math.min(0.8, q * 0.35), c = Math.min(1.35, q * 0.6), ds = [inn, inn + a, inn + c1, inn + c]; for (let t = 1; t <= nIn; t++) ds.push(inn + c + ((q - c) * t) / nIn);
      for (let t = 1; t <= nOut; t++) { const f = t / nOut; ds.push(w + (lim - w) * (inPit ? f : f * (0.75 + 0.25 * f))); } ds.push(lim + 3.2);
      const cur = ds.map((d, k) => {
        const D = d * side, x = track.px[i] + track.lx[i] * D, z = track.pz[i] + track.lz[i] * D, y = d <= w + 1e-4 ? track.corridorY(s, D) : track.groundHeight(x, z, s) - (k === ds.length - 1 ? 0.9 : 0);
        let n; if (d <= w) { const sl = track.bank[i], Tx = track.tx[i], Ty = track.ty[i], Tz = track.tz[i], lx = track.lx[i], lz = track.lz[i]; n = [Ty * lz - Tz * sl, Tz * lx - Tx * lz, Tx * sl - Ty * lx]; const l = Math.hypot(...n); n = n.map((v) => v / l); } else n = track.groundNormal(x, z, d > lim - 3 ? 6 : 2.5);
        return b.push({ position: [x, y, z], normal: n, aSD: [s * scaleS - base, D, s, d - inn], aM: [inf.dist[i], inf.kind[i], w - d, lim - d], aLat: [track.lx[i], track.lz[i]] });
      });
      if (prev) for (let k = 0; k < cur.length - 1; k++) { const p = prev[k], q2 = prev[k + 1], u = cur[k], v = cur[k + 1]; if (side > 0) b.idx.push(p, u, q2, q2, u, v); else b.idx.push(p, q2, u, q2, v, u); }
      prev = cur;
    }
  }
  return { geometry: b.build(o), origin: o };
}

/** Terreno: quadtree restrita (células de 80 a 10 m) dividida em mosaicos; sem fendas (leque nos bordos com vizinho mais fino). */
export function* terrainGeometries(track, pit, detail = 1) {
  const T = track.terrain, x0 = T.x0, z0 = T.z0, root = 80, nx = 55, nz = 49, L = 3, fine = root >> L, W = nx << L, H = nz << L, lev = new Uint8Array(W * H); // nível por célula fina
  const P = {}, lim = (s, side) => Math.max(track.at(side > 0 ? track.outerL : track.outerR, s), side < 0 && pit ? pit.lim(s) : 0);
  const depth = (x, z) => { if (track.roughDistance(x, z) > 125) return -99; track.project(x, z, -1, P); return lim(P.s, Math.sign(P.d) || 1) - Math.abs(P.d); }; // > 0 = coberto pelas faixas laterais
  const want = (d) => (d < 95 * detail ? 3 : d < 260 * detail ? 2 : d < 900 * detail ? 1 : 0);
  const fill = (lv, a, b) => { const n = 1 << (L - lv); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) lev[(b * n + j) * W + a * n + i] = lv; };
  // erro de interpolação da célula contra o campo de alturas (nós de 10 m): refina só onde o relevo pede
  const hN = (i, j) => T.H[Math.min(j, T.h - 1) * T.w + Math.min(i, T.w - 1)], err = (lv, a, b) => { const n = 1 << (L - lv), i0 = a * n, j0 = b * n, h00 = hN(i0, j0), h10 = hN(i0 + n, j0), h01 = hN(i0, j0 + n), h11 = hN(i0 + n, j0 + n); let m = 0; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const u = i / n, v = j / n; m = Math.max(m, Math.abs(hN(i0 + i, j0 + j) - ((h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v))); } return m; };
  const visit = (lv, a, b) => { const c = root >> lv, x = x0 + (a + 0.5) * c, z = z0 + (b + 0.5) * c; let d = 1e9; for (const [u, v] of [[0, 0], [-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) d = Math.min(d, track.roughDistance(x + u * c, z + v * c)); if (lv < L && (want(d) > lv || err(lv, a, b) > (0.3 + d * 0.0016) / detail)) { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) visit(lv + 1, a * 2 + i, b * 2 + j); } else fill(lv, a, b); };
  for (let b = 0; b < nz; b++) { yield; for (let a = 0; a < nx; a++) visit(0, a, b); }
  const lvAt = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? -1 : lev[j * W + i]);
  for (let pass = 0; pass < 6; yield, pass++) for (let lv = 0; lv < L - 1; lv++) { const n = 1 << (L - lv); for (let b = 0; b < H / n; b++) for (let a = 0; a < W / n; a++) { const i0 = a * n, j0 = b * n; if (lev[j0 * W + i0] !== lv) continue; let m = 0; for (let q = 0; q < n; q++) m = Math.max(m, lvAt(i0 + q, j0 - 1), lvAt(i0 + q, j0 + n), lvAt(i0 - 1, j0 + q), lvAt(i0 + n, j0 + q)); if (m > lv + 1) for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) lev[(j0 + q) * W + i0 + p] = lv + 1; } }
  const cx = 5, cz = 5, tiles = [], hc = new Map(), node = (i, j) => { const k = j * (W + 1) + i; let v = hc.get(k); if (!v) { const x = x0 + i * fine, z = z0 + j * fine, dp = depth(x, z), y = track.groundHeight(x, z) - (dp > 0 ? Math.min(1.4, dp * 0.12) : 0); hc.set(k, (v = { x, y, z, dp, n: track.groundNormal(x, z, dp > -30 ? 6 : 12) })); } return v; };
  for (let tz = 0; tz < cz; tz++) for (let tx = 0; tx < cx; tx++) {
    const b = new Builder({ position: 3, normal: 3 }), ids = new Map(), I0 = Math.round((tx * nx) / cx) << L, I1 = Math.round(((tx + 1) * nx) / cx) << L, J0 = Math.round((tz * nz) / cz) << L, J1 = Math.round(((tz + 1) * nz) / cz) << L;
    const id = (i, j) => { const k = j * (W + 1) + i; let v = ids.get(k); if (v === undefined) { const q = node(i, j); v = b.push({ position: [q.x, q.y, q.z], normal: q.n }); ids.set(k, v); } return v; };
    for (let j = J0; j < J1; j++) { if (j % 8 === 0) yield; for (let i = I0; i < I1; i++) {
      const lv = lev[j * W + i], n = 1 << (L - lv); if (i % n || j % n) continue;
      if (node(i, j).dp > 2.5 && node(i + n, j).dp > 2.5 && node(i, j + n).dp > 2.5 && node(i + n, j + n).dp > 2.5) continue;
      const a = id(i, j), q = id(i + n, j), c = id(i + n, j + n), d = id(i, j + n), h = n >> 1; const ring = [a];
      if (h && lvAt(i, j - 1) > lv) ring.push(id(i + h, j)); ring.push(q); if (h && lvAt(i + n, j) > lv) ring.push(id(i + n, j + h)); ring.push(c); if (h && lvAt(i, j + n) > lv) ring.push(id(i + h, j + n)); ring.push(d); if (h && lvAt(i - 1, j) > lv) ring.push(id(i, j + h));
      if (ring.length === 4) { if (Math.abs(node(i, j).y - node(i + n, j + n).y) < Math.abs(node(i + n, j).y - node(i, j + n).y)) b.idx.push(a, d, c, a, c, q); else b.idx.push(a, d, q, q, d, c); }
      else { const m = id(i + h, j + h); for (let k = 0; k < ring.length; k++) b.idx.push(m, ring[(k + 1) % ring.length], ring[k]); }
    } }
    if (!b.idx.length) continue; const o = new THREE.Vector3(Math.round((x0 + ((I0 + I1) / 2) * fine) / 100) * 100, 0, Math.round((z0 + ((J0 + J1) / 2) * fine) / 100) * 100); tiles.push({ geometry: b.build(o), origin: o });
  }
  return tiles;
}

/** Textura de dados da pista para o vertex shader da relva: 4 linhas RGBA32F, uma coluna por amostra. */
export function trackDataTexture(track, run, pit) {
  const N = track.n, W = 4096, rowsPer = Math.ceil(N / W), a = new Float32Array(W * rowsPer * 4 * 4);
  for (let i = 0; i < N; i++) { const x = i % W, b = Math.floor(i / W), put = (r, ...v) => a.set(v, ((b * 4 + r) * W + x) * 4);
    put(0, track.px[i], track.py[i], track.pz[i], track.bank[i]); put(1, track.lx[i], track.lz[i], track.halfWidth[i], pit && pit.active(i * track.ds) ? pit.d0 : 1e3);
    put(2, track.kerbL[i], track.wallL[i], run.L.dist[i], run.L.kind[i]); put(3, track.kerbR[i], track.wallR[i], run.R.dist[i], run.R.kind[i]); }
  const t = new THREE.DataTexture(a, W, rowsPer * 4, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t;
}
