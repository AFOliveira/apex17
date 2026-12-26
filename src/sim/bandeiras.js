// Bandeiras: amarela por troço, azul, safety car, safety car virtual (VSC), vermelha, verde e xadrez. Escreve c.flag em cada carro, trava os pilotos
// automáticos (driver.flagK, teto, noPass, cede), leva o safety car (this.sc) e avisa por eventos. Não castiga ninguém: quem desrespeita gera `flagIgnored`.
//   { type: 'flag', car, flag }                     mudou a bandeira que o carro vê ('' = nenhuma; nomes em NOME)
//   { type: 'yellow', car, on, s }                  começou ou acabou o perigo que o carro `car` representa
//   { type: 'vsc', phase, car, time }               phase: 'deployed' (time = duração), 'ending' (time = o que falta), 'green'
//   { type: 'safetyCar', phase, car, time }         as mesmas fases
//   { type: 'redFlag', phase, time }                'out' (time = s até à grelha), 'grid' (time = s até começarem as luzes), 'restart'
//   { type: 'flagIgnored', car, flag, why, other }  why: 'speed' (não abrandou), 'pass' (ultrapassou `other`), 'hold' (não deixou passar `other`)
import { BROKEN, PIT } from '../core/carState.js';
import { SafetyCar } from './safetycar.js';

export const FLAG = { NO: 0, GREEN: 1, BLUE: 2, YELLOW: 3, VSC: 4, CHEQUERED: 5, SC: 6, RED: 7 };
const NOME = ['', 'green', 'blue', 'yellow', 'vsc', 'chequered', 'sc', 'red'];
export const SINAIS = {
  antes: 400, depois: 15, //       m antes e depois do perigo em que há amarela
  amarela: 0.75, azul: 0.75, vsc: 0.6, // teto, em fração da velocidade normal (Vref) nesse ponto da pista: igual para todos
  parado: 4, andar: 8, demora: 1, // m/s a que se conta parado, a que deixa de contar, e s até contar
  desce: 0.13, sobe: 0.35, //      fração por segundo: abrandar é só levantar o pé, para ninguém apanhar com o carro de trás
  atraso: 1.2, larga: 1.8, //      s: distância do carro que dá a volta para mostrar e para tirar a azul
  verde: 2, xadrez: 6, //          s à vista
  scMin: 11, scMax: 14, scFim: 4, scTotal: 2500, // s até o safety car recolher (na primeira passagem pela entrada das boxes, ou no fim do prazo), últimos segundos, m que têm de faltar ao líder
  vermelha: 3, vermelhaT: 20, parar: 4, espera: 2, // carros destruídos em tantos segundos; s até à grelha; s na grelha até às luzes
  entre: 45, //                    s de corrida entre duas neutralizações
  reboque: 8, //                   s de amarela por um carro destruído: depois já está encostado ao muro
  vscMin: 8, vscMax: 12, vscFim: 3, vscAviso: 0.8, vscCurta: 5, // duração, últimos segundos, reação, e voltas até às quais só há um
};
const LEN = 5.7, R = SINAIS;

