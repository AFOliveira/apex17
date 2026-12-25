#!/usr/bin/env node
// Otimiza as três linhas de corrida (ideal, faixa da esquerda, faixa da direita) pelo tempo de volta e grava src/sim/lines.data.js.
//   node tools/otimiza_linhas.mjs [segundos por linha = 45]      (repetir se o traçado ou a física mudarem muito)
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { setPriority } from 'node:os';
import { fileURLToPath } from 'node:url';
import { getTrack } from '../src/core/track.js';
import { cornerSpeed, brakeDecel, accel } from '../src/sim/vehicle.js';

setPriority(0, 19); // três processos, prioridade mínima
const secs = +(process.argv[2] || 45), which = process.env.LINHA, G = 9.81, LANE = 1.55, EDGE = 1.15;
const t = getTrack(), M = Math.round(t.length / 3), ds = t.length / M, S = { power: 1, downforce: 1, drag: 1, grip: 1 };
if (which === undefined) {
  const run = (q) => new Promise((ok) => { const c = fork(fileURLToPath(import.meta.url), [String(secs)], { env: { ...process.env, LINHA: String(q) } }); c.on('message', ok); });
  const out = await Promise.all([0, 1, 2].map(run)); for (const o of out) console.log(o.q, 'tempo limite', o.t0.toFixed(2), '->', o.t1.toFixed(2));
  writeFileSync(new URL('../src/sim/lines.data.js', import.meta.url), `// Gerado por tools/otimiza_linhas.mjs: desvio lateral (cm) das linhas ideal, esquerda e direita, em ${M} pontos ao longo da volta.\nexport const LINES = { length: ${t.length.toFixed(3)}, count: ${M}, d: [\n${out.map((o) => `  [${o.D.join(',')}]`).join(',\n')}\n] };\n`);
  process.exit(0);
}
const q = +which, at = (a) => Float64Array.from({ length: M }, (_, i) => t.at(a, i * ds));
const px = at(t.px), pz = at(t.pz), lx = at(t.lx), lz = at(t.lz), bank = at(t.bank), slope = at(t.slope), hw = at(t.halfWidth), cv = at(t.curvature);
const lo = new Float64Array(M), hi = new Float64Array(M); for (let i = 0; i < M; i++) { const e = hw[i] - EDGE; lo[i] = q === 1 ? LANE : -e; hi[i] = q === 2 ? -LANE : e; }
// tabelas da física para avaliar depressa
const KT = 600, ktab = new Float64Array(KT + 1); const kOf = (i) => (i / KT) ** 2 * 0.08; for (let i = 0; i <= KT; i++) ktab[i] = cornerSpeed(kOf(i), 0, S);
const VT = 110, bt = Float64Array.from({ length: VT + 1 }, (_, v) => brakeDecel(v, S)), acT = Float64Array.from({ length: VT + 1 }, (_, v) => accel(v, S)), lerp = (a, x) => { const i = Math.min(VT - 1, x | 0); return a[i] + (a[i + 1] - a[i]) * (x - i); };
const X = new Float64Array(M), Z = new Float64Array(M), K = new Float64Array(M), L = new Float64Array(M), vc = new Float64Array(M), v = new Float64Array(M);
function time(D) {
  for (let i = 0; i < M; i++) { X[i] = px[i] + lx[i] * D[i]; Z[i] = pz[i] + lz[i] * D[i]; }
  for (let i = 0; i < M; i++) { const a = i < 2 ? i - 2 + M : i - 2, b = i + 2 >= M ? i + 2 - M : i + 2, ax = X[i] - X[a], az = Z[i] - Z[a], bx = X[b] - X[i], bz = Z[b] - Z[i], la = Math.hypot(ax, az), lb = Math.hypot(bx, bz); K[i] = (2 * (az * bx - ax * bz)) / (la * lb * Math.hypot(ax + bx, az + bz)); const j = i + 1 >= M ? 0 : i + 1; L[i] = Math.hypot(X[j] - X[i], Z[j] - Z[i]); }
  let pen = 0;
  for (let i = 0; i < M; i++) { const j = i + 1 >= M ? 0 : i + 1, k = Math.abs(K[i]), u = Math.min(KT - 1e-6, Math.sqrt(k / 0.08) * KT), a = u | 0; vc[i] = Math.min(96, (ktab[a] + (ktab[a + 1] - ktab[a]) * (u - a)) * (1 - Math.sign(K[i]) * bank[i] * 0.22) * 0.97); v[i] = vc[i]; const dk = (K[j] - K[i]) / ds; pen += dk * dk * vc[i] ** 2; }
  for (let n = 2 * M - 1; n >= 0; n--) { const i = n % M, j = i + 1 >= M ? 0 : i + 1, w = v[j]; if (w >= v[i]) continue; const r = (w / vc[j]) ** 2, a = Math.max(1.5, lerp(bt, w) * 0.88 * Math.sqrt(Math.max(0.05, 1 - r * r)) + G * slope[i]), z = Math.sqrt(w * w + 2 * a * L[i]); if (z < v[i]) v[i] = z; }
  for (let n = 0; n < 2 * M; n++) { const i = n % M, j = i + 1 >= M ? 0 : i + 1, w = v[i]; if (w >= v[j]) continue; const r = (w / vc[i]) ** 2, a = lerp(acT, w) * Math.sqrt(Math.max(0.03, 1 - r * r)) - G * slope[i], z = Math.sqrt(Math.max(9, w * w + 2 * a * L[i])); if (z < v[j]) v[j] = z; }
  let T = 0; for (let i = 0; i < M; i++) { const j = i + 1 >= M ? 0 : i + 1; T += (2 * L[i]) / (v[i] + v[j]); } return T + pen * 0.09;
}
let D = Float64Array.from({ length: M }, (_, i) => Math.min(hi[i], Math.max(lo[i], q ? (lo[i] + hi[i]) / 2 : t.at(t.raceD, i * ds))));
const t0 = time(q ? D : Float64Array.from({ length: M }, (_, i) => t.at(t.raceD, i * ds))); let best = time(D); const T = new Float64Array(M), start = Date.now(); let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
let round = 0; while (Date.now() - start < secs * 1000) {
  const f = (Date.now() - start) / (secs * 1000), W = [130, 90, 60, 42, 30, 22][round++ % 6], amp = (f < 0.35 ? 2.4 : f < 0.7 ? 1 : 0.35) * (W < 40 ? 0.35 : 1), step = W * 0.4, off = rnd() * step;
  for (let c = off; c < t.length; c += step) {
    for (const a of [amp, -amp, amp * 0.3, -amp * 0.3]) {
      T.set(D); const r = Math.ceil((W * 1.6) / ds), ic = Math.round(c / ds); for (let k = -r; k <= r; k++) { const i = (ic + k + M) % M, g = Math.exp(-(((k * ds) / (W * 0.6)) ** 2)); T[i] = Math.min(hi[i], Math.max(lo[i], D[i] + a * g)); }
      const n = time(T); if (n < best - 1e-6) { best = n; D.set(T); break; }
    }
  }
}
process.send({ q, t0, t1: best, D: Array.from(D, (x) => Math.round(x * 100)) }); process.exit(0);
