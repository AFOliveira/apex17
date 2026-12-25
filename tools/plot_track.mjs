// Mapa de topo da pista (relevo, superfícies, muros, linha ideal) + verificações numéricas. node tools/plot_track.mjs saida.ppm [x0 z0 x1 z1 m/px]
import { writeFileSync } from 'node:fs';
import { getTrack, SURFACE } from '../src/core/track.js';
let t0 = performance.now(); const T = getTrack(); console.log('construção', (performance.now() - t0).toFixed(0), 'ms  comprimento', T.length.toFixed(1), 'm  amostras', T.n);
const [x0, z0, x1, z1, mp] = process.argv.slice(3).map(Number).concat([]).length ? process.argv.slice(3).map(Number) : [-1500, -1000, 1500, 1000, 1.6];
const W = Math.round((x1 - x0) / mp), H = Math.round((z1 - z0) / mp), buf = Buffer.alloc(W * H * 3);
const col = { 0: [70, 72, 78], 1: [220, 60, 50], 2: [86, 140, 62], 3: [205, 185, 140], 4: [120, 122, 130] };
let hs = -1; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const x = x0 + (i + 0.5) * mp, z = z0 + (j + 0.5) * mp, y = T.groundHeight(x, z), p = T.project(x, z), a = Math.abs(p.d);
  const sh = 0.75 + 0.9 * ((T.groundHeight(x - 3, z - 3) - y) * -0.35); let c;
  const w = T.at(p.d > 0 ? T.wallL : T.wallR, p.s);
  if (a <= w) { c = col[T.surfaceAt(p.s, p.d)]; const hw = T.at(T.halfWidth, p.s); if (a <= hw && Math.abs(p.d - T.at(T.raceD, p.s)) < Math.max(0.9, mp * 0.6)) c = [250, 220, 40]; if (a > w - Math.max(0.6, mp * 0.6)) c = [255, 255, 255]; } else if (y < T.seaLevel) c = [40, 90, 150]; else { const g = Math.min(1, Math.max(0, y / 120)); c = [70 + 90 * g, 110 + 30 * g, 55 + 60 * g]; }
  const k = (j * W + i) * 3; for (let q = 0; q < 3; q++) buf[k + q] = Math.max(0, Math.min(255, c[q] * Math.max(0.4, Math.min(1.5, sh))));
}
writeFileSync(process.argv[2], Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), buf]));
for (const c of T.corners) console.log(`T${String(c.number).padEnd(2)} ${c.name.padEnd(15)} ${c.dir > 0 ? 'esq' : 'dir'}  r=${c.radius.toFixed(0).padStart(3)}  ${(c.angle * 180 / Math.PI).toFixed(0).padStart(4)}°  s=${c.sStart.toFixed(0)}..${c.sApex.toFixed(0)}..${c.sEnd.toFixed(0)}  y=${T.py[c.iApex].toFixed(1)}  bank=${(T.bank[c.iApex]).toFixed(3)}`);
console.log('retas >200 m:', T.straights.filter((q) => q.length > 200).map((q) => `após T${q.after}: ${q.length.toFixed(0)}`).join(', '));
let mxS = 0, mxVC = 0, mnW = 1e9, mxK = 0; for (let i = 0; i < T.n; i++) { mxS = Math.max(mxS, Math.abs(T.slope[i])); mxVC = Math.max(mxVC, Math.abs(T.slope[(i + 5) % T.n] - T.slope[i]) / (5 * T.ds)); mnW = Math.min(mnW, T.wallL[i] - T.halfWidth[i], T.wallR[i] - T.halfWidth[i]); mxK = Math.max(mxK, Math.abs(T.raceK[i])); }
console.log('declive máx', (mxS * 100).toFixed(1) + '%  curv. vertical máx 1/' + (1 / mxVC).toFixed(0), ' muro-borda mín', mnW.toFixed(2), ' raio mín linha ideal', (1 / mxK).toFixed(1), ' y min/max', Math.min(...T.py).toFixed(1), Math.max(...T.py).toFixed(1));
// ida e volta (s,d)->mundo->(s,d) e continuidade das alturas
let e1 = 0, e2 = 0; for (let k = 0; k < 20000; k++) { const s = (k / 20000) * T.length, d = ((k * 7919) % 2000) / 1000 - 1; const dd = d * T.at(d > 0 ? T.wallL : T.wallR, s) * 0.99, p = T.toWorld(s, dd), q = T.project(p.x, p.z); e1 = Math.max(e1, Math.abs(T.deltaS(q.s, s)) * 1); e2 = Math.max(e2, Math.abs(q.d - dd)); if (Math.abs(q.d - dd) > 0.5 && !globalThis.w) { globalThis.w = 1; console.log('pior caso em s', s.toFixed(0), 'd', dd.toFixed(1), '->', q.s.toFixed(0), q.d.toFixed(1)); } }
console.log('erro máx projeção: s', e1.toFixed(3), 'm  d', e2.toFixed(3), 'm');
let jump = 0, at = null; for (let k = 0; k < 400000; k++) { const x = x0 + Math.random() * (x1 - x0), z = z0 + Math.random() * (z1 - z0); const a = T.groundHeight(x, z), b = T.groundHeight(x + 0.2, z); if (Math.abs(a - b) > jump) { jump = Math.abs(a - b); at = [x.toFixed(0), z.toFixed(0)]; } }
console.log('maior degrau do terreno em 0.2 m:', jump.toFixed(3), 'm em', at); t0 = performance.now(); let q = 0; for (let k = 0; k < 1e6; k++) q += T.groundHeight(-170 + k * 1e-4, -520, 0); console.log('groundHeight c/ hint', ((performance.now() - t0)).toFixed(0), 'ns');
console.log('DRS', T.drsZones.map((z) => `${z.sStart.toFixed(0)}-${z.sEnd.toFixed(0)}`).join(' | '), ' setores', T.sectors.map((s) => s.toFixed(0)));
