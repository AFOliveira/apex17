// Painel de corrida do telemóvel. Só ocupa o que os polegares deixam livre: em cima à esquerda (lugar e os carros da frente e de trás), em cima ao centro
// (luzes, bandeira, mensagens), em cima à direita ao lado dos botões (tempos e mapa) e em baixo ao centro (velocidade, mudança, bateria).
import { PIT } from '../core/carState.js';
import { ViewHUD, ROW, teamBar } from './hud.js';
import { MAP, PLAYER_COLORS } from './minimap.js';
import { h, svg, setText, setClass, setVar, fmtTime, clamp } from './util.js';
import { diz } from '../core/lingua.js';

const LINHAS = 3, LEDS = 12, seta = (g) => svg('svg', { viewBox: '0 0 40 40', style: `transform:rotate(${g}deg)` }, svg('path', { d: 'M20 3 37 23H27V37H13V23H3Z', fill: 'currentColor' }));

export class HudMovel extends ViewHUD {
  get maxTags() { return 3; } get tagCima() { return 0.5; } get tagBaixo() { return -0.1; }
  /** Etiquetas só entre os painéis de cima e os polegares. */
  tapada(x, y) { const u = this.u, lado = x < this.se + 190 * u || x > this.w - this.sd - 236 * u; return y > 0.47 * this.h ? x < 0.38 * this.w || x > 0.66 * this.w : lado && y < 194 * u; }
  chamaBoxes() { return diz('Boxes:'); } pedeBoxes() { return [diz('Toca em Boxes')]; }
  /** Conta-rotações: uma fila de luzes, cortada ao comprimento certo. Só mexe quando muda de luz. */
  contaRotacoes(el) { let v = -1; return { resize() {}, draw(rpm) { const n = Math.round(clamp(rpm, 0, 1) * LEDS); if (n === v) return; v = n; el.leds.style.clipPath = `inset(0 ${(100 * (LEDS - n)) / LEDS}% 0 0)`; } }; }

  monta(sim, car, p) {
    const { laps } = this, el = (this.el = {}), n = sim.cars.length; this.linhas = Math.min(LINHAS, n);
    this.tags = Array.from({ length: this.maxTags }, () => { const t = { id: -1, on: false }; t.root = h('div', { class: 'etiqueta' }, h('i'), (t.pos = h('span')), (t.name = h('b'))); return t; });
    const line = (id, label) => h('div', { class: 'linha' }, h('span', {}, label), (el[id] = h('b', {}, '-:--.---')));
    this.root = h('div', { class: 'vista vm', 'data-p': p, style: { '--cj': PLAYER_COLORS[p] || '#fff' } }, this.tags.map((t) => t.root),
      h('div', { class: 'h-te' },
        h('div', { class: 'lugar' }, h('div', { class: 'pos' }, (el.pos = h('b', {}, '-')), h('span', {}, `/${n}`)),
          h('div', { class: 'volta' }, sim.timed ? h('div', { class: 'sessao' }, (el.volta = h('b', {}, '')), sim.session === 'treino' ? diz('Treino') : diz('Qualificação')) : h('div', {}, diz('Volta '), (el.volta = h('b', {}, '1')), h('span', {}, `/${laps}`)), (el.pen = h('em', { class: 'pen' })))),
        (el.torre = h('div', { class: 'torre', style: { '--n': this.linhas } }, (el.rolo = h('div', { class: 'rolo' }, h('ol', {}, sim.cars.map((_, i) => h('li', {}, String(i + 1)))), (this.rows = sim.cars.map((c) => this.row(c))).map((r) => r.root)))))),
      (el.band = h('div', { class: 'bandeira' }, (el.bandN = h('i')), (el.bandT = h('b')))), (el.bx = h('div', { class: 'bx' }, (el.bxT = h('span', {}, '')))),
      h('div', { class: 'h-tc' },
        (el.luzes = h('div', { class: 'luzes' }, (this.lamps = [0, 1, 2, 3, 4].map(() => h('i'))))), (el.partida = h('div', { class: 'partida' }, diz('Partida!'))),
        (el.flash = h('div', { class: 'flash' }, (el.flashIco = h('i')), h('div', {}, (el.flashTxt = h('b')), (el.flashSub = h('span'))))),
        (el.aviso = h('button', { type: 'button', class: 'contrario', tabindex: -1, onclick: () => this.aoVoltar?.(p) }, h('b', {}, diz('Sentido contrário')), h('span', {}, diz('Toca aqui para voltares à pista')))),
        this.nivel === 'linha' ? (el.dica = h('div', { class: 'dica' }, (el.dE = h('div', { class: 'vira' }, seta(-90))), (el.dP = h('div', { class: 'pedal' }, (el.dT = h('b', {}, diz('Acelera'))))), (el.dD = h('div', { class: 'vira' }, seta(90))))) : null,
        this.nivel === 'w' ? (el.so = h('div', { class: 'so-w' }, diz('Carrega no acelerador!'))) : null,
        (el.oficina = h('div', { class: 'oficina' }, (el.ofT = h('b')), (el.ofS = h('span'))))),
      h('div', { class: 'h-td' }, h('div', { class: 'tempos' }, (el.atual = h('div', { class: 'atual' }, '0:00.000')), line('ultima', diz('Última')), line('melhor', diz('Melhor'))), (el.mapa = h('canvas', { class: 'mini' }))),
      h('div', { class: 'h-bc' },
        h('div', { class: 'leds' }, (el.leds = h('i'))),
        h('div', { class: 'painel' }, (el.mud = h('div', { class: 'mud' }, '1')), (el.vel = h('div', { class: 'vel' }, '0')), h('div', { class: 'kmh' }, 'km/h'),
          (el.drs = h('div', { class: 'drs' }, 'DRS')), (el.saude = h('div', { class: 'saude' }, h('div', { class: 'pneus' }, (this.pneus = [0, 1, 2, 3].map(() => h('i')))))),
          (el.asp = h('div', { class: 'aspiracao' }, diz('Aspiração'))))));
    // só servem à qualificação e ao painel do computador (a bateria está no botão do boost): ficam fora da página, mudá-los não custa nada
    el.boost = h('div', {}, (el.bat = h('i')));
    this.sec = [0, 1, 2].map(() => h('div', {}, h('i'), h('span'))); for (const id of ['frente', 'tras']) h('div', {}, (el[id + 'Cor'] = h('i')), (el[id + 'Nome'] = h('em')), (el[id] = h('b'))); el.ajuda = h('i');
  }

