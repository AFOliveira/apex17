// Barreiras contínuas exatamente em wallL/wallR (é aí que a física bate) e vedação alta por trás.
import { chunkKey, mulberry } from './lib.js';
import { cenario } from '../../core/cenario.js';
import { R } from './atlas.js';

const STEP = 2; // m entre nós ao longo do muro (postes de 4 em 4 m, painéis de 8 em 8 m)

/** Nós igualmente espaçados ao longo do muro, com a normal para fora da pista. */
export function wallNodes(track, side) {
  const n = track.n, arr = side > 0 ? track.wallL : track.wallR, X = new Float64Array(n + 1), Z = new Float64Array(n + 1), C = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) { const j = i % n; X[i] = track.px[j] + track.lx[j] * arr[j] * side; Z[i] = track.pz[j] + track.lz[j] * arr[j] * side; if (i) C[i] = C[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]); }
  const m = Math.round(C[n] / STEP / 4) * 4, out = [];
  for (let k = 0, i = 0; k < m; k++) { const t = (C[n] * k) / m; while (C[i + 1] < t) i++; const f = (t - C[i]) / (C[i + 1] - C[i] || 1), s = (i + f) * track.ds; out.push({ k, s, x: X[i] + (X[i + 1] - X[i]) * f, z: Z[i] + (Z[i + 1] - Z[i]) * f, y: 0, nx: 0, nz: 0 }); }
  for (let k = 0; k < m; k++) { const a = out[(k + m - 1) % m], b = out[(k + 1) % m], p = out[k], l = Math.hypot(b.x - a.x, b.z - a.z), tx = (b.x - a.x) / l, tz = (b.z - a.z) / l; p.nx = tz * side; p.nz = -tx * side; p.y = track.corridorY(p.s, track.at(arr, p.s) * side); }
  for (let k = 0; k < m; k++) { const a = out[(k + m - 2) % m], b = out[(k + 2) % m], p = out[k]; p.k2 = Math.abs(a.nx * b.nz - a.nz * b.nx); } // curvatura do muro (seno do ângulo em 8 m)
  return out;
}

const inS = (track, s, a, b) => track.wrap(s - a) <= track.wrap(b - a);
export function classify(track, nodes, side) {
  const L = track.length, cen = cenario(track);
  for (const p of nodes) {
    let t = 'rail'; if (inS(track, p.s, L - 420, cen.muroMeta)) t = 'muro'; if (side < 0 && inS(track, p.s, L - 235, 235)) t = 'boxes';
    for (const c of track.corners) {
      const outer = c.dir > 0 ? -1 : 1, len = c.lengthM;
      if (side === outer) { if (c.spec.run === 'asphalt' && inS(track, p.s, c.sStart - 26, c.sEnd + 34)) t = 'tecpro'; else if (c.spec.run === 'gravel' && inS(track, p.s, c.sApex - len * 0.32, c.sApex + len * 0.5 + 10)) t = 'pneus'; else if (inS(track, p.s, c.sStart - 60, c.sEnd + 70) && t === 'rail') t = 'railpub'; }
      else if (cen.murosDentro.includes(c.number) && inS(track, p.s, c.sStart - 40, c.sEnd + 50)) t = 'muro';
    }
    if (side > 0 && t === 'rail' && cen.muroLongo.some(([a, b]) => inS(track, p.s, a, b))) t = 'muro'; // diante da bancada do gancho
    if (side < 0 && (inS(track, p.s, L - 300, L - 235) || inS(track, p.s, 235, 300))) t = 'aberto'; // entrada e saída das boxes
    p.type = t;
  }
  for (let k = 0; k < nodes.length; k += 4) for (let j = 1; j < 4; j++) if (nodes[k + j]) nodes[k + j].type = nodes[k].type; // blocos inteiros de 8 m
  return nodes;
}

