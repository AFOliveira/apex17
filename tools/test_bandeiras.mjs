#!/usr/bin/env node
// Bandeiras em Node, sem gráfica: quantas vezes aparece cada uma em corridas de 3 voltas, e se fazem o que devem.
//   node tools/test_bandeiras.mjs [vsc|teimoso|parado|azul|azulAuto|desligado|sc|vermelha|contagem] [--pista cabo] [--sementes 1,2,3]      (sem parte: todas)
import { getPriority, setPriority } from 'node:os';
import { getTrack } from '../src/core/track.js';
import { RaceSim } from '../src/sim/index.js';
import { cornerSpeed, brakeDecel, steerFor } from '../src/sim/vehicle.js';

if (getPriority() < 15) setPriority(0, 15);
const A = process.argv.slice(2), iP = A.indexOf('--pista'), PISTA = iP < 0 ? undefined : A[iP + 1], parte = A.find((a, i) => !a.startsWith('--') && !A[i - 1]?.startsWith('--')), i0 = A.indexOf('--sementes'), SEM = (i0 < 0 ? '1,2,3' : A[i0 + 1]).split(',').map(Number), DT = 1 / 60, f1 = (x) => +x.toFixed(1), track = getTrack(PISTA);
let falhas = 0; const ok = (nome, sim, info = '') => { if (!sim) falhas++; console.log(`  ${sim ? 'ok  ' : 'FALHA'} ${nome}${info !== '' ? ': ' + info : ''}`); };

/** Maior tempo seguido que o carro i segura, a menos de 25 m, o mesmo carro que lhe dá uma volta de avanço. */
const segura = (i) => { const o = { max: 0, de: -1, t: 0 }; o.passo = (sim) => { const de = i() < 0 ? -1 : sim.bandeiras.azulDe[i()]; if (de < 0 || track.deltaS(sim.cars[i()].s, sim.cars[de].s) > 25) o.t = 0; else { o.t = de === o.de ? o.t + DT : 0; o.max = Math.max(o.max, o.t); } o.de = de; }; return o; };
/** Condutor com teclado: segue a linha com alguma falta de jeito. obedece = abranda com as bandeiras. */
function condutor(jeito, obedece = true) {
  return (c, t, sim) => {
    const v = Math.max(3, c.speed), L = 7 + v * 0.36, o = track.toWorld(c.s + L, track.at(track.raceD, c.s + L)); let e = Math.atan2(o.x - c.pos.x, o.z - c.pos.z) - c.heading; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI;
    let lim = 96; for (let q = 0; q < 240; q += 6) { const vc = cornerSpeed(Math.abs(track.at(track.raceK, c.s + q)), 0) * jeito, a = brakeDecel(v) * 0.6 * jeito; lim = Math.min(lim, Math.sqrt(vc * vc + 2 * a * Math.max(0, q - 10))); }
    for (const x of sim.cars) { const r = track.deltaS(x.s, c.s); if (x !== c && r > 0 && r < 8 + v * 0.35 && Math.abs(x.d - c.d) < 2.4) lim = Math.min(lim, Math.max(2, x.speed + (r - 8) * 0.8)); }
    if (obedece && sim.bandeiras.fator(c.id) < 1) lim = Math.min(lim, track.at(sim.lines.Vref, c.s) * sim.bandeiras.fator(c.id));
    return { throttle: v < lim ? Math.min(1, 0.75 + jeito * 0.25) : 0, brake: v > lim + 1 ? Math.min(1, (v - lim) / 5) : 0, steer: steerFor((2 * Math.sin(e)) / L, v), boost: false };
  };
}
const doido = (c, t) => ({ throttle: 1, brake: 0, steer: Math.sin(t * 0.7 + Math.sin(t * 0.31) * 3) * 0.6, boost: true });
const fundo = () => ({ throttle: 1, brake: 0, steer: 0, boost: false });
/** Conduz bem quase sempre, mas de vez em quando segue em frente a fundo durante 2 s, como uma criança distraída. */
const distraido = (fase) => { const b = condutor(0.85, false); return (c, t, sim) => ((t + fase) % 23 < 2 && t > 20 ? { ...b(c, t, sim), throttle: 1, brake: 0 } : b(c, t, sim)); };