  constructor(view, sim, o) {
    super(view, sim, o); this.aoVoltar = o.aoVoltar; this.definicoes = o.definicoes;
    const mapa = this.map.draw.bind(this.map); let vez = 0; this.map.draw = (c, i) => { if (vez++ % 2 === 0) mapa(c, i); }; // 5 vezes por segundo chega para um mapa pequeno
    if (this.luta) { const t = this.table; this.table = (s, c) => { t(s, c); this.janela(+this.el.pos._t || c.position); }; }
  }
  layout() {
    this.w = innerWidth; this.h = innerHeight; const u = (this.u = clamp(Math.min(this.w / 844, this.h / 390), 0.8, 1.5)); this.root.style.setProperty('--u', u + 'px'); const s = getComputedStyle(this.root); this.se = parseFloat(s.getPropertyValue('--se')) || 0; this.sd = parseFloat(s.getPropertyValue('--sd')) || 0; this.map.resize((u * 132) / MAP.W);
  }
  /** Mostra três linhas da tabela, com a própria no meio (ou no topo e no fundo, para o primeiro e o último). */
  janela(eu) { setVar(this.el.rolo, 'transform', `translateY(calc(${-clamp(eu - 2, 0, this.rows.length - this.linhas) * ROW} * var(--u)))`); }

  table(sim, car, racing) {
    const el = this.el, eu = car.position; setText(el.pen, car.pen > 0 ? `+${car.pen} s` : car.strikes ? diz`Avisos ${Math.min(3, car.strikes)}/3` : ''); setClass(el.pen, 'mau', car.pen > 0);
    setText(el.pos, String(eu)); setText(el.volta, sim.timed ? '' : String(clamp(car.lap, 1, this.laps))); this.janela(eu);
    let topo = car.bestLap > 0, lider = null; for (const c of sim.cars) { if (c.position === 1) lider = c; if (c.bestLap > 0 && c.bestLap < car.bestLap) topo = false; }
    for (const r of this.rows) {
      const c = (r.car = sim.cars[r.car.id] || r.car), d = c.position - eu; if (r.p !== c.position) { r.p = c.position; setVar(r.root, 'transform', `translateY(calc(${(c.position - 1) * ROW} * var(--u)))`); }
      if (d > 2 || d < -2) continue; // fora da janela: não se escreve nada
      setText(r.gap, sim.timed ? (!c.bestLap ? '' : c === lider ? fmtTime(c.bestLap).slice(0, -2) : '+' + (c.bestLap - (lider?.bestLap || c.bestLap)).toFixed(1)) : c.pit >= PIT.IN ? diz('boxes') : c.retired ? diz('fora') : !racing ? '' : c.finished ? diz('meta') : !d ? (eu === 1 ? diz('líder') : '') : (d < 0 ? '−' : '+') + Math.abs(d === -1 ? car.gapAhead : d === 1 ? car.gapBehind : c.gapLeader - car.gapLeader).toFixed(1));
      setClass(r.root, 'fim', c.finished); setClass(r.root, 'castigo', c.pen > 0);
    }
    setText(el.ultima, fmtTime(car.lastLap)); setText(el.melhor, fmtTime(car.bestLap)); setClass(el.melhor, 'roxo', topo);
  }
  dicas(sim, car, on) {
    const el = this.el, so = this.definicoes?.acelera === 'sozinho'; if (this.nivel === 'w') return setClass(el.so, 'on', on && !so && sim.inputs[this.p].throttle < 0.3);
    setClass(el.dica, 'on', on); if (!on) return; const t = sim.tip(this.p);
    if (t.pedal !== this.pedal) { this.pedal = t.pedal; el.dP.className = 'pedal ' + (t.pedal > 0 ? 'vai' : t.pedal < 0 ? 'trava' : 'calma') + (so && t.pedal >= 0 ? ' some' : ''); setText(el.dT, t.pedal > 0 ? diz('Acelera') : t.pedal < 0 ? diz('Trava!') : diz('Levanta o pé')); }
    setClass(el.dE, 'on', t.turn > 0); setClass(el.dD, 'on', t.turn < 0);
  }
}
