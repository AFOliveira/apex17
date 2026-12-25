#!/usr/bin/env node
// Testes do módulo de corrida, em processos paralelos (Node, sem browser). No máximo 3 de cada vez e com prioridade mínima,
// para não aquecer nem atrasar a máquina de quem está a jogar.
//   node tools/test_race.mjs [--laps 3] [--so nome,nome] [--sementes 1,2] [--processos 1..3] [--detalhe]
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setPriority } from 'node:os';
import { getTrack } from '../src/core/track.js';
import { createCarState } from '../src/core/carState.js';
import { RaceSim } from '../src/sim/index.js';
import { RaceControl } from '../src/sim/race.js';
import { Recorder } from '../src/sim/recorder.js';
import { cornerSpeed, brakeDecel, steerFor } from '../src/sim/vehicle.js';

setPriority(0, 19);
const A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; }, has = (n) => A.includes('--' + n);
const LAPS = +opt('laps', 3), DT = 1 / 60, f1 = (x) => +x.toFixed(1), f2 = (x) => +x.toFixed(2);

// ---------- condutores simulados (só usam setInput, como o teclado) ----------
function humanBot(track, skill) { // segue a linha de track.raceD com reações de principiante
  return (c, time, sim) => {
    const v = Math.max(3, c.speed), L = 7 + v * 0.36, o = track.toWorld(c.s + L, track.at(track.raceD, c.s + L)); let e = Math.atan2(o.x - c.pos.x, o.z - c.pos.z) - c.heading; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI;
    let lim = 96; for (let q = 0; q < 240; q += 6) { const vc = cornerSpeed(Math.abs(track.at(track.raceK, c.s + q)), 0) * skill, a = brakeDecel(v) * 0.6 * skill; lim = Math.min(lim, Math.sqrt(vc * vc + 2 * a * Math.max(0, q - 10))); }
    if (sim) for (const o of sim.cars) { const r = track.deltaS(o.s, c.s); if (o !== c && r > 0 && r < 8 + v * 0.35 && Math.abs(o.d - c.d) < 2.4) lim = Math.min(lim, Math.max(2, o.speed + (r - 8) * 0.8)); } // não abalroa quem vai à frente
    return { throttle: v < lim ? Math.min(1, 0.75 + skill * 0.25) : 0, brake: v > lim + 1 ? Math.min(1, (v - lim) / 5) : 0, steer: steerFor((2 * Math.sin(e)) / L, v), boost: false };
  };
}

