#!/usr/bin/env node
// Regras da FIA, só com a simulação: node tools/test_regras.mjs [limites|partida|culpa|boxes|final|anulada|corridas ...]
import { getTrack } from '../src/core/track.js'; import { RaceSim } from '../src/sim/index.js'; import { PIT } from '../src/core/carState.js';
const quer = process.argv.slice(2), t = getTrack(process.env.CIRCUITO); let falhas = 0; const ok = (c, m, x = '') => { console.log(c ? 'ok   ' : 'FALHA', m, x); if (!c) falhas++; };
const P = (...h) => h.map((help, i) => ({ name: 'AB'[i], teamIndex: 2 + i * 5, help })), nova = (o) => { const s = new RaceSim({ track: t, seed: 3, danos: false, ...o }), E = []; s.onEvent = (e) => E.push({ ...e, t: s.raceTime }); s.E = E; return s; };
const anda = (s, seg, faz) => { for (let i = 0; i < seg * 60; i++) { faz?.(s, i / 60); s.update(1 / 60); s.drainEvents(); } }, conta = (s, k, f = () => true) => s.E.filter((e) => e.type === k && f(e)).length;
const testes = {
  partida() {
    for (const [help, quando, quer] of [['nao', 0, 'mal'], ['nao', 99, 'bem'], ['linha', 0, 'bem'], ['w', 0, 'bem']]) {
      const s = nova({ difficulty: 'nenhum', players: P(help) }); s.startLights(); anda(s, 7, (z, u) => z.setInput(0, { throttle: u >= quando || z.phase === 'race' ? 1 : 0 })); const c = s.cars[0];
      ok(quer === 'mal' ? c.penTotal >= 5 : c.penTotal === 0, `partida ${help} ${quando ? 'à espera' : 'a fundo'}`, `pena ${c.penTotal} s`);
    }
    const s = nova({ difficulty: 'nenhum', players: P('nao') }); s.startLights(); anda(s, 5, (z, u) => z.setInput(0, { throttle: u > 3.5 && u < 3.9 ? 1 : 0 })); ok(s.cars[0].penTotal === 5 && s.phase !== undefined, 'só um saltinho: 5 s', `pena ${s.cars[0].penTotal} s, velocidade ${s.cars[0].speed.toFixed(2)}`);
  },
  limites() {
    for (const help of ['nao', 'linha', 'w']) {
      const s = nova({ difficulty: 'nenhum', players: P(help) }); s.startLights(); anda(s, 8, (z) => z.setInput(0, { throttle: z.phase === 'race' ? 1 : 0 })); s.control.data[0].lapsDone = 0; s.cars[0].lap = 1; const v = s.vehicles[0], n = [];
      for (let k = 0; k < 5; k++) { const S = 900, hw = t.at(t.halfWidth, S); v.place({ s: S, d: hw + 2.2, speed: 50 }); s.control.relocate(0, S); s.cars[0].lap = 1; for (let i = 0; i < 50; i++) { s.setInput(0, { throttle: 0.6 }); s.update(1 / 60); if (i === 24) { v.place({ s: s.cars[0].s, d: 0, speed: 48 }); } } n.push(s.cars[0].strikes); }
      const c = s.cars[0]; ok(help === 'w' ? c.strikes === 0 : c.strikes === 5 && c.penTotal === 10, `limites ${help}`, `avisos ${n}, pena ${c.penTotal} s`);
    }
  },
  culpa() {
    const caso = (nome, A, B, quer) => { const s = nova({ difficulty: 'nenhum', players: P('nao', 'nao') }); s.startLights(); anda(s, 24); const S = 1.0 * t.wrap(200); for (const [i, q] of [[0, A], [1, B]]) { s.vehicles[i].ghost = false; s.vehicles[i].place({ s: t.wrap(S + q.r), d: q.d, speed: q.v }); s.control.relocate(i, t.wrap(S + q.r)); s.control.data[i].vs = q.v; s.cars[i].d = q.d; if (q.vd) { const k = t.index(S); s.vehicles[i]._vx += t.lx[k] * q.vd; s.vehicles[i]._vz += t.lz[k] * q.vd; } } anda(s, 1.2, (z) => { z.setInput(0, { throttle: A.t ?? 0.5 }); z.setInput(1, { throttle: B.t ?? 0.5, brake: B.b || 0 }); }); ok(s.cars[0].penTotal === quer[0] && s.cars[1].penTotal === quer[1], nome, `penas ${s.cars[0].penTotal}/${s.cars[1].penTotal}, toques ${s.E.filter((e) => e.type === 'collision').map((e) => e.intensity.toFixed(2))}`); };
    caso('bate por trás com força', { r: -14, d: 0, v: 60, t: 1 }, { r: 0, d: 0, v: 40 }, [10, 0]); caso('toque leve por trás', { r: -7, d: 0, v: 50 }, { r: 0, d: 0, v: 48 }, [0, 0]); caso('atira-se de lado', { r: 0, d: -3, v: 50, vd: 9 }, { r: 0, d: 0, v: 50 }, [10, 0]); caso('lado a lado, os dois', { r: 0, d: -2.4, v: 50, vd: 5 }, { r: 0, d: 2.4, v: 50, vd: -5 }, [0, 0]);
  },
  boxes() {
    const par = (pen) => { const s = nova({ difficulty: 'nenhum', players: P('nao'), danos: true, laps: 3 }); s.autopilot(0, true); s.startLights(); let posto = false; for (let i = 0; i < 60 * 330 && !conta(s, 'pitOut'); i++) { s.update(1 / 60); if (!posto && s.cars[0].lap === 1 && s.cars[0].s > 1500) { posto = true; s.cars[0].pen = s.cars[0].penTotal = pen; s.askPit(0); } } const d = (k) => s.E.find((e) => e.type === k)?.t || 0; return { s, p: d('pitGo') - d('pitStop'), via: d('pitOut') - d('pitIn'), c: s.cars[0] }; };
    const a = par(0), b = par(5); ok(b.p - a.p > 4.3 && b.p - a.p < 5.7 && b.c.pen === 0, 'cumpre 5 s na box', `paragem ${a.p.toFixed(1)} s sem pena, ${b.p.toFixed(1)} s com pena; via toda ${a.via.toFixed(1)} s`); ok(b.c.damage === 0 && b.c.wear.every((w) => w < 0.05), 'rodas novas depois da pena');
  },
  final() {
    const s = nova({ difficulty: 'medio', laps: 1, players: P('nao', 'nao') }); s.autopilot(0, true); s.autopilot(1, true); s.startLights(); anda(s, 60); const o = [...s.cars].sort((a, b) => a.position - b.position), x = o[0]; x.pen = x.penTotal = 10; for (let i = 0; i < 60 * 200 && !s.over; i++) { s.update(1 / 60); s.drainEvents(); }
    const R = s.results(), r = R.find((q) => q.id === x.id), certo = R.every((q, i) => !i || q.laps < R[i - 1].laps || q.time >= R[i - 1].time); ok(certo && r.pen === 10, 'pena somada ao tempo final', `quem ia à frente acaba em ${r.position}.º; pontos ${R.map((q) => q.points)}`); ok(s.control.order[0] === R[0].id || R[0].estimated, 'o lugar no ecrã é o do resultado', `${s.control.order[0]} ${R[0].id}`);
  },
  anulada() {
    const s = nova({ session: 'quali', difficulty: 'medio', players: P('nao') }); s.autopilot(0, true); s.startLights(); let feito = false; for (let i = 0; i < 60 * 260 && !s.over; i++) { s.update(1 / 60); s.drainEvents(); if (!feito && s.cars[0].lap === 1 && s.cars[0].s > 1200) { feito = true; s.control.data[0].suja = true; } }
    const l = s.E.find((e) => e.type === 'lap' && e.car === 0); ok(l?.deleted && !(s.cars[0].bestLap > 0 && Math.abs(s.cars[0].bestLap - l.time) < 1e-6), 'volta fora dos limites não conta', `volta ${l?.time?.toFixed(1)}, melhor ${s.cars[0].bestLap}`);
  },
  corridas() {
    for (const [difficulty, seed] of [['facil', 1], ['medio', 2], ['dificil', 3], ['dificil', 4]]) { const s = nova({ difficulty, seed, laps: 3, danos: true, players: P('nao', 'linha') }); s.autopilot(0, true); s.autopilot(1, true); s.startLights(); for (let i = 0; i < 60 * 460 && !s.over; i++) { s.update(1 / 60); s.drainEvents(); }
      const p = s.E.filter((e) => e.type === 'penalty'); ok(s.over && p.length <= 4, `corrida ${difficulty} ${seed}`, `penalizações ${p.length} ${JSON.stringify(p.map((e) => [e.why, e.time, Math.round(e.t)]))}, saídas ${conta(s, 'limits')}, incidentes sem culpa ${conta(s, 'incident')}, toques ${conta(s, 'collision')}`); }
  },
};
for (const [k, f] of Object.entries(testes)) if (!quer.length || quer.includes(k)) { const a = Date.now(); f(); console.log(`      (${k}: ${((Date.now() - a) / 1000).toFixed(1)} s)`); }
console.log('falhas:', falhas); process.exit(falhas ? 1 : 0);
