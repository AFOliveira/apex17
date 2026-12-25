#!/usr/bin/env node
// Luta na qualificação: tempos simulados dos adversários (média de várias sementes) contra quem conduz. Só simulação, sem gráfica.
//   node tools/tempos_quali.mjs [cabo,monaco,monza] [--sementes 12] [--quem auto,W,w,L,0.72,0.8,0.88,0.96b]
// auto = piloto automático do nível dos adversários; W = ajuda "só acelerar" sempre a fundo; w = o mesmo, largando a tecla meio segundo em cada cinco;
// L = ajuda "com setas", a obedecer aos conselhos com 0,3 s de atraso; 0.72 = segue a linha com 72% da aderência; b no fim = usa o boost
import { setPriority } from 'node:os';
import { getTrack } from '../src/core/track.js'; import { RaceSim } from '../src/sim/index.js'; import { cornerSpeed, brakeDecel, steerFor } from '../src/sim/vehicle.js';
setPriority(0, 19);
const A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; }, ids = (A[0] && !A[0].startsWith('--') ? A[0] : 'cabo,monaco,monza').split(','), N = +opt('sementes', 12), QUEM = opt('quem', 'auto,W,w,L,0.72,0.8,0.88,0.96b').split(',');
function condutor(t, q, sim, p) {
  if (q === 'auto') { sim.autopilot(p, true); return null; } if (q === 'W') return () => ({ throttle: 1 }); if (q === 'w') return (c, T) => ({ throttle: T % 5 < 0.5 ? 0 : 1 });
  const k = parseFloat(q) || 0, boost = q.endsWith('b'), fila = []; return (c) => {
    const v = Math.max(3, c.speed), L = 7 + v * 0.36, o = t.toWorld(c.s + L, t.at(t.raceD, c.s + L)); let e = Math.atan2(o.x - c.pos.x, o.z - c.pos.z) - c.heading; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI; const steer = steerFor((2 * Math.sin(e)) / L, v);
    if (q === 'L') { fila.push(sim.tip(p).pedal); const d = fila.length > 18 ? fila.shift() : 1; return { throttle: d > 0 ? 1 : 0, brake: d < 0 ? 1 : 0, steer }; }
    let lim = 96; for (let x = 0; x < 240; x += 6) { const vc = cornerSpeed(Math.abs(t.at(t.raceK, c.s + x)), 0) * k, a = brakeDecel(v) * 0.6 * k; lim = Math.min(lim, Math.sqrt(vc * vc + 2 * a * Math.max(0, x - 10))); }
    return { throttle: v < lim ? Math.min(1, 0.75 + k * 0.25) : 0, brake: v > lim + 1 ? Math.min(1, (v - lim) / 5) : 0, steer, boost: boost && lim > v + 6 };
  };
}
/** Uma sessão com dois condutores; devolve as voltas de cada um. */
function sessao(track, difficulty, quem, seed) {
  const sim = new RaceSim({ track, difficulty, session: 'quali', seed, players: quem.map((q, i) => ({ name: 'P' + i, teamIndex: 7 + i, help: /^w$/i.test(q) ? 'w' : q === 'L' ? 'linha' : 'nao' })) }), f = quem.map((q, i) => condutor(track, q, sim, i));
  sim.startLights(); for (let T = 0; T < 500 && !sim.over; T += 1 / 60) { f.forEach((g, i) => g && sim.setInput(i, g(sim.cars[i], T))); sim.update(1 / 60); sim.drainEvents(); } return quem.map((_, i) => sim.control.data[i].lapTimes);
}
const med = (a) => a.reduce((x, y) => x + y, 0) / a.length, f = (x) => x.toFixed(1);
for (const id of ids) { const track = getTrack(id); for (const difficulty of ['facil', 'medio', 'dificil']) {
  const P = [], r = {}; for (let s = 1; s <= N; s++) { const S = new RaceSim({ track, difficulty, session: 'quali', seed: s * 17, players: [{ name: 'A', teamIndex: 7 }] }); S.startLights(); P.push(S.quali.tempos.map((x) => x.time).sort((a, b) => a - b)); }
  for (let i = 0; i < QUEM.length; i += 2) { const par = QUEM.slice(i, i + 2); sessao(track, difficulty, par, 5).forEach((v, k) => { r[par[k]] = v; }); }
  const lugar = (t) => med(P.map((p) => 1 + p.filter((x) => x < t).length)), a = r.auto ? Math.min(...r.auto) : 0, dif = (t) => (a ? ` (${t < a ? '' : '+'}${((t / a - 1) * 100).toFixed(1)}%)` : ''), pole = med(P.map((p) => p[0])), t3 = med(P.map((p) => p[2]));
  console.log(`${id} ${difficulty}: 1.º ${f(pole)}${dif(pole)}  3.º ${f(t3)}${dif(t3)}  último ${f(med(P.map((p) => p.at(-1))))} | ` + Object.entries(r).map(([k, v]) => `${k} ${v.map(f).join('/')} ${v.length ? '→ ' + f(lugar(Math.min(...v))) + '.º' : 'sem tempo'}`).join('  '));
} }