// ---------- corrida completa com medições ----------
function runRace({ difficulty, seed, players = [], laps = LAPS, bots = [], maxTime = 900, frame = () => DT, each }) {
  const track = getTrack(), sim = new RaceSim({ track, laps, difficulty, players, seed }), n = sim.cars.length, events = [], m = { over: false, col: [], wall: [], off: new Float64Array(n), stopped: new Float64Array(n), maxStop: new Float64Array(n), sectors: 0, gears: 0, drs: 0, lights: 0, goAt: 0, maxLateral: 0, t1: 0, bad: 0, passes: [], close: 0, samples: 0 };
  sim.update(0); for (let i = 0; i < 30; i++) sim.update(DT); sim.startLights(); let wall = performance.now(), t = 0;
  while (!m.over && sim.raceTime < maxTime) {
    for (let p = 0; p < bots.length; p++) if (bots[p]) sim.setInput(p, bots[p](sim.cars[p], sim.raceTime, sim)); const dt = frame(t); sim.update(dt); t += dt; if (each) each(sim, dt);
    for (const e of sim.drainEvents()) { events.push({ t: sim.raceTime, ...e }); if (e.type === 'collision') { const a = sim.cars[e.a], b = sim.cars[e.b], r = track.deltaS(b.s, a.s), va = Math.abs(sim.control.data[e.a].vd), vb = Math.abs(sim.control.data[e.b].vd); m.col.push({ t: sim.raceTime, s: a.s, a: e.a, b: e.b, i: e.intensity, culpa: Math.abs(r) > 4 ? (r > 0 ? e.a : e.b) : va > vb ? e.a : e.b }); } else if (e.type === 'wall') m.wall.push({ t: sim.raceTime, car: e.car, i: e.intensity, s: sim.cars[e.car].s }); else if (e.type === 'raceOver') m.over = true; else if (e.type === 'light') m.lights++; else if (e.type === 'go') m.goAt = t; else if (e.type === 'overtake') m.passes.push(e); }
    if (sim.phase !== 'race') continue;
    for (const c of sim.cars) { if (!Number.isFinite(c.pos.x + c.speed + c.quat.w)) m.bad++; if (!c.onTrack) m.off[c.id] += dt; if (c.speed < 2 && sim.raceTime > 5 && !c.wreckT /* o castigo do carro destruído não é ficar preso */) { m.stopped[c.id] += dt; m.maxStop[c.id] = Math.max(m.maxStop[c.id], m.stopped[c.id]); } else m.stopped[c.id] = 0; if (!c.finished && c.position > 1 && c.gapAhead < 1) m.close++; m.samples++; }
  }
  m.ms = performance.now() - wall; return { sim, events, m, track };
}
const summary = ({ sim, events, m }) => {
  const laps = events.filter((e) => e.type === 'lap'), flying = laps.filter((e) => e.lap > 1), per = sim.cars.map((c) => ({ nome: c.name, best: c.bestLap })), best = per.filter((p) => p.best).map((p) => p.best).sort((a, b) => a - b), sum = (a) => a.reduce((x, y) => x + y, 0);
  const aiOver = m.passes.length, lapsRun = Math.max(1, sim.cars.reduce((a, c) => Math.max(a, c.progress), 0) / sim.track.length), strong = m.col.filter((c) => c.i > 0.25);
  return { melhor: f2(best[0]), mediana: f2(best[best.length >> 1]), pior: f2(best.at(-1)), mediaVoltas: f2(sum(flying.map((e) => e.time)) / flying.length), ultrapVolta: f1(aiOver / lapsRun), toques: m.col.length, fortes: strong.length, toquesT1: m.col.filter((c) => c.t < 25).length, fortesT1: strong.filter((c) => c.t < 25).length, muros: m.wall.length, foraSeg: f1(sum([...m.off])), paradoMax: f1(Math.max(...m.maxStop)), resets: sim.resets || 0, erros: sim.drivers.reduce((a, d) => a + d.errors, 0), menos1s: Math.round((100 * m.close) / m.samples), dif1a10: f1(sim.cars.find((c) => c.position === 10).finishTime - sim.cars.find((c) => c.position === 1).finishTime), ms: Math.round(m.ms), pilotos: per.map((p) => `${p.nome} ${p.best.toFixed(2)}`).join(', ') };
};
const checks = []; const ok = (name, cond, info = '') => checks.push({ name, ok: !!cond, info: String(info) });
function coherent({ sim, events }) { // eventos, setores e classificação batem certo
  const r = sim.results(), L = sim.track.length;
  ok('classificação ordenada e completa', r.length === 10 && new Set(r.map((x) => x.id)).size === 10 && r.every((x, i) => x.position === i + 1 && (!i || r[i - 1].laps > x.laps || r[i - 1].time <= x.time)));
  const fin = events.filter((e) => e.type === 'finish'); const limpa = sim.cars.every((c) => !c.penTotal); /* com segundos de penalização a ordem final muda depois da meta */ ok('evento finish coincide com a posição final', !limpa || fin.every((e) => r[e.position - 1].id === e.car || r[e.position - 1].laps !== r[r.findIndex((x) => x.id === e.car)].laps), fin.map((e) => `${e.car}:P${e.position}`).join(' '));
  let bad = 0; for (const c of sim.cars) { const laps = events.filter((e) => e.type === 'lap' && e.car === c.id), sec = events.filter((e) => e.type === 'sector' && e.car === c.id); laps.forEach((l, i) => { const s = sec.slice(i * 3, i * 3 + 3); if (l.lap !== i + 1 || s.length < 3 || Math.abs(s[0].time + s[1].time + s[2].time - l.time) > 1e-6) bad++; }); if (c.finished && Math.abs(laps.reduce((a, l) => a + l.time, 0) - c.finishTime) > 1e-6) bad++; }
  ok('voltas em sequência, setores somam a volta, voltas somam o tempo final', bad === 0, bad); ok('ordem ao vivo = resultados', !limpa || sim.order.every((id, i) => !sim.cars[id].finished || r[i].id === id));
}

