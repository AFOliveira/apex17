// Desenho dos comandos no ecrã do telemóvel. Onde fica cada coisa e o que os dedos fazem decide-se em src/sim/toque.js.
import './comandos.css';
import { h, svg, setText, setClass } from './util.js';
import { PIT } from '../core/carState.js';
import { AFINA } from '../sim/toque.js';
import { diz } from '../core/lingua.js';

const IC = (...k) => svg('svg', { viewBox: '0 0 48 48', 'aria-hidden': true }, k);
const P = (d, o = {}) => svg('path', { d, ...o }), C = (cx, cy, r, o = {}) => svg('circle', { cx, cy, r, ...o });
const ICONES = {
  pausa: () => IC(P('M13 9h8v30h-8zM27 9h8v30h-8z', { class: 'cheio' })),
  camera: () => IC(P('M6 15h9l3-5h12l3 5h9v23H6z'), C(24, 26, 7)),
  pit: () => IC(C(24, 24, 17), C(24, 24, 8.5), P('M24 7v8.5M24 32.5V41M7 24h8.5M32.5 24H41')), // roda: nas boxes troca-se rodas
  look: () => IC(P('M9 14h30a4 4 0 0 1 4 4v7c0 7-6 11-19 11S5 32 5 25v-7a4 4 0 0 1 4-4z'), P('M24 31V20m-5.5 5L24 19.5 29.5 25')), // retrovisor
  reset: () => IC(P('M38 26a14 14 0 1 1-4.5-12.2'), P('M35 5v10H25')),
};
const NOMES = { pausa: diz('Pausa'), camera: diz('Câmara'), pit: diz('Boxes'), look: diz('Atrás#olhar'), reset: diz('Voltar à pista') };
const PEDAIS = { gas: diz('Acelera'), trava: diz('Trava'), boost: 'Boost' };
/** Volante de monolugar: punhos de lado, ecrã ao meio e botões de cor. */
function volante() {
  return svg('svg', { viewBox: '0 0 200 128', 'aria-hidden': true },
    P('M40 8 Q100 0 160 8 Q196 14 194 58 Q192 104 164 118 Q150 122 148 106 L146 96 Q144 88 134 88 H66 Q56 88 54 96 L52 106 Q50 122 36 118 Q8 104 6 58 Q4 14 40 8Z M42 34 Q30 36 30 58 Q31 78 38 86 Q46 72 58 66 Q62 48 58 34Z M158 34 Q170 36 170 58 Q169 78 162 86 Q154 72 142 66 Q138 48 142 34Z', { class: 'aro', 'fill-rule': 'evenodd' }),
    P('M72 26h56v30H72z', { class: 'visor' }), P('M96 4h8v14h-8z', { class: 'topo' }), C(80, 72, 5, { fill: '#ffd21f' }), C(100, 72, 5, { fill: '#2fe36f' }), C(120, 72, 5, { fill: '#e5142b' }));
}

