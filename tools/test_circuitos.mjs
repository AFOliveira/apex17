#!/usr/bin/env node
// Testes de todos os circuitos em Node: geometria, regras da reta da meta e uma corrida de 10 carros automáticos.
//   node tools/test_circuitos.mjs [id,id...] [--voltas 2] [--so-geometria] [--detalhe] [--mapas]      (--mapas refaz src/core/mapas.data.js)
import { writeFileSync } from 'node:fs';
import { getPriority, setPriority } from 'node:os';
import { CIRCUITOS } from '../src/core/circuits.js';
import { getTrack } from '../src/core/track.js';
import { getZones } from '../src/core/zones.js';
import { RaceSim } from '../src/sim/index.js';

if (getPriority() < 15) setPriority(0, 15);
const A = process.argv.slice(2), has = (n) => A.includes('--' + n), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; };
const pedidos = A.find((a, i) => !a.startsWith('--') && A[i - 1] !== '--voltas')?.split(','), lista = CIRCUITOS.filter((c) => !pedidos || pedidos.includes(c.id)), VOLTAS = +opt('voltas', 2);

if (has('mapas')) { // contorno com ~150 pontos, km e número de curvas, para o menu não ter de construir as pistas
  const L = CIRCUITOS.map((c) => { const t = getTrack(c.id), m = 150; let d = '', x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let k = 0; k < m; k++) { const i = Math.round((k * t.n) / m) % t.n, x = t.px[i], y = t.pz[i]; d += (k ? 'L' : 'M') + Math.round(x) + ' ' + Math.round(y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return `  ${c.id}: { km: ${(t.length / 1000).toFixed(3)}, mapa: { d: '${d}Z', box: [${[x0, y0, x1 - x0, y1 - y0].map(Math.round).join(', ')}] } },`; });
  writeFileSync(new URL('../src/core/mapas.data.js', import.meta.url), `// Gerado por tools/test_circuitos.mjs --mapas: comprimento e contorno (x = este, y = sul, m) de cada circuito, a começar na meta.\nexport const MAPAS = {\n${L.join('\n')}\n};\n`); console.log('mapas.data.js escrito'); process.exit(0);
}

/** Regras geométricas; devolve a lista de falhas. */
function geometria(t) {
  const F = [], q = {}, L = t.length, near = (a, b) => Math.abs(t.deltaS(a, b));
  let k = 0, hw = 0, wr = 0; for (let s = -440; s <= 345; s++) k = Math.max(k, Math.abs(t.at(t.curvature, s))); if (k >= 0.0008) F.push(`reta da meta curva (${k.toExponential(1)})`);
  for (let s = -300; s <= 300; s += 5) hw = Math.max(hw, Math.abs(t.at(t.halfWidth, s) - 8.4)); if (hw > 0.03) F.push(`meia largura na meta difere ${hw.toFixed(2)} m`);
  for (let s = -260; s <= 260; s += 5) wr = Math.max(wr, Math.abs(t.at(t.wallR, s) - t.at(t.halfWidth, s) - 3.2)); if (wr > 0.06) F.push(`muro das boxes difere ${wr.toFixed(2)} m`);
  // boxes: nenhum ponto da pista (nem o seu muro) dentro do retângulo de -300..300 por 74 m para lá do muro direito
  const h = t.headingAt(0), fx = Math.sin(h), fz = Math.cos(h), ox = t.px[0], oz = t.pz[0]; let livre = 1e9;
  for (let i = 0; i < t.n; i += 2) for (const w of [t.wallL[i], 0, -t.wallR[i]]) { const x = t.px[i] + t.lx[i] * w - ox, z = t.pz[i] + t.lz[i] * w - oz, s = x * fx + z * fz, d = -(x * fz - z * fx), sp = t.deltaS(i * t.ds, 0); if (sp > -440 && sp < 345) continue; if (Math.abs(s) < 300 && d > 0) livre = Math.min(livre, d); }
  if (livre < 11.6 + 74) F.push(`outro troço a ${livre.toFixed(0)} m do eixo no lado das boxes`);
  // cruzamentos e muros sobrepostos: cada ponto do muro tem de continuar a pertencer ao seu troço
  let cruz = 0, sobre = 0, sep = 1e9; for (let i = 0; i < t.n; i += 2) {
    const s = i * t.ds; for (const [w, sd] of [[t.wallL[i], 1], [t.wallR[i], -1]]) { t.project(t.px[i] + t.lx[i] * w * sd, t.pz[i] + t.lz[i] * w * sd, -1, q); if (near(q.s, s) > 60 || Math.abs(Math.abs(q.d) - w) > 3) sobre++; }
    for (let j = i + 80; j < t.n; j += 3) { const a = Math.min(j - i, t.n - j + i); if (a < 80) continue; const d = Math.hypot(t.px[i] - t.px[j], t.pz[i] - t.pz[j]); if (d < sep && a > 110) sep = d; if (d < 6) cruz++; } }
  if (cruz) F.push(`${cruz} cruzamentos`); if (sobre) F.push(`${sobre} pontos de muro fora do seu troço`);
  let sl = 0, r = 1e9, dv = 0; for (let i = 0; i < t.n; i++) { sl = Math.max(sl, Math.abs(t.slope[i])); r = Math.min(r, 1 / Math.max(1e-6, Math.abs(t.curvature[i]))); dv = Math.max(dv, Math.abs(t.slope[(i + 10) % t.n] - t.slope[i]) / (10 * t.ds)); }
  if (sl > 0.18) F.push(`declive de ${(sl * 100).toFixed(0)} %`); if (r < 11) F.push(`curva com ${r.toFixed(0)} m de raio`);
  const n = t.spec.cantos.filter((c) => c.name).length; if (t.corners.length !== n) F.push('número de curvas'); let ant = 0; for (const c of t.corners) { if (c.sApex <= ant) F.push(`curva ${c.number} fora de ordem`); ant = c.sApex; }
  if (!(t.sectors[0] > L * 0.15 && t.sectors[1] > t.sectors[0] + L * 0.15 && t.sectors[1] < L * 0.9)) F.push('setores mal repartidos'); if (!t.drsZones.length) F.push('sem DRS');
  // bancadas e ecrãs: dentro do seu troço
  for (const z of getZones(t)) for (let a = 0; a <= z.len; a += 10) for (const d of [z.d0, z.d1]) { t.toWorld(z.s0 + a, d * z.side, q); const x = q.x, y = q.z; t.project(x, y, -1, q); if (near(q.s, z.s0 + a) > 40 && Math.abs(q.d) < t.at(q.d > 0 ? t.wallL : t.wallR, q.s) + 1) { F.push(`${z.id} em cima da pista (s ${Math.round(q.s)})`); a = 1e9; break; } }
  return { F, livre, sep, sl, r, k };
}

let falhas = 0; const linhas = [];
for (const c of lista) {
  const t0 = performance.now(), t = getTrack(c.id), ms = performance.now() - t0, g = geometria(t), F = g.F; let R = null;
  if (!has('so-geometria')) {
    const sim = new RaceSim({ track: t, laps: VOLTAS, difficulty: 'medio', players: [], seed: 3 }), ev = { wall: 0, forte: 0, col: 0 }, onde = {}, dt = 1 / 60; sim.startLights();
    const t1 = performance.now(); let T = 0; for (; T < 900 && !sim.over; T += dt) { sim.update(dt); for (const e of sim.drainEvents()) if (e.type === 'wall') { ev.wall++; if (e.intensity > 0.35) { ev.forte++; const s = Math.round(sim.cars[e.car].s / 50) * 50; onde[s] = (onde[s] || 0) + 1; } } else if (e.type === 'collision') ev.col++; }
    const res = sim.results(), acab = sim.cars.filter((q) => q.finished).length, mel = Math.min(...res.map((r) => r.bestLap || 1e9)), rep = {}; for (const r of sim.resetLog) { const k = Math.round(r.s / 40); rep[k] = (rep[k] || 0) + 1; }
    if (acab < sim.cars.length) F.push(`só ${acab} acabaram`); for (const k in rep) if (rep[k] > 1) F.push(`${rep[k]} recolocações perto de s=${k * 40}`); const vm = t.length / mel; if (vm < 32 || vm > 82) F.push(`volta de ${mel.toFixed(1)} s implausível`);
    R = { mel, vm: vm * 3.6, acab, resets: sim.resets, ...ev, onde, top: Math.max(...res.map((r) => r.topSpeed)) * 3.6, ms: performance.now() - t1 };
  }
  falhas += F.length ? 1 : 0; const mmss = (x) => `${Math.floor(x / 60)}:${(x % 60).toFixed(1).padStart(4, '0')}`;
  linhas.push({ circuito: c.id, ms: Math.round(ms), km: +(t.length / 1000).toFixed(2), curvas: t.corners.length, 'raio min': +g.r.toFixed(0), 'declive %': +(g.sl * 100).toFixed(1), 'entre troços': Math.round(g.sep), 'lado boxes': g.livre > 999 ? '>999' : Math.round(g.livre), linha: t.lines ? 'otimizada' : 'relaxação', ...(R ? { volta: mmss(R.mel), 'km/h': Math.round(R.vm), 'máx': Math.round(R.top), acabam: R.acab, recoloc: R.resets, toques: R.col, muro: `${R.wall} (${R.forte})` } : {}), falhas: F.join('; ') || '-' });
  if (has('detalhe') && R) console.log(c.id, 'toques fortes no muro por s:', JSON.stringify(R.onde), `simulado em ${(R.ms / 1000).toFixed(1)} s`);
}
console.table(linhas); console.log(falhas ? `${falhas} circuito(s) com falhas` : 'todos os circuitos passam'); process.exit(falhas ? 1 : 0);