const TESTS = {
  // corridas só com pilotos automáticos
  ia({ difficulty, seed }) {
    const R = runRace({ difficulty, seed }), s = summary(R), { sim, m } = R; coherent(R);
    ok('todos acabam', sim.cars.every((c) => c.finished)); ok('sem valores inválidos', m.bad === 0); ok('ninguém preso', s.paradoMax < 4.3 && s.resets <= 1, `parado ${s.paradoMax}s, recolocações ${s.resets}`); ok('partida limpa (T1 sem toques fortes)', s.fortesT1 === 0, s.fortesT1); ok('poucos toques fortes', s.fortes <= 2, s.fortes); ok('há ultrapassagens', s.ultrapVolta >= 2, s.ultrapVolta); ok('fora de pista residual', s.foraSeg < 14, s.foraSeg);
    return s;
  },
  // jogador lento: o pelotão passa sem lhe bater, a corrida acaba bem e o equilíbrio mantém alguém por perto
  lento({ skill = 0.72, difficulty = 'facil', seed = 3 }) {
    const track = getTrack(); let near = 0, n = 0; const R = runRace({ difficulty, seed, players: [{ teamIndex: 3, name: 'Lento' }], bots: [humanBot(track, skill)], each: (sim) => { const c = sim.cars[0]; if (sim.phase !== 'race' || c.finished || sim.raceTime < 20) return; n++; if (Math.min(c.position > 1 ? c.gapAhead : 99, c.position < 10 ? c.gapBehind : 99) < 3) near++; } }), { sim, m, events } = R; coherent(R);
    const hits = m.col.filter((c) => (c.a === 0 || c.b === 0)); ok('acabou', m.over && sim.cars[0].finished); ok('toques no jogador por culpa da IA', hits.filter((h) => h.i > 0.2 && h.culpa !== 0).length <= 1, hits.map((h) => `${f1(h.t)}s ${f2(h.i)}${h.culpa ? ' IA' : ''}`).join(', ')); ok('passa a piloto automático no fim', sim.drivers[0].active);
    return { voltas: events.filter((e) => e.type === 'lap' && e.car === 0).map((e) => f2(e.time)), posicao: sim.results().find((r) => r.id === 0).position, toquesJogador: hits.length, comLuta: Math.round((100 * near) / n) + '%', outros: summary(R).mediana };
  },
  // jogador parado: na grelha (o carro da frente não arranca) e a meio da reta
  parado({ seed = 4, onde = 'grelha' }) {
    const track = getTrack(); const drive = humanBot(track, 0.8); const R = runRace({ difficulty: 'medio', seed, players: [{ teamIndex: 1, name: 'Parado' }], laps: 3, maxTime: 440 /* um adversário pode furar e ir às boxes */, bots: [(c, time, sim) => (onde === 'grelha' || c.progress > 2500 ? { throttle: 0, brake: c.speed > 1.5 ? 1 : 0.25, steer: c.speed > 1 ? drive(c).steer : 0 } : drive(c, time, sim))] }), { sim, m } = R;
    const hits = m.col.filter((c) => c.a === 0 || c.b === 0), ai = sim.cars.slice(1); ok('IA acaba toda', ai.every((c) => c.finished), ai.filter((c) => !c.finished).map((c) => `${c.name} volta ${c.lap} s=${c.s | 0} pit ${c.pit}/${c.pits} avarias ${c.broken} ${(c.speed * 3.6) | 0} km/h: ` + R.events.filter((e) => e.car === c.id && ['puncture', 'wing', 'wreck', 'newCar', 'pitIn', 'pitStop', 'pitOut', 'reset', 'lap'].includes(e.type)).map((e) => e.type + '@' + f1(e.t ?? 0)).join(' ')).join()); ok('ninguém bate com força no parado', hits.filter((h) => h.i > 0.2 && h.culpa !== 0 && h.t > (onde === 'grelha' ? 0 : 35)).length === 0, hits.map((h) => `${f1(h.t)}s ${f2(h.i)}${h.culpa ? ' IA' : ''}`).join(', ')); ok('resultados estimam o parado', sim.results().at(-1).id === 0 && sim.results().at(-1).estimated); ok('parado de propósito não é recolocado', !sim.resetLog.some((r) => r.car === 0), sim.resetLog.map((r) => `carro ${r.car} aos ${f1(r.t)}s d=${f1(r.d)}`).join(', ')); ok('IA não fica presa atrás dele', !sim.resetLog.some((r) => r.car), sim.resetLog.map((r) => `carro ${r.car} aos ${f1(r.t)}s em s=${r.s | 0} d=${f1(r.d)}`).join(', '));
    return { toques: hits.length, resets: sim.resets || 0, outros: summary(R).mediana };
  },
  // jogador que vai sempre a fundo e bate em tudo
  bate({ seed = 6 }) {
    let k = 0; const R = runRace({ difficulty: 'facil', seed, players: [{ teamIndex: 0, name: 'Bate' }, { teamIndex: 4, name: 'Pai' }], maxTime: 700, bots: [(c, t) => ({ throttle: 1, brake: 0, steer: Math.sin(t * 0.7 + Math.sin(t * 0.31) * 3) * 0.6, boost: true }), humanBot(getTrack(), 0.85)] }), { sim, m } = R; coherent(R);
    ok('acabou (60 s depois do primeiro humano)', m.over); ok('sem valores inválidos', m.bad === 0); ok('nunca preso mais de ~4 s', m.maxStop[0] < 6 && m.maxStop[1] < 6, `${f1(m.maxStop[0])} / ${f1(m.maxStop[1])}`); const r = sim.results(); ok('quem não acabou é estimado', r.every((x) => x.estimated === !sim.cars[x.id].finished && x.time > 0));
    return { muros: m.wall.filter((w) => w.car === 0).length, resets: sim.resets || 0, progresso: Math.round(sim.cars[0].progress), pai: sim.cars[1].position };
  },
  // contagem de voltas com um veículo falso: marcha-atrás na meta, setores, bandeira de xadrez
  regras() {
    const track = getTrack(), L = track.length, ev = [], cars = [0, 1, 2].map((i) => createCarState(i, i)), rc = new RaceControl({ track, cars, laps: 2, emit: (e) => ev.push(e) }), o = {}, veh = cars.map((c, i) => ({ x: 0, z: 0, vx: 0, vz: 0, heading: 0, s: L - 12 - i * 8, v: 0 })), H = 1 / 120; let time = 0;
    veh.forEach((v, i) => rc.place(i, v.s, i + 1)); const move = () => veh.forEach((v) => { v.s += v.v * H; track.toWorld(v.s, 0, o); v.x = o.x; v.z = o.z; v.heading = track.headingAt(v.s); v.vx = Math.sin(v.heading) * v.v; v.vz = Math.cos(v.heading) * v.v; });
    const run = (sec, vs) => { for (let i = 0; i < Math.round(sec / H); i++) { veh.forEach((v, k) => (v.v = vs[k])); move(); time += H; rc.step(H, time, true, veh); if (i % 4 === 0) rc.slow(4 * H, true); } };
    run(1, [30, 25, 20]); ok('volta 1 ao cruzar a meta', cars[0].lap === 1 && cars[2].lap <= 1); run(1.5, [-30, 0, 0]); ok('sentido contrário detetado', cars[0].wrongWay && !cars[1].wrongWay); ok('progresso negativo atrás da meta', cars[0].progress < 0 && cars[0].lap === 1, f1(cars[0].progress)); run(2, [30, 25, 20]); run(1, [-40, 0, 0]); run(1.5, [40, 0, 0]);
    ok('vaivém na meta não conta voltas', !ev.some((e) => e.type === 'lap') && cars[0].lap === 1); ok('sentido normal reposto', !cars[0].wrongWay); run(L / 80, [80, 60, 34]); run(3, [80, 60, 34]); ok('uma volta e três setores', ev.filter((e) => e.type === 'lap' && e.car === 0).length === 1 && ev.filter((e) => e.type === 'sector' && e.car === 0).length === 3 && cars[0].lap === 2); ok('última volta anunciada', ev.some((e) => e.type === 'lastLap' && e.car === 0));
    run(2, [-80, 60, 34]); ok('voltar atrás na meta não tira nem repete', cars[0].lap === 2); run(L / 80 + 4, [80, 60, 34]); const fin = () => ev.filter((e) => e.type === 'finish'); ok('vencedor acaba na volta 2', fin().length === 1 && fin()[0].car === 0 && cars[0].finished); run(60, [40, 60, 34]); run(60, [40, 60, 34]);
    const r = rc.results(); ok('atrasados acabam na passagem seguinte', cars[1].finished && cars[2].finished, r.map((x) => `${x.id}:${x.laps}v`).join(' ')); ok('classificação por voltas e tempo', r[0].id === 0 && r[1].id === 1 && r[2].id === 2 && r[2].laps < r[0].laps); ok('uma cor roxa por melhor setor', ev.filter((e) => e.type === 'sector' && e.color === 'purple').length >= 3);
    const c1 = ev.filter((e) => e.type === 'lap' && e.car === 1)[0]; ok('tempo de volta interpolado', c1 && c1.time > 0, c1 && c1.time.toFixed(4)); return { eventos: ev.length };
  },
  // gravador e interpolação com dt irregular
  gravador() {
    let k = 0; const irregular = () => { k++; return [0.0167, 0.0121, 0.0244, 0.0167, 0.0083, 0.0333, 0.0167, 0.0192][k % 8]; }, truth = []; let rec = null, jump = 0, prev = null, cap = 0;
    const R = runRace({ difficulty: 'medio', seed: 9, laps: 1, players: [{ teamIndex: 2, name: 'Rec' }], bots: [humanBot(getTrack(), 0.8)], frame: irregular, each: (sim, dt) => {
      if (!rec) rec = new Recorder(sim, { hz: 30 }); const t0 = performance.now(); rec.capture(dt); cap += performance.now() - t0; const now = sim.cars.map((c) => [c.pos.x, c.pos.y, c.pos.z, c.quat.x, c.quat.y, c.quat.z, c.quat.w, c.speed, c.lap, c.lapTime]);
      if (prev && sim.phase === 'race') for (let i = 0; i < 10; i++) { const d = Math.hypot(now[i][0] - prev[i][0], now[i][2] - prev[i][2]), e = Math.abs(d - ((now[i][7] + prev[i][7]) / 2) * dt); if (e > jump && !sim.resets) jump = e; } prev = now; truth.push([rec.time, now]); } }), { sim } = R;
    const st = sim.cars.map((c) => createCarState(c.id, c.teamIndex)); let ep = 0, eq = 0, lapBad = 0, lt = 0, n = 0; const t0 = performance.now(); for (const [t, a] of truth) { if (t > rec.duration) break; rec.applyTo(st, t); n++; for (let i = 0; i < 10; i++) { const s = st[i], b = a[i]; ep = Math.max(ep, Math.hypot(s.pos.x - b[0], s.pos.y - b[1], s.pos.z - b[2])); eq = Math.max(eq, 2 * Math.acos(Math.min(1, Math.abs(s.quat.x * b[3] + s.quat.y * b[4] + s.quat.z * b[5] + s.quat.w * b[6])))); if (s.lap !== b[8]) lapBad++; lt = Math.max(lt, Math.abs(s.lapTime - b[9]) > 1 ? 0 : Math.abs(s.lapTime - b[9])); } }
    const ta = (performance.now() - t0) / n; ok('pose da repetição (m)', ep < 0.06, ep.toFixed(4)); ok('rotação da repetição (rad)', eq < 0.02, eq.toFixed(4)); ok('volta e tempo na repetição', lapBad < n * 0.02 && lt < 0.08, `${lapBad} ${lt.toFixed(3)}`); ok('movimento sem saltos com dt irregular (m)', jump < 0.1, jump.toFixed(4)); ok('eventos gravados', rec.eventsBetween(0, rec.duration).length > 50);
    let back = 0, last = null; for (let t = 20; t < 40; t += 0.0041) { rec.applyTo(st, t); const c = st[3]; if (last && st[3].speed > 5) { const f = (c.pos.x - last[0]) * Math.sin(c.heading) + (c.pos.z - last[1]) * Math.cos(c.heading); if (f < -1e-3) back++; } last = [c.pos.x, c.pos.z]; } ok('câmara lenta sempre para a frente', back === 0, back);
    return { duracao: f1(rec.duration), MB: f1(rec.bytes / 1e6), msGravar: (cap / truth.length).toFixed(3), msLer: ta.toFixed(3) };
  },
};

