// Corrida partilhada: liga a simulação deste aparelho às dos outros.
//   Cada carro é calculado num só sítio: o de quem o conduz. Os do computador, e os de quem está ausente, ficam com o "mestre" (escolhido pela sala).
//   Os carros dos outros são fantoches: o último estado recebido é levado até agora (velocidade, aceleração e rotação), e as diferenças desfazem-se em
//   décimos de segundo. Assim todos veem os carros onde eles estão neste instante, e não onde estavam quando a mensagem partiu.
//   Voltas e tempos vêm certos ao milésimo de quem conduz; bandeiras, safety car e nova grelha são decididos pelo mestre.
import { PIT } from '../core/carState.js';
import { TEAMS, DIFFICULTY, GAME } from '../core/config.js';
import { PILOTS, makeRng } from '../sim/ai.js';
import { escreve, le, novoCarro } from './pacote.js';

const RITMO = 45, PRESSA = 24, PREVE = 0.35, SOME = 3, SALTO = 12, TAU = 0.1, IMPULSO = 0.18; // ms entre pacotes (e depois de um toque); s a prever com a aceleração, até desistir; m a partir dos quais salta; s para desfazer diferenças e empurrões
const PASSA = new Set(['wall', 'puncture', 'wing', 'wreck', 'newCar', 'penalty', 'pitStop']), IDS = ['car', 'a', 'b', 'other']; // o que os outros também devem ver e ouvir
const conta = (x) => (typeof x === 'number' && !Number.isInteger(x) ? Math.round(x * 1000) / 1000 : x);

/** Grelha igual em todos os aparelhos: amigos seguidos, a meio, por sorteio; os mais rápidos do computador à frente. Devolve teamIndex por ordem de partida. */
export function grelha(partida) {
  const rng = makeRng(partida.seed), gente = partida.lista.map((p) => p.eq), livres = DIFFICULTY[partida.def.difficulty]?.sozinho ? [] : TEAMS.map((_, i) => i).filter((i) => !gente.includes(i)).sort((a, b) => PILOTS[b].ritmo - PILOTS[a].ritmo || a - b);
  for (let i = gente.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [gente[i], gente[j]] = [gente[j], gente[i]]; } const n = gente.length + livres.length, antes = livres.length ? Math.min(livres.length, Math.max(0, Math.min(6, GAME.cars - gente.length))) : 0;
  return [...livres.slice(0, antes), ...gente, ...livres.slice(antes)].slice(0, n);
}

