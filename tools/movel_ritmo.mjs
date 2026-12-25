// A corrida tem de ser a mesma com poucas imagens por segundo, quadros irregulares e soluços: node tools/movel_ritmo.mjs [circuito] [segundos]. Node, sem browser.
import { setPriority } from 'node:os'; import { getTrack } from '../src/core/track.js'; import { RaceSim } from '../src/sim/index.js'; import { cornerSpeed, brakeDecel, steerFor } from '../src/sim/vehicle.js';
setPriority(0, 19); const pista = process.argv[2] || 'spa', T = +(process.argv[3] || 90), H = 1 / 120, track = getTrack(pista); let maus = 0; const ok = (n, c, x = '') => { if (!c) maus++; console.log(c ? 'ok   ' : 'FALHA', n, x); };
let sem = 7; const rnd = () => ((sem = (sem * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
// tempo entre imagens, em segundos (o jogo corta a 0,1 em main.js e a simulação volta a cortar)
const RITMOS = { '60 por segundo': () => 1 / 60, '30 por segundo (poupança de energia)': () => 1 / 30, '120 por segundo': () => 1 / 120, 'irregular 12-50 ms': () => 0.012 + rnd() * 0.038, 'soluço de 200 ms a cada 2 s': (n) => (n % 60 === 59 ? 0.2 : 1 / 30) };
const cria = (auto) => { const S = new RaceSim({ track, laps: 3, difficulty: 'medio', players: [{ teamIndex: 0, name: 'Prova' }], seed: 5 }); if (auto) S.autopilot(0, true); S.startLights(); return S; };
const estado = (S) => S.cars.map((c) => [c.s.toFixed(3), c.d.toFixed(3), c.speed.toFixed(3), c.lap].join(',')).join('|');
/** Corre até `passos` passos de física com o ritmo dado. O estado só pode depender do número de passos. */
function corre(ritmo, passos, conduz) {
  const S = cria(!conduz); let n = 0, perdido = 0, real = 0, fora = 0, max = 0, tempos = [];
  while (S.tick < passos) { const bruto = ritmo(n++), dt = Math.min(0.1, bruto); real += bruto; perdido += bruto - dt; if (conduz) S.setInput(0, conduz(S.cars[0], S)); const a = S.tick, t = performance.now(); S.update(dt); tempos.push(performance.now() - t); max = Math.max(max, S.tick - a); S.drainEvents(); if (S.phase === 'race' && !S.cars[0].onTrack) fora += dt; if (!S.cars.every((c) => Number.isFinite(c.pos.x) && Number.isFinite(c.speed))) { ok('sem números estragados', false, 'passo ' + S.tick); break; } }
  tempos.sort((x, y) => x - y); return { S, n, max, perdido, real, fora, tempos };
}
function piloto(c, S) { // segue a linha ideal com reações de principiante, só pelos comandos, como um dedo
  const v = Math.max(3, c.speed), L = 7 + v * 0.36, o = track.toWorld(c.s + L, track.at(track.raceD, c.s + L)); let e = Math.atan2(o.x - c.pos.x, o.z - c.pos.z) - c.heading; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI; const k = 0.82;
  let lim = 96; for (let q = 0; q < 240; q += 6) { const vc = cornerSpeed(Math.abs(track.at(track.raceK, c.s + q)), 0) * k, a = brakeDecel(v) * 0.6 * k; lim = Math.min(lim, Math.sqrt(vc * vc + 2 * a * Math.max(0, q - 10))); }
  for (const x of S.cars) { const r = track.deltaS(x.s, c.s); if (x !== c && r > 0 && r < 8 + v * 0.35 && Math.abs(x.d - c.d) < 2.4) lim = Math.min(lim, Math.max(2, x.speed + (r - 8) * 0.8)); }
  return S.phase !== 'race' ? { throttle: 0, brake: 0, steer: 0, boost: false } : { throttle: v < lim ? 0.95 : 0, brake: v > lim + 1 ? Math.min(1, (v - lim) / 5) : 0, steer: steerFor((2 * Math.sin(e)) / L, v), boost: false };
}
const passos = Math.round(T / H); let ref = null;
for (const [nome, r] of Object.entries(RITMOS)) {
  sem = 7; const q = corre(r, passos); const extra = q.S.tick - passos; // o último quadro pode passar uns passos: compara-se com a referência no mesmo passo
  if (!ref) ref = cria(true); const R = cria(true); while (R.tick < q.S.tick) R.update(Math.min(0.05, (q.S.tick - R.tick) * H)); ok(`corrida igual, ${nome}`, estado(R) === estado(q.S), `${q.n} imagens, até ${q.max} passos por imagem, ${extra} a mais, ${q.perdido.toFixed(1)} s perdidos em ${q.real.toFixed(0)}`); ok(`  nunca mais de 13 passos por imagem`, q.max <= 13);
  if (/30 por/.test(nome)) { const t = q.tempos, p = (k) => t[Math.floor(t.length * k)]; console.log(`     custo por imagem neste computador (30 por segundo, 4 passos): mediana ${p(0.5).toFixed(2)} ms, 99% ${p(0.99).toFixed(2)} ms`); globalThis.passo = p(0.5) / 4; globalThis.passo99 = p(0.99) / 4; }
}
// espiral: cada imagem custa o desenho mais os passos que o tempo anterior pediu. Com o corte a 0,1 s tem de estabilizar, mesmo num processador muito mais lento
for (const vezes of [4, 10, 25]) { let dt = 0.2, pico = 0; for (let k = 0; k < 400; k++) { const p = Math.min(0.1, dt) / H; dt = Math.max(1 / 60, (20 + p * globalThis.passo99 * vezes) / 1000); if (k > 50) pico = Math.max(pico, dt); } ok(`sem espiral num processador ${vezes} vezes mais lento`, pico < 0.1, `estabiliza em ${(1000 * dt).toFixed(0)} ms por imagem`); }
for (const nome of ['60 por segundo', '30 por segundo (poupança de energia)', 'irregular 12-50 ms', 'soluço de 200 ms a cada 2 s']) { sem = 7; const q = corre(RITMOS[nome], passos, piloto), c = q.S.cars[0]; const m = track.deltaS ? c.progress ?? c.s : c.s; console.log(`     conduzido por comandos, ${nome}: ${Math.round(m)} m, ${q.fora.toFixed(1)} s fora da pista, ${c.position}.º`); ok(`conduzir a ${nome}`, q.fora < 4 && c.speed > 0); }
console.log('falhas:', maus); process.exit(maus ? 1 : 0);