export class Comandos {
  constructor(raiz) {
    this.el = h('div', { class: 'comandos', 'aria-hidden': true }); this.pecas = {}; raiz.prepend(this.el); // por baixo do painel e da pausa, que têm botões seus
    this.vol = h('div', { class: 'c-volante' }, (this.roda = volante())); this.guia = h('div', { class: 'c-guia' }, h('i', { class: 'e' }), h('i', { class: 'd' })); this.dica = h('p', { class: 'c-dica' }); this.el.append(this.guia, this.vol, this.dica);
    for (const id in PEDAIS) { const e = h('div', { class: `c-pedal c-${id}` }, id === 'boost' ? (this.carga = h('u')) : h('u', {}, h('i'), h('i'), h('i'), h('i'), h('i')), h('b', {}, PEDAIS[id])); this.pecas[id] = e; this.el.append(e); }
    for (const id in ICONES) { const e = h('div', { class: `c-botao c-${id}` }, ICONES[id](), h('span', {}, NOMES[id])); this.pecas[id] = e; this.el.append(e); }
    this.angulo = 0; this.usou = 0; this.bat = -1; this.solto = 9; this.xy = '';
  }
  /** Margens do ecrã (entalhe, barra de baixo), em px. */
  seguro() { const s = getComputedStyle(this.el), n = (x) => parseFloat(x) || 0; return { t: n(s.paddingTop), r: n(s.paddingRight), b: n(s.paddingBottom), l: n(s.paddingLeft) }; }
  mostra(on) { setClass(this.el, 'on', on); }
  dispoe(d) {
    this.plano = d; this.el.style.setProperty('--k', d.k.toFixed(3)); this.el.style.setProperty('--curso', AFINA.curso + 'px'); for (const id in this.pecas) this.pecas[id].hidden = true;
    for (const z of [...d.pedais, ...d.botoes]) { const e = this.pecas[z.id]; e.hidden = false; Object.assign(e.style, { left: z.x + 'px', top: z.y + 'px', width: z.w + 'px', height: z.h + 'px' }); }
    const v = d.volante; this.vol.hidden = this.guia.hidden = !v; this.xy = ''; if (v) { this.vol.style.width = v.larg + 'px'; this.poe(v.x, v.y); }
    setClass(this.el, 'inclinar', v?.inclinar); this.explica(v ? (v.inclinar ? diz('Inclina o telemóvel') : diz('Arrasta para virar')) : '');
  }
  poe(x, y) { const k = x + '|' + y; if (k === this.xy) return; this.xy = k; this.x = x; this.y = y; this.guia.style.transform = `translate(${x}px, ${y}px)`; this.angulo = NaN; }
  explica(t) { if (this.avisoT > 0) return; setText(this.dica, t); setClass(this.dica, 'on', !!t && this.usou < 0.6); const v = this.plano.volante; if (v) Object.assign(this.dica.style, { left: v.x + 'px', top: v.y - 74 * this.plano.k + 'px' }); }
  /** Aviso curto junto do volante. */
  aviso(t) { this.avisoT = 0; this.usou = 0; this.explica(t); setClass(this.dica, 'on', true); this.avisoT = 4; this.ultimo = performance.now(); }

  /** Uma vez por imagem: só mexe no que mudou. */
  pinta(input, car, inclinado) {
    const o = input.inputs[0], v = this.plano.volante, p = this.pecas; setClass(p.gas, 'on', input.pressed(0, 'up')); setClass(p.trava, 'on', input.pressed(0, 'down')); setClass(p.boost, 'on', o.boost); setClass(p.look, 'on', input.pressed(0, 'look'));
    setClass(p.reset, 'mostra', !!input.precisa); setClass(p.look, 'some', !!input.precisa); setClass(p.pit, 'some', !input.boxes);
    if (car) { const b = Math.round(car.battery * 25) / 25; if (b !== this.bat) { this.bat = b; this.carga.style.transform = `scaleX(${b})`; setClass(p.boost, 'vazio', b < 0.12); } setClass(p.pit, 'on', car.pit === PIT.ASKED); setClass(this.el, 'dentro', car.pit >= PIT.IN || car.finished); }
    const agora = performance.now(), dt = Math.min(0.1, (agora - (this.ultimo || agora)) / 1000); this.ultimo = agora; if (this.avisoT > 0 && (this.avisoT -= dt) <= 0) this.explica(v?.inclinar ? diz('Inclina o telemóvel') : diz('Arrasta para virar')); if (!v) return;
    const d = input.volante; setClass(this.vol, 'on', !!d || inclinado); setClass(this.guia, 'on', !!d);
    if (d) { this.solto = 0; this.poe(Math.round(d.x0), Math.round(Math.min(d.y0, this.plano.h - 58 * this.plano.k))); } else if ((this.solto += dt) > 0.5) this.poe(v.x, v.y);
    if ((d || inclinado) && Math.abs(o.steer) > 0.25 && this.usou < 0.6 && (this.usou += dt) >= 0.6 && !(this.avisoT > 0)) setClass(this.dica, 'on', false);
    const a = Math.round(o.steer * -100); if (a !== this.angulo) { this.angulo = a; this.vol.style.transform = `translate(${this.x}px, ${this.y}px) translate(-50%, -50%) rotate(${a}deg)`; }
  }
  dispose() { this.el.remove(); }
}
