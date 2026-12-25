#!/usr/bin/env node
// Piões e arranques a queimar pneu, só com a simulação: node tools/test_pioes.mjs
import { getTrack } from '../src/core/track.js'; import { RaceSim } from '../src/sim/index.js'; import { KeyboardInput } from '../src/sim/input.js'; import { KEYS } from '../src/core/config.js'; import { PIT } from '../src/core/carState.js';
const t = getTrack(process.env.CIRCUITO), H = 1 / 120, G = 180 / Math.PI; let falhas = 0;
const ok = (c, m, x = '') => { console.log(c ? 'ok   ' : 'FALHA', m, x); if (!c) falhas++; };
const finito = (s) => s.vehicles.every((v) => Number.isFinite(v.x + v.z + v.heading + v.vx + v.vz + v.yawRate + v.rpm + v.yb + v.om[2]));
class Alvo { constructor() { this.m = {}; } addEventListener(n, f) { (this.m[n] ||= []).push(f); } removeEventListener() {} tecla(n, code) { for (const f of this.m[n] || []) f({ code, preventDefault() {} }); } }
/** Corrida só com pessoas, já a andar, com o carro 0 pousado em (s, d) e conduzido pelas teclas. */
function cena({ s = 100, d = 0, v = 0, n = 1 } = {}) {
  const sim = new RaceSim({ track: t, difficulty: 'nenhum', laps: 3, seed: 3, players: [{ name: 'A', teamIndex: 2 }, { name: 'B', teamIndex: 7 }].slice(0, n) }), E = []; sim.onEvent = (e) => E.push(e); sim.startLights(); while (sim.phase !== 'race') sim.update(H);
  for (let i = 0; i < 720; i++) sim.update(H); const a = sim.vehicles[0]; a.place({ s, d, speed: v }); sim.control.relocate(0, a.s); const alvo = new Alvo(), kb = new KeyboardInput(KEYS, { players: n, target: alvo });
  const anda = (T, f) => { for (let i = 0; i < T * 120; i++) { if (i % 2 === 0) kb.update(1 / 60, sim.cars); for (let p = 0; p < n; p++) sim.setInput(p, kb.inputs[p]); const h0 = a.heading; sim.update(H); f?.(a.heading - h0, i * H); } };
  const K = KEYS[0]; return { sim, a, c: sim.cars[0], E, anda, prime: (...k) => k.forEach((x) => alvo.tecla('keydown', K[x])), larga: (...k) => k.forEach((x) => alvo.tecla('keyup', K[x])) };
}
for (const [lado, v] of [['left', 0], ['right', 0], ['left', 5]]) {
  const q = cena({ v }), { a, c, sim } = q; let ang = 0, fora = 0, fumo = 0, contra = false; const x = a.x, z = a.z; q.prime('up', 'down', lado);
  q.anda(8, (dh, T) => { ang += dh; fora = Math.max(fora, Math.hypot(a.x - x, a.z - z)); if (T > 1) fumo = T < 1.02 ? c.wheels[2].slip : Math.min(fumo, c.wheels[2].slip); contra ||= c.wrongWay; });
  ok(Math.abs(ang) * G > 360 && Math.sign(ang) === (lado === 'left' ? 1 : -1) && fora < 4 && finito(sim), `pião ${lado} a partir de ${v} m/s`, `${(ang * G).toFixed(0)}° em 8 s, afasta-se ${fora.toFixed(2)} m, patinagem mín. ${fumo.toFixed(2)}, ${c.rpm.toFixed(0)} rpm`);
  ok(fumo > 0.42 && !contra && sim.resets === 0 && !q.E.some((e) => e.type === 'wall'), '   com fumo, sem recolocar nem avisar sentido contrário');
  q.larga('down', lado); let mais = 0, vm = 0; q.anda(1.5, (dh, T) => { if (T < 0.7) mais += dh; vm = Math.max(vm, c.forwardSpeed); }); ok(a.piao === 0 && Math.abs(mais) * G < 60 && vm > 5 && finito(sim), '   largar o travão acaba e o carro sai em frente', `roda mais ${(mais * G).toFixed(0)}°, chega a ${(vm * 3.6).toFixed(0)} km/h em 1,5 s`);
}
{ const q = cena({ v: 50 }), h = q.a.heading; q.prime('up', 'down'); let p = false; q.anda(1.2, () => { p ||= !!q.a.piao; }); ok(!p && q.c.speed < 30 && Math.abs(q.a.heading - h) < 0.05, 'a 180 km/h os dois pedais só travam', `${(q.c.speed * 3.6).toFixed(0)} km/h`); }
{ const q = cena(); q.prime('down', 'left'); let p = false; q.anda(2, () => { p ||= !!q.a.piao; }); ok(!p && q.c.gear === -1, 'travão e direção sem acelerador: marcha-atrás, como dantes'); }
{ const q = cena({ d: t.at(t.wallL, 100) - 2 }); q.prime('up', 'down', 'left'); let p = false; q.anda(1, () => { p ||= !!q.a.piao; }); ok(!p && !q.E.some((e) => e.type === 'wall' && e.car === 0), 'encostado ao muro não começa'); }
{ const q = cena({ n: 2 }), b = q.sim.vehicles[1]; b.place({ s: 106, d: 1 }); q.prime('up', 'down', 'left'); let p = false; q.anda(1, () => { p ||= !!q.a.piao; }); ok(!p, 'com um carro ao lado não começa'); }
{ // garagem: as rodas de trás patinam cerca de um segundo e a traseira abana
  const s = new RaceSim({ track: t, session: 'treino', difficulty: 'medio', seed: 3, players: [{ name: 'A', teamIndex: 2 }] }), c = s.cars[0], v = s.vehicles[0]; s.startLights(); let T0 = 0, dur = 0, rpm = 0, ab = 0, fim = 0, mau = false;
  for (let i = 0; i < 120 * 30 && !fim; i++) { s.update(H); if (c.pit === PIT.OUT) { T0 += H; if (c.wheels[2].slip > 0.42) dur += H; rpm = Math.max(rpm, c.rpm); ab = Math.max(ab, Math.abs(v.abana)); } if (T0 && c.pit === PIT.NO) fim = T0; mau ||= !finito(s); }
  ok(fim > 0 && dur > 0.6 && dur < 1.3 && rpm > 10500 && ab > 0.03 && v.abana === 0 && !mau, 'saída da garagem a queimar', `fumo ${dur.toFixed(2)} s, ${rpm.toFixed(0)} rpm, traseira ${(ab * G).toFixed(1)}°, na pista ao fim de ${fim.toFixed(1)} s`);
}
for (const n of [1, 2]) { // vencedor humano: trava depois da meta, faz piões e volta a andar no sentido certo
  const s = new RaceSim({ track: t, laps: 1, difficulty: 'facil', seed: 3, players: [{ name: 'A', teamIndex: 2 }, { name: 'B', teamIndex: 7 }].slice(0, n) }), c = s.cars[0], v = s.vehicles[0], E = []; s.onEvent = (e) => E.push(e); for (let i = 0; i < n; i++) s.autopilot(i, true); s.startLights(); while (s.phase !== 'race') s.update(H);
  s.update(H); for (let i = 1; i < s.cars.length; i++) s.drivers[i].basePace = 0.7; s.drivers[0].basePace = 0.99; let T = 0; while (c.progress < t.length - 60 && T < 200) { s.update(H); T += H; } const lugar = c.position; s.autopilot(0, false); s.setInput(0, { throttle: 1 });
  let ang = 0, dur = 0, ini = 0, fim = 0, perto = 1e9, r = 0, mau = false, dep = 0; for (let i = 0; i < 120 * 20 && dep < 3; i++) { const h0 = v.heading; s.update(H); if (c.finished && !ini) ini = s.raceTime; if (v.piao) { ang += v.heading - h0; dur += H; r = s.pit.r(c.s); for (const o of s.vehicles) if (o !== v) perto = Math.min(perto, Math.hypot(o.x - v.x, o.z - v.z)); } if (ini && !s.festa) { fim ||= s.raceTime; dep += H; } mau ||= !finito(s); }
  const psi = Math.atan2(Math.sin(v.heading - t.headingAt(v.s)), Math.cos(v.heading - t.headingAt(v.s))); ok(lugar === 1 && Math.abs(ang) * G > 540 && dur > 3 && dur < 6.5 && !mau && Math.abs(psi) < 0.5 && c.forwardSpeed > 5 && s.resets === 0, `piões do vencedor (${n} jogador${n > 1 ? 'es' : ''})`, `lugar ${lugar}, ${(ang * G).toFixed(0)}° em ${dur.toFixed(1)} s, ${r.toFixed(0)} m depois da meta, carro mais perto a ${perto.toFixed(1)} m, tudo em ${(fim - ini).toFixed(1)} s; 3 s depois a ${(c.forwardSpeed * 3.6).toFixed(0)} km/h, ${(psi * G).toFixed(0)}° da pista`);
}
console.log('falhas:', falhas); process.exit(falhas ? 1 : 0);