export function* buildBarriers(ctx, nodes, side, blocks, fences, posts, lows) {
  const { track } = ctx, m = nodes.length, rnd = mulberry(side > 0 ? 11 : 23), W = [];
  for (let k = 0; k < 40; k++) W.push(rnd());
  // perfil da viga em W (y, recuo) com normais suaves
  const beam = [[0, 0.075], [0.028, 0.052], [0.07, 0.004], [0.118, 0], [0.156, 0.062], [0.194, 0], [0.242, 0.004], [0.284, 0.052], [0.312, 0.075]], bn = beam.map((_, i) => { const a = beam[Math.max(0, i - 1)], b = beam[Math.min(8, i + 1)], dy = b[0] - a[0], dq = b[1] - a[1], l = Math.hypot(dy, dq); return [-dq / l, -dy / l]; }); // [ny, n para fora]
  const J = ctx.quality === 'alta' ? [0, 1, 2, 3, 4, 5, 6, 7, 8] : [0, 2, 4, 6, 8];
  let b, p, q; const V = (n, o, y, ny, no, u, v, ao) => b.w(n.x + n.nx * o, n.y + y, n.z + n.nz * o, n.nx * no, ny, n.nz * no, u, v, ao);
  // faixa entre dois nós; (o0,y0)->(o1,y1); a frente olha para a pista
  const strip = (o0, y0, o1, y1, u0, u1, v0, v1, a0 = 1, a1 = 1) => { const dy = y1 - y0, dq = o1 - o0, l = Math.hypot(dy, dq), ny = dq / l, no = -dy / l, i = [V(p, o0, y0, ny, no, u0, v0, a0), V(q, o0, y0, ny, no, u1, v0, a0), V(q, o1, y1, ny, no, u1, v1, a1), V(p, o1, y1, ny, no, u0, v1, a1)]; if (side > 0) b.I.push(i[0], i[1], i[2], i[0], i[2], i[3]); else b.I.push(i[0], i[2], i[1], i[0], i[3], i[2]); };
  // remate transversal (topo de um troço) no nó n; dir = +1 vira para a frente do percurso
  const cap = (n, o0, o1, y0, y1, dir) => { const tx = -n.nz * side * -1, tz = n.nx * side * -1, f = dir; const P = [[o0, y0], [o1, y0], [o1, y1], [o0, y1]].map(([o, y]) => b.w(n.x + n.nx * o, n.y + y, n.z + n.nz * o, tx * f, 0, tz * f, o, y)); b.I.push(P[0], P[1], P[2], P[0], P[2], P[3], P[0], P[2], P[1], P[0], P[3], P[2]); };
  const post = (n, o, w, d, y0, y1, o2, y2) => { // poste vertical com ponta inclinada opcional
    const tx = -n.nz, tz = n.nx, C = [[-w, -d], [w, -d], [w, d], [-w, d]], ring = (O, y) => C.map(([a, e]) => [n.x + n.nx * (O + e) + tx * a, n.y + y, n.z + n.nz * (O + e) + tz * a]); const R0 = [ring(o, y0), ring(o, y1)]; if (o2 !== undefined) R0.push(ring(o2, y2));
    for (let r = 0; r < R0.length - 1; r++) for (let j = 0; j < 4; j++) { const A = R0[r][j], B = R0[r][(j + 1) % 4], Cc = R0[r + 1][(j + 1) % 4], D = R0[r + 1][j]; const nl = j === 0 ? [-n.nx, -n.nz] : j === 2 ? [n.nx, n.nz] : j === 1 ? [tx, tz] : [-tx, -tz]; const i = [A, B, Cc, D].map((v, z) => b.w(...v, nl[0], 0, nl[1], j * 0.2, v[1], z < 2 && r === 0 ? 0.6 : 1)); b.I.push(i[0], i[2], i[1], i[0], i[3], i[2]); }
  };
  let run = 0;
  for (let k = 0; k < m; k++) {
    if (k % 32 === 0) yield; p = nodes[k]; q = nodes[(k + 1) % m]; b = blocks.get(chunkKey(track, p.s)); const t = p.type, curved = p.k2 > 0.02, prev = nodes[(k + m - 1) % m].type, next = q.type, panel = k >> 2; if (t === 'aberto') continue; const f0 = (k % 4) / 4, f1 = f0 + 0.25, fl = side > 0; // da pista, no lado esquerdo lê-se no sentido do percurso
    const u = (k * STEP), gate = posts && posts.some((g) => g.k === panel);
    const adU = (r, a, c) => fl ? [r[0] + (r[2] - r[0]) * a, r[0] + (r[2] - r[0]) * c] : [r[2] - (r[2] - r[0]) * a, r[2] - (r[2] - r[0]) * c];
    if (t === 'muro' || t === 'boxes') {
      const grp = Math.floor(panel / 7), hole = panel % 7 === 6, sp = Math.floor(W[(grp * 3 + 5) % 40] * 8), r = R.strip[sp], H = 1.06, th = t === 'boxes' ? 0.42 : 0.3;
      b.use('concrete', '#8f8d88'); strip(0, -0.3, 0, 0.13, u / 3, (u + 2) / 3, -0.1, 0.04, 0.45, 0.7);
      if (hole || gate) { b.use(gate ? 'paint' : 'concrete', gate ? '#ff6a10' : '#b9b7b1'); strip(0, 0.13, 0, H - 0.05, u / 3, (u + 2) / 3, 0.04, 0.35, 0.75, 1); }
      else { b.use('ad', '#f2f2f2', { rough: 0.95 }); const [a, c] = adU(r, f0, f1); strip(0, 0.13, 0, H - 0.05, a, c, r[1], r[3], 0.72, 1); }
      b.use('concrete', t === 'boxes' ? '#e9e8e4' : '#c4c2bc'); strip(0, H - 0.05, 0.045, H, u / 3, (u + 2) / 3, 0.35, 0.37); strip(0.045, H, th - 0.045, H, u / 3, (u + 2) / 3, 0.37, 0.46); strip(th - 0.045, H, th, H - 0.05, u / 3, (u + 2) / 3, 0.46, 0.48); strip(th, H - 0.05, th, -0.4, u / 3, (u + 2) / 3, 0.48, 0.96, 1, 0.5);
      if (k % 2 === 0) { b.level(1).use('paint', '#2a2a2a', { rough: 2 }); const o = -0.003, w = 0.012, tx = -p.nz, tz = p.nx; const i = [[-w, 0.02], [w, 0.02], [w, H - 0.03], [-w, H - 0.03]].map(([a, y]) => b.w(p.x + p.nx * o + tx * a, p.y + y, p.z + p.nz * o + tz * a, -p.nx, 0, -p.nz, 0, 0, 0.6)); b.I.push(i[0], i[2], i[1], i[0], i[3], i[2]); b.level(0); } // junta entre blocos
      if (prev !== t && !(prev === 'boxes' || prev === 'muro')) { b.use('concrete', '#b9b7b1'); cap(p, 0, th, -0.3, H, -1); } if (next !== t && !(next === 'boxes' || next === 'muro')) { b.use('concrete', '#b9b7b1'); cap(q, 0, th, -0.3, H, 1); }
    } else if (t === 'rail' || t === 'railpub') {
      const big = !curved && k % 2 === 0 && nodes[(k + 2) % m].type === t; if (!curved && k % 2 === 1 && nodes[k - 1].k2 <= 0.02 && nodes[(k + 1) % m].type === t) { /* coberto pelo troço anterior de 4 m */ } else {
        if (big) q = nodes[(k + 2) % m]; const len = big ? 4 : 2, ug = u / 1.6, uh = (u + len) / 1.6; const pub = t === 'railpub' && panel % 3 !== 2 && !gate;
        for (let r = 0; r < 3; r++) { const y0 = 0.12 + r * 0.325; b.use('galv', gate ? '#ff7a1c' : ['#a9adae', '#b2b6b7', '#b9bdbd'][r], { metal: gate ? 0 : 0.75 });
          b.level(2); strip(0.06, y0, 0.06, y0 + 0.312, ug, uh, y0 / 1.6, (y0 + 0.312) / 1.6, 0.62, 0.8); b.level(1);
          const A = [], B = []; for (const j of J) { const ao = (0.5 + 0.5 * Math.min(1, (y0 + beam[j][0]) / 0.7)) * (j === 4 ? 0.7 : j === 0 || j === 8 ? 0.6 : 1); A.push(V(p, beam[j][1], y0 + beam[j][0], bn[j][0], bn[j][1], ug, (y0 + beam[j][0]) / 1.6, ao)); B.push(V(q, beam[j][1], y0 + beam[j][0], bn[j][0], bn[j][1], uh, (y0 + beam[j][0]) / 1.6, ao)); }
          for (let j = 0; j < J.length - 1; j++) side > 0 ? b.I.push(A[j], B[j], B[j + 1], A[j], B[j + 1], A[j + 1]) : b.I.push(A[j], B[j + 1], B[j], A[j], A[j + 1], B[j + 1]); b.level(0).use('galv', '#8b8f90'); strip(0.085, y0 + 0.31, 0.085, y0, ug, uh, 0, 0.2, 0.8, 0.8); }
        if (pub) { const r = R.strip[Math.floor(W[(panel / 9 | 0) % 40] * 8)]; b.use('ad', '#ececec'); const g1 = big ? f0 + 0.5 : f1, [a, c] = adU(r, f0, g1); strip(-0.0, 0.2, -0.0, 1.03, a, c, r[1], r[3], 0.7, 1); b.use('paint', '#d8d8d8'); b.level(1); strip(0, 1.03, 0.09, 1.035, 0, 1, 0, 0.1); b.level(0); }
        q = nodes[(k + 1) % m];
      }
      if (k % 2 === 0) { b.level(1).use('galv', '#8e9394'); post(p, 0.2, 0.06, 0.09, -0.4, 1.13); b.level(0); }
    } else if (t === 'tecpro') {
      const r = R.strip[(panel >> 2) % 8], H = 1.2, th = 0.62, pub = (panel >> 1) % 4 !== 3; const P0 = p, Q0 = q;
      const mid = (f) => ({ x: P0.x + (Q0.x - P0.x) * f, z: P0.z + (Q0.z - P0.z) * f, y: P0.y + (Q0.y - P0.y) * f, nx: P0.nx + (Q0.nx - P0.nx) * f, nz: P0.nz + (Q0.nz - P0.nz) * f });
      const colr = ['#1c57b8', '#dfe3e6', '#c81d25', '#dfe3e6'][panel % 4]; const A = mid(0), B = mid(1), a1 = mid(0.03), b1 = mid(0.97);
      const uu = pub ? adU(r, f0, f1) : [0, 1]; p = a1; q = b1; if (pub) { b.use('ad', '#f4f4f4', { rough: 0.8 }); strip(0, 0.1, 0, H - 0.06, uu[0], uu[1], r[1], r[3], 0.65, 1); } else { b.use('paint', colr, { rough: 1.1 }); strip(0, 0.1, 0, H - 0.06, u / 3, (u + 2) / 3, 0, 0.4, 0.65, 1); }
      b.use('paint', '#26282b'); strip(0.015, -0.3, 0.015, 0.1, 0, 1, 0, 0.1, 0.4, 0.6); b.use('paint', pub ? '#e7e9ea' : colr); strip(0, H - 0.06, 0.06, H, 0, 0.8, 0, 0.03); strip(0.06, H, th, H, u / 3, (u + 2) / 3, 0, 0.2); strip(th, H, th, -0.3, 0, 1, 0, 0.5, 1, 0.5);
      b.level(1).use('paint', '#1b1c1e', { rough: 2 }); p = A; q = a1; strip(0.07, -0.2, 0.07, H - 0.03, 0, 0.05, 0, 0.4, 0.3, 0.5); strip(0.07, H - 0.03, th, H - 0.03, 0, 0.05, 0, 0.2, 0.5, 0.5); p = b1; q = B; strip(0.07, -0.2, 0.07, H - 0.03, 0, 0.05, 0, 0.4, 0.3, 0.5); strip(0.07, H - 0.03, th, H - 0.03, 0, 0.05, 0, 0.2, 0.5, 0.5); p = P0; q = Q0; b.level(0);
      if (prev !== t) { b.use('paint', '#c9ccce'); cap(p, 0, th, -0.3, H, -1); } if (next !== t) { b.use('paint', '#c9ccce'); cap(q, 0, th, -0.3, H, 1); }
    } else if (t === 'pneus') {
      const P0 = p, Q0 = q, pub = (panel >> 1) % 3 !== 0, r = R.strip[(panel >> 1) % 8], n = 3, yB = 0.98, yT = 1.24; // 3 pneus por 2 m
      { const w = panel % 2 ? R.sign.belt : R.sign.beltBlue, h = (k % 2) * 0.5, z = pub ? adU(r, f0, f1) : [w[0] + (w[2] - w[0]) * h, w[0] + (w[2] - w[0]) * (h + 0.5)], t = pub ? r : w; b.level(2).use('ad', '#e4e4e4'); strip(0.03, -0.1, 0.03, yB, z[0], z[1], t[1], t[3], 0.5, 1); b.use('paint', '#1d1e20', { rough: 2 }); strip(0.03, yB, 0.03, yT, 0, 1, 0, 0.1, 0.8, 0.9); strip(0.03, yT, 1.25, yT, 0, 1, 0, 0.5, 0.7, 0.7); b.level(1); }
      for (let j = 0; j < n; j++) {
        const M = (f) => ({ x: P0.x + (Q0.x - P0.x) * f, z: P0.z + (Q0.z - P0.z) * f, y: P0.y + (Q0.y - P0.y) * f, nx: P0.nx + (Q0.nx - P0.nx) * f, nz: P0.nz + (Q0.nz - P0.nz) * f });
        const fa = [0, 0.28, 0.72, 1].map((g) => (j + g) / n), oo = [0.075, 0.01, 0.01, 0.075]; const Ns = fa.map(M), c = M((j + 0.5) / n);
        for (let g = 0; g < 3; g++) { const A = Ns[g], B = Ns[g + 1], a0 = f0 + fa[g] * 0.25, a1 = f0 + fa[g + 1] * 0.25; let uu, v0, v1; if (pub) { b.use('ad', '#f0f0f0', { rough: 1.1 }); uu = adU(r, a0, a1); v0 = r[1]; v1 = r[3]; } else { const w = panel % 2 ? R.sign.belt : R.sign.beltBlue; b.use('ad', '#f0f0f0'); const h = (k % 2) * 0.5; uu = [w[0] + (w[2] - w[0]) * (h + fa[g] * 0.5), w[0] + (w[2] - w[0]) * (h + fa[g + 1] * 0.5)]; v0 = w[1]; v1 = w[3]; }
          const no = -1, tl = (oo[g + 1] - oo[g]) * 3.2, ax = -A.nz * side, az = A.nx * side, vv = (n1, o, y, U, v, ao, e) => b.w(n1.x + n1.nx * o, n1.y + y, n1.z + n1.nz * o, n1.nx * no + ax * e, 0, n1.nz * no + az * e, U, v, ao); const e0 = g === 0 ? 0.5 : g === 1 ? 0.12 : -0.12, e1 = g === 0 ? 0.12 : g === 1 ? -0.12 : -0.5;
          const i = [vv(A, oo[g], -0.1, uu[0], v0, 0.5, e0), vv(B, oo[g + 1], -0.1, uu[1], v0, 0.5, e1), vv(B, oo[g + 1], yB, uu[1], v1, g === 2 ? 0.75 : 1, e1), vv(A, oo[g], yB, uu[0], v1, g === 0 ? 0.75 : 1, e0)]; side > 0 ? b.I.push(i[0], i[1], i[2], i[0], i[2], i[3]) : b.I.push(i[0], i[2], i[1], i[0], i[3], i[2]); }
        b.use('paint', '#1d1e20', { rough: 2 }); const S8 = ctx.quality === 'alta' ? 8 : 6, rr = 0.325;
        for (let row = 0; row < 2; row++) { const cx = c.x + c.nx * (0.35 + row * 0.63), cz = c.z + c.nz * (0.35 + row * 0.63), y = c.y + yT + W[(k * 3 + j + row * 7) % 40] * 0.05, ids = []; for (let g = 0; g <= S8; g++) { const an = (g / S8) * 6.2832, cs = Math.cos(an), sn = Math.sin(an); ids.push([b.w(cx + cs * rr, c.y + yB - 0.1, cz + sn * rr, cs, 0, sn, g / 4, 0, 0.45), b.w(cx + cs * rr, y - 0.05, cz + sn * rr, cs, 0.2, sn, g / 4, 0.1, 0.9), b.w(cx + cs * 0.27, y, cz + sn * 0.27, cs * 0.2, 1, sn * 0.2, g / 4, 0.15, 1), b.w(cx + cs * 0.16, y - 0.05, cz + sn * 0.16, -cs * 0.5, 0.8, -sn * 0.5, g / 4, 0.2, 0.25)]); }
          for (let g = 0; g < S8; g++) for (let h = row ? 1 : 0; h < 3; h++) b.I.push(ids[g][h], ids[g][h + 1], ids[g + 1][h + 1], ids[g][h], ids[g + 1][h + 1], ids[g + 1][h]); }
      }
      b.level(0); if (prev !== t) { b.use('paint', '#1d1e20'); cap(p, 0.05, 1.2, -0.2, 1.1, -1); } if (next !== t) { b.use('paint', '#1d1e20'); cap(q, 0.05, 1.2, -0.2, 1.1, 1); }
      b.use('paint', '#17181a', { rough: 2 }); p = P0; q = Q0; strip(1.25, 1.1, 1.25, -0.3, 0, 1, 0, 0.5, 0.8, 0.5);
    }
    // vedação: postes de 4 em 4 m com a ponta inclinada para a pista
    if (t === 'boxes') continue;
    const fo = Math.max(p.back || 0, t === 'tecpro' ? 1.0 : t === 'pneus' ? 1.6 : 0.52); p.fo = fo;
    if (k % 2 === 0) { b.use('galv', '#9aa1a4', { metal: 0.6 }); post(p, fo + 0.07, 0.05, 0.07, -0.5, 3.05, fo - 0.62, 3.9); }
  }
  // versão de longe: uma chapa por cada 8 m
  for (let k = 0; k < m; k += 4) {
    p = nodes[k]; q = nodes[(k + 4) % m]; if (p.type === 'aberto') continue; b = lows.get(chunkKey(track, p.s)); const t = p.type, panel = k >> 2, r = R.strip[t === 'muro' || t === 'boxes' ? Math.floor(W[(Math.floor(panel / 7) * 3 + 5) % 40] * 8) : t === 'tecpro' ? (panel >> 2) % 8 : t === 'pneus' ? (panel >> 1) % 8 : Math.floor(W[(panel / 9 | 0) % 40] * 8)], ad = t !== 'rail';
    if (ad) b.use('ad', '#e2e2e2'); else b.use('galv', '#8f9495', { metal: 0.6 }); strip(0, -0.3, 0, 1.08, ad ? (side > 0 ? r[0] : r[2]) : k, ad ? (side > 0 ? r[2] : r[0]) : k + 5, ad ? r[1] : 0, ad ? r[3] : 0.6, 0.8, 1); b.use('concrete', t === 'pneus' ? '#2a2b2d' : '#b5b3ad'); strip(0, 1.08, 0.3, 1.08, 0, 2, 0, 0.1); strip(0.3, 1.08, 0.3, -0.4, 0, 2, 0, 0.4, 0.9, 0.6);
  }
  // rede (material próprio) e cabo do topo
  for (let k = 0; k < m; k += 2) {
    const A = nodes[k], B = nodes[(k + 2) % m]; if (A.fo === undefined || B.fo === undefined) continue; const f = fences.get(chunkKey(track, A.s)); const u0 = k * STEP / 2, u1 = (k * STEP + 4) / 2;
    const row = (oa, ya, ob, yb, v0, v1, ny, no) => { const i = [[A, oa, ya, u0, v0], [B, oa + (B.fo - A.fo), ya, u1, v0], [B, ob + (B.fo - A.fo), yb, u1, v1], [A, ob, yb, u0, v1]].map(([n, o, y, u, v]) => f.w(n.x + n.nx * o, n.y + y, n.z + n.nz * o, n.nx * no, ny, n.nz * no, u, v)); f.I.push(i[0], i[1], i[2], i[0], i[2], i[3]); };
    const e = A.fo; row(e, 0.9, e, 3.05, 0.45, 1.525, 0, -1); row(e, 3.05, e - 0.69, 3.9, 1.525, 2.07, -0.6, -0.8);
    b = blocks.get(chunkKey(track, A.s)); b.level(1).use('galv', '#9aa1a4', { metal: 0.6 }); for (const [o, y] of [[-0.69, 3.9], [0, 3.05]]) { const c = []; for (const n of [A, B]) { const oo = n.fo + o; for (const [dy, dq] of [[0.022, 0], [-0.013, 0.02], [-0.013, -0.02]]) c.push(b.w(n.x + n.nx * (oo + dq), n.y + y + dy, n.z + n.nz * (oo + dq), n.nx * dq * 40, dy * 40, n.nz * dq * 40, 0, 0)); } for (let g = 0; g < 3; g++) { const h = (g + 1) % 3; b.I.push(c[g], c[g + 3], c[h + 3], c[g], c[h + 3], c[h], c[g], c[h + 3], c[g + 3], c[g], c[h], c[h + 3]); } } b.level(0);
  }
}