export class Bandeiras {
  /** info: { s, v, driver } de cada carro (RaceSim.info); control: RaceControl; vref: velocidade normal em cada ponto; rng próprio, para não mudar a corrida. */
  constructor({ cars, track, emit, info, control, vref, laps, session = 'corrida', rng, pit, on = true }) {
    Object.assign(this, { cars, track, emit, info, control, vref, laps, rng }); const n = cars.length;
    this.on = on; this.mestre = true; /* false: noutro aparelho decide-se quando há safety car, VSC e vermelha (recebe) */ this.bots = cars.filter((c) => !c.isPlayer).length; this.sc = new SafetyCar({ track, vref, pit }); this.scOn = false; this.scT = 0; this.scN = 0; this.scFim = 0; this.scCarro = -1; this.seg = -1; this.segGap = 1e9; this.scLado = new Int8Array(n);
    this.vermelha = 0; this.vermelhaT = 0; this.vermelhaN = 0; this.grelha = false; this.quedas = new Float64Array(R.vermelha).fill(-1e9); this.partida = 0; // vermelha: 0 = não, 1 = todos a parar, 2 = na grelha
    this.corrida = session === 'corrida'; this.zonas = session !== 'quali'; // na volta lançada ninguém se toca: só há xadrez
    this.vsc = false; this.falta = 0; this.vscT = 0; this.vscN = 0; this.ultimo = -1e9; this.vscCarro = -1; this.time = 0;
    this.alvo = new Float64Array(n).fill(1); this.parado = new Float64Array(n); this.verde = new Float64Array(n); this.batido = new Float64Array(n).fill(-1);
    this.perto = new Uint8Array(n); this.resto = new Float64Array(n); this.atras = new Float64Array(n); this.visto = new Float64Array(n); this.minimo = new Float64Array(n); this.saldo = new Float64Array(n);
    this.azulDe = new Int8Array(n).fill(-1); this.azulT = new Float64Array(n); this.feitas = new Uint8Array(n); this.lado = new Int8Array(n * n); this.pedal = new Int8Array(n).fill(1); this.pedalT = new Float64Array(n);
    for (let i = 0; i < n; i++) { cars[i].flag = FLAG.NO; info[i].perigo = false; }
  }

  /** Fração da velocidade normal a que o carro i deve ir agora (1 = livre). */
  fator(i) { const f = this.info[i], d = f.driver; return d.teto < 1e3 ? Math.min(d.flagK, Math.max(3, d.teto) / Math.max(5, this.track.at(this.vref, f.s))) : d.flagK; }
  /** O carro i vai depressa demais para a bandeira que tem à frente? */
  depressa(i) { const k = this.fator(i), f = this.info[i]; return k < 1 && f.v > 12 && f.v > this.track.at(this.vref, f.s) * k * 1.1; }
  /** Conselho de pedal com bandeira: r = velocidade do jogador / velocidade aconselhada sem ela. */
  conselho(o, i, r) {
    const k = this.fator(i); if (k >= 1) { this.pedal[i] = o.pedal; return; } const x = r / k, novo = x > 1.05 ? -1 : x > 0.96 ? 0 : 1;
    if (novo !== this.pedal[i] && (novo === -1 || this.time - this.pedalT[i] > 0.3)) { this.pedal[i] = novo; this.pedalT[i] = this.time; } o.pedal = this.pedal[i];
  }

  /** Um passo de simulação; o trabalho a sério é feito 10 vezes por segundo. */
  step(h, tick, time) {
    this.time = time; for (let i = 0; i < this.info.length; i++) { const d = this.info[i].driver, k = d.flagK, a = this.alvo[i]; if (k > a) d.flagK = Math.max(a, k - h * R.desce * (this.perto[i] ? 0.65 : 1)); else if (k < a) d.flagK = Math.min(a, k + h * R.sobe); }
    if (this.vsc) { const antes = this.falta; this.vscT += h; this.falta -= h; if (antes > R.vscFim && this.falta <= R.vscFim) this.emit({ type: 'vsc', phase: 'ending', car: this.vscCarro, time: R.vscFim }); if (this.falta <= 0) { this.vsc = false; this.falta = 0; this.ultimo = time; this.emit({ type: 'vsc', phase: 'green', car: this.vscCarro, time: 0 }); } }
    if (this.vermelha === 2) { this.vermelha = 0; this.partida = time; this.ultimo = time; this.emit({ type: 'redFlag', phase: 'restart', time: 0 }); } // só há passos com a corrida a andar: as luzes já se apagaram
    else if (this.vermelha && (this.vermelhaT += h) >= R.parar) this.grelha = true; // RaceSim leva todos para a grelha no próximo passo
    if (this.scOn) this.#leva(h); if (this.sc.on) this.sc.step(h, this.seg >= 0 ? this.info[this.seg] : null, this.segGap, this.info);
    if (tick % 12 === 0) this.#ver(h * 12);
  }
  /** Todos na grelha, à espera de nova partida. */
  naGrelha() {
    this.grelha = false; this.vermelha = 2; this.sc.tira(); this.scOn = false; this.vsc = false; this.falta = 0; this.seg = -1; this.alvo.fill(1); this.parado.fill(0); this.batido.fill(-1); this.lado.fill(0); this.scLado.fill(0); this.quedas.fill(-1e9);
    for (const f of this.info) { const d = f.driver; d.flagK = 1; d.teto = 1e9; d.noPass = d.cede = false; f.perigo = false; } this.emit({ type: 'redFlag', phase: 'grid', time: R.espera });
  }