function corre({ players = [], bots = [], difficulty = 'medio', seed = 1, laps = 3, max = 600, cada, ...resto }) {
  const sim = new RaceSim({ track, laps, difficulty, players, seed, ...resto }), n = sim.cars.length, ev = [], m = { ev, sim, amarela: new Float64Array(n), amarelaMax: new Float64Array(n), lento: new Float64Array(n), lentoMax: new Float64Array(n), viu: {}, batidas: 0, fim: false };
  sim.update(0); sim.startLights(); while (!m.fim && sim.raceTime < max) {
    bots.forEach((b, p) => sim.setInput(p, sim.phase === 'race' || sim.phase === 'finished' ? b(sim.cars[p], sim.raceTime, sim) : { throttle: 0, brake: 1, steer: 0, boost: false })); sim.update(DT); if (cada) cada(sim, m);
    for (const e of sim.drainEvents()) { ev.push({ t: sim.raceTime, ...e }); if (e.type === 'raceOver') m.fim = true; if (e.type === 'flag' && e.flag) (m.viu[e.flag] ||= []).push(e.car); if (e.type === 'collision' && e.intensity > 0.2 && (sim.bandeiras.vsc || sim.bandeiras.scOn)) m.batidas++; }
    for (const c of sim.cars) { // tempo seguido com amarela, e tempo seguido quase parado atrás dela
      const i = c.id, am = c.flag === 3, auto = sim.drivers[i].active && !sim.info[i].perigo && c.pit < 2; m.amarela[i] = am ? m.amarela[i] + DT : 0; if (auto) m.amarelaMax[i] = Math.max(m.amarelaMax[i], m.amarela[i]);
      m.lento[i] = am && auto && c.speed < 0.35 * track.at(sim.lines.Vref, c.s) ? m.lento[i] + DT : 0; m.lentoMax[i] = Math.max(m.lentoMax[i], m.lento[i]);
    }
  }
  return m;
}
const conta = (m, f) => m.ev.filter(f).length, vscs = (m) => m.ev.filter((e) => e.type === 'vsc' && e.phase === 'deployed');

function contagem() {
  const J = (help, i) => ({ teamIndex: i, name: 'J' + (i + 1), help });
  const casos = [
    ['só automáticos, difícil', { difficulty: 'dificil' }], ['só automáticos, médio', {}], ['só automáticos, fácil', { difficulty: 'facil' }],
    ['dois jogadores certinhos', { players: [J('nao', 0), J('linha', 1)], bots: [condutor(0.92), condutor(0.8)] }],
    ['dois distraídos', { players: [J('nao', 0), J('linha', 1)], bots: [distraido(0), distraido(11)] }],
    ['um lento, um com ajuda total', { players: [J('linha', 0), J('w', 1)], bots: [condutor(0.55), fundo], difficulty: 'facil' }],
    ['um doido, um certinho', { players: [J('nao', 0), J('nao', 1)], bots: [doido, condutor(0.88)], difficulty: 'facil' }],
  ];
  const linhas = [], N = SEM.length; let preso = 0, falta = 0, maisV = 0, maisS = 0;
  for (const [nome, o] of casos) {
    const T = { perigos: 0, amarela: 0, azul: 0, sc: 0, verm: 0, vsc: 0, xadrez: 0, destruídos: 0, ignJog: 0, ignAuto: 0, amMax: 0, lentoMax: 0, batVSC: 0, voltaMed: 0 }, porque = {};
    for (const seed of SEM) {
      const m = corre({ ...o, seed }), J = (o.players || []).length; T.perigos += conta(m, (e) => e.type === 'yellow' && e.on); T.amarela += (m.viu.yellow || []).length; T.azul += (m.viu.blue || []).length; T.xadrez += new Set(m.viu.chequered || []).size; T.vsc += vscs(m).length; const nsc = conta(m, (e) => e.type === 'safetyCar' && e.phase === 'deployed'), nv = conta(m, (e) => e.type === 'redFlag' && e.phase === 'out'); T.sc += nsc; T.verm += nv; maisS = Math.max(maisS, nsc, nv); T.destruídos += conta(m, (e) => e.type === 'wreck'); T.batVSC += m.batidas;
      for (const e of m.ev) if (e.type === 'flagIgnored') { e.car < J ? T.ignJog++ : T.ignAuto++; const k = `${e.car < J ? 'jog' : 'auto'} ${e.flag}/${e.why}`; porque[k] = (porque[k] || 0) + 1; }
      T.amMax = Math.max(T.amMax, ...m.amarelaMax); T.lentoMax = Math.max(T.lentoMax, ...m.lentoMax); preso = Math.max(preso, ...m.lentoMax); if (!m.fim) falta++; maisV = Math.max(maisV, vscs(m).length);
    }
    linhas.push({ corridas: nome, 'perigos': f1(T.perigos / N), 'carros c/ amarela': f1(T.amarela / N), SC: f1(T.sc / N), VSC: f1(T.vsc / N), vermelha: f1(T.verm / N), azul: f1(T.azul / N), xadrez: f1(T.xadrez / N), destruídos: f1(T.destruídos / N), 'amarela seguida máx s': f1(T.amMax), 'quase parado máx s': f1(T.lentoMax), 'toques em SC/VSC': f1(T.batVSC / N), ignoradas: Object.entries(porque).map(([k, v]) => `${k} ${v}`).join(', ') || '-' });
  }
  console.log(`Média por corrida de 3 voltas, ${N} sementes por linha`); console.table(linhas);
  ok('todas as corridas acabam', falta === 0, falta); ok('nunca mais do que um de cada (SC, VSC, vermelha) por corrida', maisV <= 1 && maisS <= 1); ok('nenhum automático fica preso atrás de uma amarela (menos de 5 s quase parado)', preso < 5, f1(preso) + ' s');
}