if (process.env.TESTE) {
  const { name, args } = JSON.parse(process.env.TESTE); let out = null, err = null; const t0 = performance.now(); try { out = TESTS[name](args); } catch (e) { err = e.stack; }
  process.send({ name, args, out, err, checks, s: (performance.now() - t0) / 1000 }, () => process.exit(0));
} else {
  const seeds = opt('sementes', '1,2').split(',').map(Number), only = opt('so', '').split(',').filter(Boolean), jobs = [];
  for (const d of opt('dificuldades', 'dificil,medio,facil').split(',')) for (const seed of seeds) jobs.push({ name: 'ia', args: { difficulty: d, seed } });
  jobs.push({ name: 'lento', args: {} }, { name: 'lento', args: { skill: 0.9, difficulty: 'medio', seed: 8 } }, { name: 'parado', args: {} }, { name: 'parado', args: { onde: 'reta', seed: 5 } }, { name: 'parado', args: { seed: 11 } }, { name: 'parado', args: { onde: 'reta', seed: 12 } }, { name: 'bate', args: {} }, { name: 'regras', args: {} }, { name: 'gravador', args: {} });
  const list = jobs.filter((j) => !only.length || only.includes(j.name)), t0 = Date.now(), res = []; let next = 0;
  const one = async () => { while (next < list.length) { const j = list[next++]; await new Promise((done) => { const c = fork(fileURLToPath(import.meta.url), A, { env: { ...process.env, TESTE: JSON.stringify(j) } }); let got = false; c.on('message', (m) => { got = true; res.push(m); }); c.on('exit', () => { if (!got) res.push({ ...j, err: 'terminou sem resposta', checks: [], s: 0 }); done(); }); }); } };
  await Promise.all(Array.from({ length: Math.min(list.length, 2, Math.max(1, +opt('processos', 2))) }, one));
  let fail = 0; const order = Object.keys(TESTS); res.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name) || String(a.args.difficulty).localeCompare(String(b.args.difficulty)) || (a.args.seed || 0) - (b.args.seed || 0));
  for (const r of res) { const bad = r.checks.filter((c) => !c.ok); fail += bad.length + (r.err ? 1 : 0); const { pilotos, ...o } = r.out || {}; console.log(`${bad.length || r.err ? 'FALHA' : 'ok   '} ${r.name} ${Object.values(r.args).join(' ')} (${r.s.toFixed(1)} s) ${JSON.stringify(o).replaceAll('"', '')}`); if (pilotos && has('detalhe')) console.log('        ' + pilotos); for (const b of bad) console.log(`        ✗ ${b.name}${b.info ? ': ' + b.info : ''}`); if (r.err) console.log('        ' + r.err); }
  console.log(`${fail ? fail + ' falhas' : 'tudo certo'} em ${((Date.now() - t0) / 1000).toFixed(1)} s`); process.exit(fail ? 1 : 0);
}