  #ver(dt) {
    const n = this.cars.length; if (this.zonas) for (let i = 0; i < n; i++) this.#perigo(i, dt);
    if (this.sc.on) this.#segue(); for (let i = 0; i < n; i++) this.#mostra(i, dt);
    if (this.corrida && this.on) this.#passagens();
  }

  /** Destruído, parado ou em sentido contrário na pista. */
  #perigo(i, dt) {
    const c = this.cars[i], f = this.info[i], longe = c.pit >= PIT.IN || c.finished, na = Math.abs(c.d) < this.track.at(this.track.halfWidth, c.s) + 1.5, mal = (c.broken & BROKEN.WRECK) !== 0;
    if (longe || !na || c.speed > R.andar) this.parado[i] = 0; else if (c.speed < R.parado && this.time - this.partida > 6) this.parado[i] += dt;
    const p = !longe && (mal ? this.batido[i] < R.reboque : this.parado[i] > R.demora || (c.wrongWay && na)); if (p !== f.perigo) { f.perigo = p; this.emit({ type: 'yellow', car: i, on: p, s: c.s }); }
    if (!mal) this.batido[i] = -1; else if (this.batido[i] < 0) { this.batido[i] = 0; this.#queda(); } else if ((this.batido[i] += dt) > 0.5 && this.batido[i] < 2 && Math.abs(c.d) < this.track.at(this.track.halfWidth, c.s) - 0.5) this.#sai(i);
  }
  /** Metros que faltam ao líder para acabar. */
  #resto() { let f = -1e9; for (const c of this.cars) if (c.progress > f) f = c.progress; return this.laps * this.track.length - f; }
  /** Mais um carro destruído: com três em pouco tempo, bandeira vermelha. Uma por corrida. */
  #queda() {
    const q = this.quedas; q.copyWithin(0, 1); q[q.length - 1] = this.time; if (!this.corrida || !this.on || this.bots < 2 || this.vermelha || this.vermelhaN || this.control.checkered || this.time - q[0] > R.vermelhaT || this.#resto() < 800 || !this.mestre) return; this.#para();
  }
  #para() {
    this.vermelha = 1; this.vermelhaN++; this.vermelhaT = 0; this.vsc = false; this.falta = 0; this.scOn = false; if (this.sc.on) this.sc.entra(); this.emit({ type: 'redFlag', phase: 'out', time: R.parar });
  }
  /** Carro destruído no meio da pista: safety car; se já houve um nesta corrida (ou não há pelotão para juntar), VSC. Cada um só uma vez por corrida curta, e nunca mesmo no fim. */
  #sai(i) {
    const max = this.laps <= R.vscCurta ? 1 : 2; if (!this.mestre || !this.corrida || !this.on || this.vsc || this.scOn || this.sc.on || this.vermelha || this.control.checkered || this.time - this.ultimo < R.entre) return; const resto = this.#resto();
    if (this.bots >= 2 && this.scN < max && resto > R.scTotal && this.#chama(i)) return; if (this.cars.length < 3 || this.vscN >= max || resto < 1500) return;
    this.#virtual(i, R.vscMin + this.rng() * (R.vscMax - R.vscMin));
  }
  #virtual(i, s) { this.vsc = true; this.vscN++; this.vscT = 0; this.vscCarro = i; this.falta = s; this.emit({ type: 'vsc', phase: 'deployed', car: i, time: s }); }
  /** Decisão tomada noutro aparelho, na mesma corrida. */
  recebe({ o, car, time, s, lado }) { if (o === 'vsc') this.#virtual(car, time); else if (o === 'sc') this.#poe(car, s, lado); else if (o === 'scfim') { if (this.scOn && !this.scFim) this.#recolhe(); } else if (o === 'vermelha' && !this.vermelha) this.#para(); }

  // ---------- safety car ----------
  #conta(f) { return !f.finished && !f.perigo && f.state.pit < PIT.IN && !f.state.wreckT; }
  /** Põe o safety car na pista, à frente do líder, num sítio sem carros. */
  #chama(i) {
    let l = null; for (const f of this.info) if (this.#conta(f) && (!l || f.state.progress > l.state.progress)) l = f; if (!l) return false; const t = this.track; let D = Math.max(120, Math.min(220, l.v * 2.6));
    for (let k = 0; k < 8 && this.info.some((f) => Math.abs(t.deltaS(f.s, l.s + D)) < 30); k++) D += 35;
    this.#poe(i, l.s + D, t.at(t.raceD, l.s + D) > 0 ? -1 : 1); return true;
  }
  #poe(i, s, lado) { this.scOn = true; this.scN++; this.scT = 0; this.scFim = 0; this.scCarro = i; this.falta = 0; this.scLado.fill(0); this.sc.sai(s, lado); this.#segue(); this.emit({ type: 'safetyCar', phase: 'deployed', car: i, time: R.scMax + R.scFim }); }
  #recolhe() { this.scFim = this.scT + R.scFim; this.falta = R.scFim; this.sc.entra(); this.emit({ type: 'safetyCar', phase: 'ending', car: this.scCarro, time: R.scFim }); }
  /** Quem vai logo atrás do safety car. */
  #segue() { const t = this.track; this.seg = -1; this.segGap = 1e9; for (const f of this.info) { if (!this.#conta(f)) continue; const r = t.deltaS(this.sc.s, f.s); if (r > 0 && r < this.segGap) { this.segGap = r; this.seg = f.id; } } }
  #leva(h) {
    this.scT += h; const r = this.track.deltaS(this.sc.s, 0), v = this.sc.speed; if (this.seg >= 0) this.segGap = this.track.deltaS(this.sc.s, this.info[this.seg].s);
    if (!this.scFim) { if (this.mestre ? this.scT > R.scMax || (this.scT > R.scMin && r > -430 - v * 2 && r < -380) : this.scT > R.scMax + 4) this.#recolhe(); return; } // sem notícias do mestre, recolhe na mesma
    this.falta = Math.max(0, this.falta - h); if (this.scT >= this.scFim) { this.scOn = false; this.falta = 0; this.ultimo = this.time; this.emit({ type: 'safetyCar', phase: 'green', car: this.scCarro, time: 0 }); }
  }
  /** Velocidade máxima (m/s) na fila do safety car: aproximar de quem vai à frente e ficar atrás. Quem ainda vem longe pode vir quase ao ritmo normal. */
  #fila(i, f) {
    const t = this.track; let g = 400, va = -1; for (const o of this.info) { if (o === f || !this.#conta(o)) continue; const r = t.deltaS(o.s, f.s); if (r > 0 && r < g) { g = r; va = o.v; } }
    if (this.sc.on && !this.scFim) { const r = t.deltaS(this.sc.s, f.s); if (r > 0 && r < g + 12) return Math.max(0, this.sc.speed + (r - 30) * 0.28); }
    if (this.scFim && i === this.seg) return Math.max(16, t.at(this.vref, f.s) * 0.5); // o líder segura o pelotão até à verde
    return va < 0 ? 1e9 : Math.max(0, va + (g - 9 - f.v * 0.22) * 0.28);
  }

  /** Escolhe a bandeira do carro i e o que ela manda fazer. */
  #mostra(i, dt) {
    const c = this.cars[i], f = this.info[i], d = f.driver, t = this.track, era = c.flag; let b = FLAG.NO, k = 1, junto = false, de = -1, teto = 1e9;
    if (c.finished) { if (this.on && this.time - c.finishTime < R.xadrez) b = FLAG.CHEQUERED; }
    else if (this.vermelha) { b = FLAG.RED; k = 0.9; junto = true; teto = Math.max(0, f.v * 0.93 - 3); }
    else if (this.scOn) { b = FLAG.SC; if (this.scT > R.vscAviso) { k = 0.9; junto = true; teto = this.#fila(i, f); for (const o of this.info) if (o.perigo && o !== f) { const r = t.deltaS(o.s, c.s); if (r > -R.depois && r < R.antes) { k = R.vsc; teto = Math.min(teto, this.#ronda(o, r)); } } } }
    else if (this.vsc) { b = FLAG.VSC; if (this.vscT > R.vscAviso) { k = R.vsc; junto = true; for (const o of this.info) if (o.perigo && o !== f) teto = Math.min(teto, this.#ronda(o, t.deltaS(o.s, c.s))); } }
    else {
      const livre = c.pit < PIT.IN && !f.perigo; if (livre) for (let j = 0; j < this.cars.length; j++) { if (j === i || !this.info[j].perigo) continue; const r = t.deltaS(this.cars[j].s, c.s); if (r > -R.depois && r < R.antes) { if (b !== FLAG.YELLOW || r < this.resto[i]) this.resto[i] = r; b = FLAG.YELLOW; k = R.amarela; junto = true; teto = Math.min(teto, this.#ronda(this.info[j], r)); } }
      if (!b && this.on && this.control.checkered && t.length - t.wrap(c.s) < R.antes) b = FLAG.CHEQUERED;
      if (!b && livre && this.corrida && this.on) { de = this.#azul(i, c, f); if (de >= 0) { b = FLAG.BLUE; if (t.cornerId[t.index(c.s)] < 0) k = R.azul; } }
      if (era === FLAG.YELLOW || era === FLAG.VSC || era === FLAG.SC || era === FLAG.RED) this.verde[i] = f.perigo || b ? 0 : R.verde; if (!b && (this.verde[i] -= dt) > 0) b = FLAG.GREEN;
    }
    if (de !== this.azulDe[i]) this.azulT[i] = 0; this.azulDe[i] = de; this.alvo[i] = k; d.teto = teto; d.noPass = junto; d.cede = b === FLAG.BLUE; this.perto[i] = 0;
    if (k < 1) for (const o of this.info) if (o !== f && o.state.isPlayer && !o.driver.active) { const r = t.deltaS(c.s, o.s); if (r > 0 && r < 10 + o.v * 1.3) this.perto[i] = 1; }
    if (this.corrida && this.on) this.#julga(i, c, f, b, era, dt);
    if (b !== era) { c.flag = b; this.emit({ type: 'flag', car: i, flag: NOME[b] }); }
  }
  /** Velocidade máxima (m/s) a r metros de um carro parado na pista: chegar devagar, para haver tempo de o contornar. Já encostado pelo reboque, não conta. */
  #ronda(o, r) { return r < -5 || r > 200 || o.vehicle.ghost || Math.abs(o.d) > this.track.at(this.track.halfWidth, o.s) + 1 ? 1e9 : Math.max(24, 16 + r * 0.5); }
  /** Carro com uma volta de avanço logo atrás de i (ou -1). */
  #azul(i, c, f) {
    const t = this.track; let de = -1, perto = 1e9; for (let j = 0; j < this.cars.length; j++) {
      const o = this.cars[j]; if (j === i || o.finished || o.pit >= PIT.IN || this.info[j].perigo || o.broken & 15 || o.progress - c.progress < t.length / 2) continue;
      const r = t.deltaS(c.s, o.s), v = Math.max(12, this.info[j].v); if (r > -2 && r < v * (this.azulDe[i] === j ? R.larga : R.atraso) && r < perto) { perto = r; de = j; }
    } this.atras[i] = perto; return de;
  }

  // ---------- quem não respeita ----------
  #ignora(i, bit, flag, why, other = -1) { if (this.feitas[i] & bit) return; this.feitas[i] |= bit; this.emit({ type: 'flagIgnored', car: i, flag, why, other }); }
  #julga(i, c, f, b, era, dt) {
    if (b !== era) { // acabou uma: a amarela é julgada ao passar o perigo, com tempo para reagir
      if (era === FLAG.YELLOW && this.resto[i] < 25 && this.visto[i] > 3 && this.minimo[i] > 0.93) this.#ignora(i, 1, 'yellow', 'speed');
      this.visto[i] = 0; this.minimo[i] = 9; this.saldo[i] = 0; this.azulT[i] = 0; this.feitas[i] = 0;
    }
    this.visto[i] += dt; if (c.pit >= PIT.IN || f.perigo) return; const v0 = Math.max(10, this.track.at(this.vref, f.s));
    if (b === FLAG.YELLOW && this.visto[i] > 1) this.minimo[i] = Math.min(this.minimo[i], f.v / v0);
    else if (b === FLAG.VSC && this.visto[i] > 3.5) { this.saldo[i] = Math.min(1, this.saldo[i] + dt * (1 - f.v / (v0 * R.vsc * 1.1))); if (this.saldo[i] < -1) this.#ignora(i, 1, 'vsc', 'speed'); } // como na regra: tempo mínimo por troço, em saldo de segundos
    else if (b === FLAG.SC && this.visto[i] > 4) { this.saldo[i] = Math.min(1, this.saldo[i] + dt * (1 - f.v / (Math.max(12, v0 * this.fator(i)) * 1.2))); if (this.saldo[i] < -1.2) this.#ignora(i, 1, 'sc', 'speed'); }
    else if (b === FLAG.BLUE) { const o = this.info[this.azulDe[i]]; if (o && this.atras[i] > LEN && this.atras[i] < 4 + o.v * 0.7) this.azulT[i] += dt; if (this.azulT[i] > 10) this.#ignora(i, 1, 'blue', 'hold', this.azulDe[i]); }
  }
  /** Ultrapassagens com amarela ou VSC. Passar um carro parado, avariado ou muito lento é permitido. */
  #passagens() {
    const n = this.cars.length, t = this.track; for (let i = 0; i < n; i++) {
      const c = this.cars[i], junto = c.flag === FLAG.YELLOW || c.flag === FLAG.VSC || c.flag === FLAG.SC, vale = junto && c.pit < PIT.IN && !this.info[i].perigo;
      if (this.scOn && !this.scFim) { const r = t.deltaS(this.sc.s, c.s); if (r > 4 && r < 60) this.scLado[i] = 1; else if (r < -4) { if (this.scLado[i] === 1 && vale) this.#ignora(i, 2, 'sc', 'pass', -1); this.scLado[i] = 0; } }
      for (let j = 0; j < n; j++) {
        if (j === i) continue; const q = i * n + j, r = t.deltaS(this.cars[j].s, c.s), o = this.cars[j]; if (Math.abs(r) > 60 || this.info[i].vehicle.ghost || this.info[j].vehicle.ghost) { this.lado[q] = 0; continue; }
        if (r > 3) { this.lado[q] = this.visto[i] < 1.5 && r < LEN + 4 ? 0 : 1; continue; } if (r > -3) continue; // já iam a par quando a bandeira saiu: não conta
        if (this.lado[q] === 1 && vale && this.visto[i] > 1.5 && o.pit < PIT.IN && !o.finished && !this.info[j].perigo && !(o.broken & (15 | BROKEN.WRECK)) && this.info[j].v > 0.5 * t.at(this.vref, o.s) * this.fator(i)) this.#ignora(i, 2, NOME[c.flag], 'pass', j);
        this.lado[q] = -1;
      }
    }
  }
}