const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
function vsc() { // dois carros destruídos no meio da pista: o primeiro traz o safety car, o segundo (aos 125 s) o VSC
  console.log('Carro destruído a meio da reta, com um jogador de ajuda total e outro que obedece'); const raz = [], jog = [[], []]; let quem = [], T0 = 0, pos0 = null, trocas = 0;
  const m = corre({ seed: 3, players: [{ teamIndex: 0, name: 'Total', help: 'w' }, { teamIndex: 1, name: 'Obedece', help: 'nao' }], bots: [fundo, condutor(0.9)], cada: (sim) => {
    const B = sim.bandeiras; if (quem.length < 2 && sim.raceTime > (quem.length ? 125 : 40)) { const c = sim.cars.find((c, i) => i > 1 && c.pit === 0 && c.position > 2 && !c.broken && Math.abs(c.d) < 5 && Math.abs(track.at(track.curvature, c.s)) < 0.002); if (c) { quem.push(c.id); sim.danos.wreck(c.id, 0); } }
    if (B.vsc && B.vscT > 4.5) for (const c of sim.cars) { if (c.pit > 1 || c.wreckT > 0 || quem.includes(c.id) || c.finished) continue; const r = c.speed / track.at(sim.lines.Vref, c.s); (c.id < 2 ? jog[c.id] : raz).push(r); }
  } });
  const v = vscs(m), fim = m.ev.find((e) => e.type === 'vsc' && e.phase === 'green'); const sc = m.ev.filter((e) => e.type === 'safetyCar' && e.phase === 'deployed'); ok('primeiro acidente: safety car; segundo: VSC', sc.length === 1 && v.length === 1 && v[0].t > sc[0].t && quem.length === 2, `${sc.length} SC, ${v.length} VSC, ${quem.length} acidentes`); if (!v.length) return; ok('dura 8 a 12 s', fim && fim.t - v[0].t > 7.9 && fim.t - v[0].t < 12.1, fim && f1(fim.t - v[0].t));
  ok('contagem: aviso 3 s antes', m.ev.some((e) => e.type === 'vsc' && e.phase === 'ending' && Math.abs(fim.t - e.t - 3) < 0.05)); ok('automáticos a cerca de 60%', med(raz) > 0.45 && med(raz) < 0.66, `mediana ${med(raz).toFixed(2)}, máx ${Math.max(...raz).toFixed(2)}`);
  ok('ajuda total reduz sozinha', med(jog[0]) < 0.68, med(jog[0]).toFixed(2)); ok('quem obedece não é apontado', !m.ev.some((e) => e.type === 'flagIgnored' && e.car < 2), m.ev.filter((e) => e.type === 'flagIgnored' && e.car < 2).map((e) => `${f1(e.t)} ${e.flag}/${e.why}`).join());
  ok('automáticos não ultrapassam com bandeira', !m.ev.some((e) => e.type === 'flagIgnored' && e.car > 1), m.ev.filter((e) => e.type === 'flagIgnored' && e.car > 1).map((e) => `${f1(e.t)} ${e.car}>${e.other} ${e.flag}`).join()); ok('o segundo acidente dá amarela', m.ev.some((e) => e.type === 'yellow' && e.on && e.car === quem[1]));
  ok('ninguém se toca durante o VSC', m.batidas === 0, m.batidas); ok('verde depois do VSC', (m.viu.green || []).length >= 14, (m.viu.green || []).length);
}
function teimoso() { // jogador que parte em primeiro e não abranda com o safety car à frente
  console.log('Jogador que ignora o safety car'); const tem = []; let perto = 1e9; const m = corre({ seed: 5, difficulty: 'facil', grid: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], players: [{ teamIndex: 0, name: 'Teimoso', help: 'nao' }], bots: [condutor(0.95, false)], cada: (sim) => { if (!tem.length && sim.raceTime > 50) destroi(sim, tem); if (sim.sc.on) perto = Math.min(perto, Math.abs(track.deltaS(sim.sc.s, sim.cars[0].s))); } });
  const n = m.ev.filter((e) => e.type === 'safetyCar' && e.phase === 'deployed').length, ig = m.ev.filter((e) => e.type === 'flagIgnored' && e.car === 0 && e.flag === 'sc'), k = (w) => ig.filter((e) => e.why === w).length; ok('é apontado, e uma vez por motivo', ig.length >= 1 && k('speed') <= 1 && k('pass') <= 1, `${n} SC; ` + ig.map((e) => `${f1(e.t)} ${e.why}`).join(', ') + `; chegou a ${f1(perto)} m`); ok('nenhum automático é apontado', !m.ev.some((e) => e.type === 'flagIgnored' && e.car)); ok('toques com força durante o safety car', m.batidas === 0, m.batidas);
}
/** Sem regras, com um só adversário, em treino e em quali: nunca há safety car, VSC nem vermelha. */
function desligado() {
  console.log('Sem neutralizações quando não deve haver'); const P = [{ teamIndex: 0, name: 'A' }, { teamIndex: 1, name: 'B' }]; for (const [nome, o, so] of [['regras desligadas', { regras: false }, ['green', 'yellow']], ['treino', { session: 'treino' }, ['green', 'yellow']], ['quali', { session: 'quali' }, ['chequered']], ['sozinhos', { difficulty: 'nenhum' }, ['green', 'yellow', 'blue', 'chequered']]]) {
    const tem = [], m = corre({ seed: 2, players: P, bots: [condutor(0.85), condutor(0.8)], max: 150, ...o, cada: (sim) => { if (sim.raceTime > 40 + tem.length * 4 && tem.length < 3) { const c = sim.cars.find((c) => !tem.includes(c.id) && c.pit === 0 && !c.broken); if (c) { tem.push(c.id); sim.danos.wreck(c.id, 0); } } } }); const v = Object.keys(m.viu); ok(nome, !m.ev.some((e) => e.type === 'safetyCar' || e.type === 'vsc' || e.type === 'redFlag') && v.every((x) => so.includes(x)), `${tem.length} acidentes, bandeiras: ${v.join(' ') || 'nenhuma'}`);
  }
}
function parado() { // jogador parado a meio da reta durante o resto da corrida
  console.log('Jogador parado no meio da pista'); const b = condutor(0.8), m = corre({ seed: 5, players: [{ teamIndex: 1, name: 'Parado', help: 'nao' }], max: 420, bots: [(c, t, sim) => (c.progress > 2500 ? { throttle: 0, brake: c.speed > 1.5 ? 1 : 0.25, steer: 0, boost: false } : b(c, t, sim))] });
  ok('há amarela e ninguém fica preso', m.viu.yellow?.length > 10 && Math.max(...m.lentoMax) < 5, `${m.viu.yellow?.length} vezes, quase parado ${f1(Math.max(...m.lentoMax))} s, amarela seguida ${f1(Math.max(...m.amarelaMax))} s`); ok('os automáticos acabam a corrida', m.sim.cars.slice(1).every((c) => c.finished)); const ig = m.ev.filter((e) => e.type === 'flagIgnored' && e.car); ok('sem ultrapassagens de automáticos com amarela', ig.length === 0, ig.map((e) => `${f1(e.t)} ${e.car}>${e.other} ${e.why}`).join()); ok('sem VSC (não houve acidente)', vscs(m).length === 0);
}
function azul() { // jogador muito lento em 5 voltas: levam-lhe volta de avanço
  console.log('Azul: jogador muito lento'); const S = segura(() => 0), m = corre({ cada: S.passo, seed: 7, laps: 5, difficulty: 'dificil', players: [{ teamIndex: 1, name: 'Lento', help: 'nao' }], bots: [condutor(0.42)], max: 700 }), az = m.ev.filter((e) => e.type === 'flag' && e.flag === 'blue'), dur = az.map((a) => (m.ev.find((e) => e.type === 'flag' && e.car === a.car && e.t > a.t)?.t ?? a.t) - a.t);
  ok('vê a azul', az.some((e) => e.car === 0), `${az.length} vezes, a mais longa ${f1(Math.max(0, ...dur))} s`); ok('só a vê quem leva a volta', az.every((e) => e.car === 0), az.filter((e) => e.car).length); ok('não é apontado se o passam logo', !m.ev.some((e) => e.type === 'flagIgnored' && e.flag === 'blue'), `o mesmo carro colado atrás no máximo ${f1(S.max)} s`);
}
function azulAuto() { // automático atrasado: outro com uma volta de avanço passa por ele
  console.log('Azul: automático atrasado uma volta'); let feito = -1; const S = segura(() => feito), m = corre({ seed: 4, laps: 6, difficulty: 'medio', max: 900, cada: (sim) => { S.passo(sim); if (feito < 0 && sim.raceTime > 100) { feito = sim.order[9]; const q = sim.control.data[feito]; q.progress -= track.length; q.lapsDone = Math.max(0, q.lapsDone - 1); sim.cars[feito].progress = q.progress; sim.cars[feito].lap = Math.max(1, sim.cars[feito].lap - 1); sim.drivers[feito].basePace = 0.8; } } }), az = m.ev.filter((e) => e.type === 'flag' && e.flag === 'blue' && e.car === feito), dur = az.map((a) => (m.ev.find((e) => e.type === 'flag' && e.car === a.car && e.t > a.t)?.t ?? a.t) - a.t);
  ok('o automático vê a azul', az.length > 0, `${az.length} vezes, a mais longa ${f1(Math.max(0, ...dur))} s`); ok('deixa passar depressa (o mesmo carro menos de 6 s colado atrás)', S.max < 6, f1(S.max) + ' s'); ok('sem flagIgnored de azul', !m.ev.some((e) => e.type === 'flagIgnored' && e.flag === 'blue'));
}