export class Ponte {
  /** sala: ligação; partida: a que a sala mandou ({ n, seed, hold, t0, def, lista }). aoPartir(): a hora da partida ficou marcada. */
  constructor(sala, partida, { aoPartir, aoMudar } = {}) {
    Object.assign(this, { sala, partida, aoPartir, aoMudar }); this.sim = null; this.f = []; this.aqui = false; this.pronta = false; this.mestre = false; this.epoca = 0; this.t0 = 0; this.hold = partida.hold; this.mandei = 0; this.pressa = false; this.recebidos = 0;
    this.larga = sala.ouve({ muda: (e) => this.#muda(e), pacote: (id, b) => this.#pacote(id, b), evento: (id, e) => { try { this.#evento(id, e); } catch (x) { console.warn('mensagem da sala', x); } } });
  }
  dispose() { this.larga(); clearTimeout(this.volto); this.sim = null; }
  agora() { return this.sala.agora(); }

  // ---------- quem conduz o quê ----------
  /** Chamado pela simulação ao nascer. */
  liga(sim) {
    this.sim = sim; this.id = new Int8Array(TEAMS.length).fill(-1); sim.cars.forEach((c, i) => { this.id[c.teamIndex] = i; this.f[i] = { ...novoCarro(), tem: false, novo: false, ox: 0, oz: 0, oh: 0, wx: 0, wz: 0, s: 0, d: 0, u: 0, tarde: false }; });
    sim.onEvent = (e) => this.#sai(e); this.#hora(this.partida.t0); this.donos();
  }
  /** O jogo acabou de carregar: entra na grelha ou, se a corrida já vai a andar, recebe primeiro o estado dela. */
  pronto() { this.pronta = true; if (!this.t0 || this.agora() < this.t0) { this.aqui = true; this.sala.envia({ t: 'pronto', n: this.partida.n }); this.donos(); } else this.volta(); }
  /** A página ficou escondida: o computador conduz até voltar. */
  sai() { this.entrar = false; clearTimeout(this.volto); if (!this.aqui) return; this.aqui = false; this.sala.envia({ t: 'pista', on: false }); this.donos(); }
  volta() { if (this.aqui || !this.pronta) return; clearTimeout(this.volto); this.sala.evento({ k: 'pede' }); this.volto = setTimeout(() => this.#entra(), 1500); }
  #entra() { clearTimeout(this.volto); this.entrar = false; if (this.aqui) return; this.aqui = true; this.sala.envia({ t: 'pronto', n: this.partida.n }); this.sala.envia({ t: 'pista', on: true }); this.donos(); }
  /** Hora das luzes. Quem chega com a corrida a andar já a encontra marcada. */
  #hora(t0) { if (!t0 || this.t0 || !this.sim) return; this.t0 = this.sim.t0 = t0; this.aoPartir?.(t0); }
  #muda(e) {
    const p = e.partida; if (!p || p.n !== this.partida.n) return; this.partida = p; this.#hora(p.t0);
    if (this.aqui && this.pronta && this.sala.membro && !this.sala.membro.pista) { this.sala.envia({ t: 'pronto', n: p.n }); this.sala.envia({ t: 'pista', on: true }); } // a ligação caiu e voltou: retoma o carro
    this.donos(); this.aoMudar?.(e);
  }
  donos() {
    const { sim, sala } = this, e = sala.estado; if (!sim || !e) return; const eu = sala.eu; this.mestre = this.aqui && e.mestre === eu; sim.bandeiras.mestre = this.mestre;
    sim.cars.forEach((c, i) => {
      const p = this.partida.lista.find((q) => q.eq === c.teamIndex), m = p?.m ? sala.de(p.m) : null, meu = p && p.m === eu ? this.aqui : this.mestre && !m?.pista; if (i < sim.humans) sim.saiu[i] = m?.ligado ? 0 : 1;
      if (meu) sim.assume(i); else if (sim.meu[i]) { this.#doCarro(i); sim.larga(i, this.f[i]); }
    });
  }
  /** O carro deixa de ser meu: continua a andar a partir de onde está até chegar o primeiro pacote de quem ficou com ele. */
  #doCarro(i) { const v = this.sim.vehicles[i], c = this.sim.cars[i], f = this.f[i]; Object.assign(f, { tem: this.sim.phase !== 'grid', novo: false, tarde: false, t: this.agora(), x: v.x, z: v.z, h: v.heading, vx: v.vx, vz: v.vz, r: v.yawRate, al: v.ax, at: v.ay, delta: v.delta, thr: c.throttle, brk: c.brake, sf: 0, sr: 0, prog: c.progress, gear: v.gear, bat: c.battery, drs: c.drsOpen, boost: false, ghost: v.ghost, marcha: v.rev, ox: 0, oz: 0, oh: 0, wx: 0, wz: 0 }); }
  pousa(i) { Object.assign(this.f[i], { tem: false, novo: false, tarde: false, ox: 0, oz: 0, oh: 0, wx: 0, wz: 0 }); }

  // ---------- mandar ----------
  /** Uma vez por imagem, depois da simulação. */
  passo() {
    const { sim } = this; if (!sim) return; if (this.entrar && sim.phase !== 'grid' && this.f.every((f) => f.tem && !f.novo)) this.#entra(); if (!this.aqui) return; const t = this.agora(), falta = t - this.mandei; if (falta < (sim.phase === 'grid' ? 1000 : this.pressa ? PRESSA : RITMO)) return; this.mandei = t; this.pressa = false;
    const l = []; for (let i = 0; i < sim.cars.length; i++) if (sim.meu[i]) l.push({ c: sim.cars[i], v: sim.vehicles[i] }); if (l.length) this.sala.pacote(escreve(this.epoca, t - sim.acc * 1000, l, this.mestre && sim.sc.on ? sim.sc : null));
  }
  #sai(e) {
    const { sim } = this, meu = (i) => i >= 0 && sim.meu[i], q = (i) => sim.cars[i]?.teamIndex ?? -1; if (this.calado) return;
    if (e.type === 'sector') { if (meu(e.car)) this.sala.evento({ k: 'm', q: q(e.car), n: e.n, tm: Math.round(e.tm * 1e5) / 1e5, s: e.suja ? 1 : 0 }); return; }
    if (e.type === 'collision') { if (meu(e.a) !== meu(e.b)) this.pressa = true; else this.#manda(e); return; } // entre um carro meu e um de outro, cada lado vê o seu
    if (PASSA.has(e.type)) { if (meu(e.car) && !(e.type === 'wall' && e.intensity < 0.12)) this.#manda(e); return; }
    if (!this.mestre) return;
    if (e.type === 'vsc' && e.phase === 'deployed') this.sala.evento({ k: 'b', o: 'vsc', q: q(e.car), time: e.time });
    else if (e.type === 'safetyCar' && e.phase === 'deployed') this.sala.evento({ k: 'b', o: 'sc', q: q(e.car), s: sim.sc.s, lado: sim.sc.lado });
    else if (e.type === 'safetyCar' && e.phase === 'ending') this.sala.evento({ k: 'b', o: 'scfim', q: q(e.car) });
    else if (e.type === 'redFlag' && e.phase === 'out') this.sala.evento({ k: 'b', o: 'vermelha' });
  }
  #manda(e) { const o = {}; for (const k in e) o[k] = IDS.includes(k) ? (e[k] >= 0 ? this.sim.cars[e[k]].teamIndex : -1) : conta(e[k]); this.sala.evento({ k: 'e', e: o }); }
  /** Bandeira vermelha: o mestre diz a todos a grelha nova e a hora das luzes. */
  novaGrelha(ordem, voltas, relogio, espera) {
    this.epoca = (this.epoca + 1) % 256; this.t0 = this.agora() + espera * 1000; this.hold = 0.8 + Math.random() * 1.7; Object.assign(this.sim, { t0: this.t0, hold: this.hold });
    this.sala.evento({ k: 'g', ep: this.epoca, ordem: ordem.map((i) => this.sim.cars[i].teamIndex), voltas, relogio, t0: this.t0, hold: this.hold });
  }

  // ---------- receber ----------
  #pacote(id, b) {
    const { sim } = this; if (!sim) return; const e = this.sala.estado, dono = (eq) => { const p = this.partida.lista.find((x) => x.eq === eq), m = p?.m ? this.sala.de(p.m) : null; return m?.pista ? m.id : e.mestre; }, visto = [];
    const p = le(b, (eq, p) => { const i = this.id[eq] ?? -1; if (i < 0 || sim.meu[i] || p.epoca !== this.epoca || dono(eq) !== id || (this.f[i].tem && p.t <= this.f[i].t)) return null; visto.push(i); return this.f[i]; });
    if (!p) return; this.recebidos++; for (const i of visto) { this.f[i].tem = this.f[i].novo = true; this.#aplica(i); }
    if (p.sc && sim.sc.on && id === e.mestre) { const t = sim.track, ds = t.deltaS(p.sc.s + (p.sc.v * (this.agora() - p.t)) / 1000, sim.sc.s), k = Math.abs(ds) > 30 ? 1 : 0.15; sim.sc.s = t.wrap(sim.sc.s + ds * k); sim.sc.d += (p.sc.d - sim.sc.d) * k; sim.sc.speed += (p.sc.v - sim.sc.speed) * k; }
  }
  /** O que não se move: avarias, pneus, boxes e penalizações. */
  #aplica(i) {
    const { sim } = this, c = sim.cars[i], f = this.f[i], v = sim.vehicles[i], j = sim.stops[i]; if (c.broken !== f.broken) { c.broken = f.broken; for (let w = 0; w < 4; w++) v.flat[w] = (f.broken >> w) & 1; } for (let w = 0; w < 4; w++) c.wear[w] = f.wear[w];
    Object.assign(c, { damage: f.damage, pit: f.pit, pitT: f.pitT, pitN: f.pitN, pits: f.pits, pen: f.pen, penTotal: f.penTotal, strikes: f.strikes, wreckT: f.wreckT, battery: f.bat, drsOpen: f.drs, boosting: f.boost });
    const dentro = f.pit >= PIT.IN; v.floor = dentro ? sim.pit.floor : null; j.on = dentro; j.stopped = f.pit === PIT.STOP; if (dentro) { j.r = sim.pit.r(c.s); j.v = Math.hypot(f.vx, f.vz); }
    const q = sim.control.data[i]; if (Math.abs(q.progress - f.prog) > 40) sim.control.acerta(i, f.prog);
  }
  #evento(id, m) {
    const { sim } = this; if (!sim) return; const i = m.q >= 0 ? this.id[m.q] : -1;
    if (m.k === 'm') { if (i >= 0 && !sim.meu[i]) sim.control.marca(i, m.n, m.tm, m.s === 1); }
    else if (m.k === 'e') { const e = { ...m.e }; for (const k of IDS) if (k in e) e[k] = e[k] >= 0 ? this.id[e[k]] : -1; if (PASSA.has(e.type) ? e.car >= 0 && !sim.meu[e.car] : e.type === 'collision') sim.events.push(e); }
    else if (m.k === 'b') { if (id === this.sala.estado.mestre && !this.mestre) sim.bandeiras.recebe({ ...m, car: i }); }
    else if (m.k === 'g') { if (this.mestre) return; this.epoca = m.ep; Object.assign(this, { t0: m.t0, hold: m.hold }); sim.novaGrelha = { ordem: m.ordem.map((q) => this.id[q]), voltas: m.voltas, relogio: m.relogio }; Object.assign(sim, { t0: m.t0, hold: m.hold }); }
    else if (m.k === 'pede') { if (this.mestre) this.sala.evento({ k: 'estado', para: id, ...this.#retrato() }); }
    else if (m.k === 'estado' && m.para === this.sala.eu && !this.aqui) { this.#repoe(m); this.entrar = true; clearTimeout(this.volto); this.volto = setTimeout(() => this.#entra(), 3000); } // só pega no carro depois de o ver no sítio (passo); se não chegar nada, pega na mesma
  }

  // ---------- estado completo, para quem volta ou chega atrasado ----------
  #retrato() {
    const { sim } = this, C = sim.control; return { ep: this.epoca, t0: this.t0, hold: this.hold, relogio: sim.relogio, xadrez: C.checkered, best: { lap: C.best.car < 0 ? 0 : C.best.lap, q: C.best.car < 0 ? -1 : sim.cars[C.best.car].teamIndex, s: C.best.sectors.map((x) => (Number.isFinite(x) ? x : 0)) }, fim: sim.humanDone,
      carros: sim.cars.map((c, i) => { const q = C.data[i]; return [c.teamIndex, conta(q.progress), q.lapsDone, q.sector, q.lapStart, q.secStart, c.bestLap, c.lastLap, c.lap, c.finished ? c.finishTime : 0, c.sectors.map(conta)]; }) };
  }
  #repoe(m) {
    const { sim } = this, C = sim.control; this.epoca = m.ep; Object.assign(this, { t0: m.t0, hold: m.hold }); Object.assign(sim, { t0: m.t0, hold: m.hold, relogio: m.relogio, humanDone: m.fim }); C.checkered = m.xadrez; const inf = (x) => x || Infinity;
    C.best = { lap: inf(m.best.lap), car: m.best.q >= 0 ? this.id[m.best.q] : -1, sectors: m.best.s.map(inf) }; C.finishedCount = 0;
    for (const [eq, prog, voltas, setor, ini, iniS, melhor, ultima, volta, fim, set] of m.carros) { const i = this.id[eq], c = sim.cars[i], q = C.data[i]; if (!c) continue; C.acerta(i, prog); Object.assign(q, { lapsDone: voltas, sector: setor, lapStart: ini, secStart: iniS }); Object.assign(c, { bestLap: melhor, lastLap: ultima, lap: volta, sector: setor, finished: fim > 0, finishTime: fim }); c.sectors.splice(0, 3, ...set); if (fim > 0) C.finishedCount++; }
    C.sort(false);
  }

  // ---------- fantoches ----------
  /** Leva o fantoche i até à hora t (ms da sala), num passo h da simulação. Devolve false se ainda não se sabe nada dele. */
  leva(i, h, t) {
    const f = this.f[i], sim = this.sim, v = sim.vehicles[i], T = this.T || (this.T = { x: 0, z: 0, h: 0, vx: 0, vz: 0, r: 0 }); if (!f.tem) return false; const dt = Math.max(-0.05, (t - f.t) / 1000);
    if (dt <= PREVE) { f.tarde = false; this.#preve(f, dt, T); } else this.#sozinho(f, h, T, dt);
    if (f.novo) { f.novo = false; const dx = v.x + v.vx * h - T.x, dz = v.z + v.vz * h - T.z; if (dx * dx + dz * dz > SALTO * SALTO) f.ox = f.oz = f.oh = f.wx = f.wz = 0; else { f.ox = dx; f.oz = dz; f.oh = Math.atan2(Math.sin(v.heading - T.h), Math.cos(v.heading - T.h)); } }
    const k = Math.exp(-h / TAU), w = Math.exp(-h / IMPULSO); f.wx *= w; f.wz *= w; f.ox = (f.ox + f.wx * h) * k; f.oz = (f.oz + f.wz * h) * k; f.oh *= k;
    T.x += f.ox; T.z += f.oz; T.h += f.oh; T.vx += f.wx; T.vz += f.wz; v.ghost = f.ghost || dt > 1; v.segue(h, T, f); const c = sim.cars[i]; c.drsOpen = f.drs; c.boosting = f.boost; return true;
  }
  /** Onde está o carro dt segundos depois do pacote: aceleração constante, sem nunca andar para trás por estar a travar. */
  #preve(f, dt, T) {
    const s = Math.sin(f.h), c = Math.cos(f.h), ax = s * f.al + c * f.at, az = c * f.al - s * f.at, va = f.vx * ax + f.vz * az, vv = f.vx * f.vx + f.vz * f.vz, a = va < 0 ? Math.min(dt, vv / -va) : dt;
    T.x = f.x + f.vx * a + 0.5 * ax * a * a; T.z = f.z + f.vz * a + 0.5 * az * a * a; T.vx = f.vx + ax * a; T.vz = f.vz + az * a; T.r = a < dt ? 0 : f.r; T.h = f.h + f.r * a;
  }
  /** Há demasiado tempo sem notícias: segue a pista à velocidade que trazia, sem passar da normal em cada curva, e ao fim de SOME s pára. */
  #sozinho(f, h, T, dt) {
    const t = this.sim.track, p = this.p || (this.p = {}); if (!f.tarde) { f.tarde = true; this.#preve(f, PREVE, T); t.project(T.x, T.z, this.sim.cars[f === this.f[this.id[f.eq]] ? this.id[f.eq] : 0].s, p); f.s = p.s; f.d = p.d; f.u = f.pit >= PIT.IN ? 0 : Math.hypot(T.vx, T.vz); }
    f.u = Math.max(0, dt > SOME ? f.u - 20 * h : Math.min(f.u, t.at(this.sim.lines.Vref, f.s + f.u * 0.3) * 0.9)); f.s = t.wrap(f.s + f.u * h); const hw = t.at(t.halfWidth, f.s) - 1.5; f.d += (Math.max(-hw, Math.min(hw, f.d)) - f.d) * Math.min(1, h * 2);
    t.toWorld(f.s, f.d, p); T.x = p.x; T.z = p.z; T.h = t.headingAt(f.s); T.vx = Math.sin(T.h) * f.u; T.vz = Math.cos(T.h) * f.u; T.r = f.u * t.at(t.curvature, f.s);
  }
}