const destroi = (sim, tem) => { const c = sim.cars.find((c, i) => i > 1 && !tem.includes(c.id) && c.pit === 0 && c.position > 2 && !c.broken && !c.finished && Math.abs(c.d) < track.at(track.halfWidth, c.s) - 1.5); if (c) { tem.push(c.id); sim.danos.wreck(c.id, 0); } };
/** Safety car: um acidente, um jogador que obedece e outro com ajuda total. */
function sc() {
  for (const seed of SEM) {
    console.log(`Safety car em ${track.id || PISTA || 'cabo'}, semente ${seed}`); const quem = [], D = { min: 1e9, sc: 1e9, vmax: 0, some: 0, salto: 0, lider: 0, dentro: 0, fila0: 0, fila1: 0, toques: [], ordem0: null, ordem1: null, luzes: 0, apos: 0, graves: 0 }; let ant = null, livre = 0; const passou = new Set(); const espalha = (sim) => { const S = sim.sc.s, p = sim.cars.filter((c) => !c.wreckT && c.pit === 0 && !c.finished && !(c.broken & 15) && passou.has(c.id) && track.deltaS(S, c.s) > 0).map((c) => track.deltaS(S, c.s)).sort((a, b) => a - b); let g = 0; for (let k = 1; k < p.length; k++) g = Math.max(g, p[k] - p[k - 1]); return g; };
    const m = corre({ seed, players: [{ teamIndex: 0, name: 'Total', help: 'w' }, { teamIndex: 1, name: 'Obedece', help: 'nao' }], bots: [fundo, condutor(0.88)], cada: (sim) => {
      const B = sim.bandeiras, S = sim.sc; if (!quem.length && sim.raceTime > 45) destroi(sim, quem);
      if (S.on) { const p = [S.x, S.z]; if (ant) D.salto = Math.max(D.salto, Math.hypot(p[0] - ant[0], p[1] - ant[1]) - S.speed * DT); ant = p; D.vmax = Math.max(D.vmax, S.speed); if (!Number.isFinite(S.x + S.y + S.z + S.heading)) D.salto = NaN; if (S.phase !== 'entra') for (const c of sim.cars) D.sc = Math.min(D.sc, Math.hypot(c.pos.x - S.x, c.pos.z - S.z)); if (S.luzes) D.luzes += DT; if (!B.scOn) D.apos += DT; }
      const corridos = sim.order.filter((i) => !sim.cars[i].wreckT && sim.cars[i].pit === 0 && !sim.cars[i].broken); if (B.scOn && B.scT > 1 && !passou.size) for (const c of sim.cars) if (track.deltaS(c.s, sim.cars[quem[0]].s) > 5 && track.deltaS(c.s, sim.cars[quem[0]].s) < 600) passou.add(c.id); if (B.scOn && B.scT > 2 && !D.ordem0) { D.ordem0 = corridos; D.fila0 = espalha(sim); } if (B.scOn) { D.ordem1 = corridos; if (!B.scFim) D.fila1 = espalha(sim); livre = sim.raceTime; }
      for (const e of sim.events) if (e.type === 'collision' && e.intensity > 0.12 && (B.scOn || sim.raceTime - livre < 10) && quem.length) D.toques.push(`${f1(sim.raceTime)}s ${e.a}-${e.b} ${e.intensity.toFixed(2)}${B.scOn ? '' : ' após a verde'}`), D.graves += e.a !== 1 && e.b !== 1 ? 1 : 0;
    } });
    const E = (p) => m.ev.find((e) => e.type === 'safetyCar' && e.phase === p), a = E('deployed'), z = E('green'), f = E('ending'); ok('sai, avisa e há verde', a && z && f); if (!z) continue; ok('15 a 20 s ao todo', z.t - a.t >= 14.9 && z.t - a.t <= 20.1, f1(z.t - a.t)); ok('luzes apagam 4 s antes da verde', Math.abs(z.t - f.t - 4) < 0.1 && Math.abs(D.luzes - (f.t - a.t)) < 0.2);
    ok('ninguém se chega ao safety car', D.sc > 7, `${f1(D.sc)} m`); ok('move-se sem saltos', D.salto < 0.5, D.salto.toFixed(2) + ' m'); ok('desaparece depois da verde', !m.sim.sc.on && D.apos < 14, f1(D.apos) + ' s'); const o1 = D.ordem1.filter((i) => D.ordem0.includes(i)), o0 = D.ordem0.filter((i) => o1.includes(i)); ok('ordem mantida', o0.join() === o1.join(), `${o0.join(' ')} / ${o1.join(' ')}`);
    ok('quem já passou o acidente fica a menos de 10 carros (55 m) do da frente, como na regra', D.fila1 < 55, `maior distância de ${D.fila0 | 0} m para ${D.fila1 | 0} m`); ok('automáticos sem toques durante e nos 10 s seguintes (1 = condutor simulado, não conta)', D.graves === 0, D.toques.join(', ')); const ig = m.ev.filter((e) => e.type === 'flagIgnored' && e.flag === 'sc'); ok('ninguém apontado', ig.length === 0, ig.map((e) => `${f1(e.t)} ${e.car} ${e.why} ${e.other}`).join(', ')); ok('a corrida acaba', m.fim);
  }
}
/** Bandeira vermelha: três carros destruídos em 10 s, a meio da segunda volta. */
function vermelha() {
  for (const seed of SEM) {
    console.log(`Vermelha em ${track.id || PISTA || 'cabo'}, semente ${seed}`); const quem = []; let antes = null, depois = null, t0 = 0, relogio = 0, luzes = 0, tr = 0, toques = [], graves = 0;
    const m = corre({ seed, players: [{ teamIndex: 0, name: 'Total', help: 'w' }, { teamIndex: 1, name: 'Obedece', help: 'nao' }], bots: [fundo, condutor(0.88)], max: 900, cada: (sim) => {
      relogio += DT; const lider = sim.cars[sim.order[0]]; if (!t0 && lider.progress > track.length * 1.45) t0 = sim.raceTime; if (t0 && quem.length < 3 && sim.raceTime > t0 + quem.length * 5) destroi(sim, quem); if (tr && sim.phase === 'race' && sim.raceTime < sim.relogio + 12) for (const e of sim.events) if (e.type === 'collision' && e.intensity > 0.2) toques.push(`${e.a}-${e.b} ${e.intensity.toFixed(2)}`), graves += e.a !== 1 && e.b !== 1 ? 1 : 0;
      for (const e of sim.events) { if (e.type === 'redFlag') { if (e.phase === 'out') tr = relogio; if (e.phase === 'grid') { depois = { ordem: sim.order.slice(), feitas: sim.control.data.map((q) => q.lapsDone), melhor: sim.cars.map((c) => c.bestLap), s: sim.cars.map((c) => c.s), t: sim.raceTime, broken: sim.cars.reduce((a, c) => a + c.broken, 0) }; } } if (e.type === 'light' && e.n === 1 && tr && !luzes) luzes = relogio - tr; }
      if (!depois) antes = { ordem: sim.order.slice(), feitas: sim.control.data.map((q) => q.lapsDone), melhor: sim.cars.map((c) => c.bestLap), t: sim.raceTime };
    } });
    const R = m.ev.filter((e) => e.type === 'redFlag').map((e) => e.phase); ok('out, grid, restart, uma vez', R.join() === 'out,grid,restart', R.join()); if (!depois) continue; ok('menos de 12 s até às luzes', luzes > 0 && luzes < 12, f1(luzes) + ' s'); ok('grelha pela ordem que tinham', antes.ordem.join() === depois.ordem.join() && depois.ordem.every((id, k) => Math.abs(track.deltaS(depois.s[id], track.gridSlot(k).s)) < 0.5), depois.ordem.join(' ')); ok('voltas e melhores tempos guardados', antes.feitas.join() === depois.feitas.join() && antes.melhor.join() === depois.melhor.join(), depois.feitas.join(' ')); ok('carros reparados', depois.broken === 0);
    const r = m.sim.results(); const fin = r.filter((x) => !x.estimated); ok('a corrida acaba e quem corta a meta fez 3 voltas', m.fim && fin.length >= 2 && fin.every((x) => x.laps === 3 && x.lapTimes.length === 3), r.map((x) => `${x.id}:${x.lapTimes.length}`).join(' ')); ok('voltas somam o tempo final', fin.every((x) => Math.abs(x.lapTimes.reduce((a, b) => a + b, 0) - (x.time - (x.pen || 0))) < 1e-6)); ok('relógio não anda para trás', m.ev.every((e, i) => !i || e.t >= m.ev[i - 1].t - 1e-9)); ok('sem penalização de falsa partida', !m.ev.some((e) => e.type === 'penalty' && e.why === 'partida')); ok('nova partida sem toques fortes entre automáticos', graves === 0, toques.join(', '));
  }
}
const PARTES = { vsc, teimoso, parado, azul, azulAuto, desligado, sc, vermelha, contagem }; for (const p in PARTES) if (!parte || p === parte) PARTES[p]();
console.log(falhas ? `${falhas} falhas` : 'tudo certo'); process.exit(falhas ? 1 : 0);
