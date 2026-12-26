// Qualificação no ecrã de cada pessoa: lugar em que está a ficar, tempo a bater, diferença para a pole em cada setor e festa dos três primeiros.
import { h, setText, setClass, setVar, fmtTime, fmtSector, ord, codeOf } from './util.js';
import { diz } from '../core/lingua.js';

const NADA = [], sinal = (d, n) => (d < 0 ? '−' : '+') + Math.abs(d).toFixed(n);
export const naGrelha = (n) => (n === 1 ? 'Pole position!' : diz`${ord(n)} na grelha`);

export class Luta {
  /** hud: a vista; linha: altura de uma linha da torre. */
  constructor(hud, sim, linha) {
    const { el } = hud; this.hud = hud; this.linha = linha; this.so = sim.cars.length === 1; this.setores = this.voltas = this.oficial = 0; this.fim = false; this.festaAte = 0; this.opcao = { n: -1, kids: NADA };
    el.volta.parentNode.replaceWith(h('div', {}, diz('Volta '), (el.volta = h('b', {}, '1')), h('span', {}, `/${sim.laps}`))); // no lugar de "Qualificação"
    this.rotulo = el.ultima.previousSibling; setText(this.rotulo, 'Pole'); hud.root.append((this.festa = h('div', { class: 'festa' }, Array.from({ length: 14 }, (_, i) => h('i', { style: { left: ((i * 37) % 97) + '%', 'animation-delay': (i % 5) * 0.08 + 's' } })))));
  }

  /** Algumas vezes por segundo, em vez da tabela e das mensagens da corrida. */
  passo(sim, car) {
    const { hud } = this, { el } = hud, q = sim.quali, v = q ? q.olha(hud.p) : null, pole = q ? sim.cars[q.control.best.car] : null, eu = v?.lugar || car.position, T = pole ? pole.bestLap : 0;
    setText(el.pos, v?.lugar ? String(v.lugar) : '–'); setText(el.volta, String(Math.max(1, car.lap)));
    for (const r of hud.rows) { // torre: a própria linha anda no meio das outras conforme a volta corre melhor ou pior
      const c = sim.cars[r.car.id]; let p = c === car ? eu : c.position - (c.position > car.position ? 1 : 0); if (c !== car && p >= eu) p++;
      const t = c === car && v?.lugar ? v.meu : c.bestLap; setVar(r.root, 'transform', `translateY(calc(${(p - 1) * this.linha} * var(--u)))`);
      setText(r.gap, !t || !T ? '' : c === pole && t === T ? fmtTime(T).slice(0, -2) : sinal(t - T, 1)); setClass(r.root, 'fim', c.finished);
    }
    setText(this.rotulo, pole ? 'Pole ' + codeOf(pole) : 'Pole'); setText(el.ultima, fmtTime(T)); setText(el.melhor, fmtTime(car.bestLap)); setClass(el.melhor, 'roxo', pole === car); setClass(el.ultima, 'roxo', !!pole);
    hud.gap('frente', v?.frente >= 0 ? sim.cars[v.frente] : null, v?.difFrente); hud.gap('tras', v?.tras >= 0 ? sim.cars[v.tras] : null, v?.difTras);
    const agora = car.sector, fresco = car.finished || (agora === 0 && car.lap > 1 && car.lapTime < 8);
    for (let i = 0; i < 3; i++) {
      const n = hud.sec[i], d = v ? v.set[i] : NaN, ha = d === d, t = car.sectors[i], mostra = t > 0 && (i < agora || (fresco && (ha || !pole))), cls = 'setor ' + (mostra ? (ha ? (d <= 0 ? 'verde' : 'vermelho') : '') : i === agora && car.lap > 0 && !car.finished ? 'agora' : '');
      if (n._k !== cls) { n._k = cls; n.className = cls; } setText(n.lastChild, mostra ? (ha ? sinal(d, 3) : fmtSector(t)) : '');
    }
    if (v) this.#momentos(sim, car, v, pole); if (this.festaAte && hud.time > this.festaAte) { this.festaAte = 0; this.festa.className = 'festa'; }
  }

  #momentos(sim, car, v, pole) {
    const { hud } = this, volta = v.voltas !== this.voltas, fim = car.finished && !this.fim, setor = v.setores !== this.setores; this.voltas = v.voltas; this.setores = v.setores; this.fim = car.finished;
    if (volta || fim) {
      const t = fmtTime(car.bestLap), n = v.oficial, falta = pole ? car.bestLap - pole.bestLap : 0, contaOutra = volta ? car.lastLap !== car.bestLap : v.voltas > 0; this.oficial = n;
      if (!n) return hud.flash(diz('Volta sem tempo'), 'perdido', fim ? diz('Partes do fim') : diz('Tens mais uma'), 3);
      const sub = contaOutra ? diz`Conta o teu melhor tempo: ${t}` : falta > 0 ? diz`${t}, a ${falta.toFixed(3)} da pole` : v.set[2] < 0 ? diz`${t}, ${this.so ? diz('melhor') : 'pole'} por ${(-v.set[2]).toFixed(3)}` : t;
      hud.flash(this.so ? diz('Volta feita') : naGrelha(n), n < 4 && !this.so ? 'lugar l' + n : 'lugar', sub, fim ? 7 : 3.4); if (n < 4 && !this.so) { this.festa.className = 'festa'; void this.festa.offsetWidth; this.festa.className = 'festa on l' + n; this.festaAte = hud.time + 2.8; } return;
    }
    if (v.oficial > this.oficial && this.oficial) hud.flash(this.oficial === 1 ? diz('Perdeste a pole!') : diz`Desceste para ${ord(v.oficial)}`, 'perdido', pole && this.oficial === 1 ? `${codeOf(pole)} ${fmtTime(pole.bestLap)}` : '', 3); this.oficial = v.oficial;
    if (setor && v.previsto) { const k = (car.sector + 2) % 3, d = v.set[k]; if (d === d) hud.flash(sinal(d, 3), d <= 0 ? 'ganha' : 'perde', this.so ? '' : v.lugar > 1 ? diz`a ficar em ${ord(v.lugar)}` : d <= 0 ? diz('a caminho da pole') : diz('a pole continua tua'), 2); }
  }

  /** Texto da tecla das boxes: só serve quando já há um tempo com que ficar. */
  tecla(sim, car) {
    const pode = sim.quali && car.bestLap > 0 && !car.finished, { bx } = this.hud.el; setClass(bx, 'fora', !pode); setClass(bx, 'escolhe', pode && car.lapTime < 12);
    return !pode ? '' : this.so ? diz('Ficar com este tempo') : diz`Ficar em ${ord(this.oficial || car.position)}`;
  }

  /** Aviso a meio do ecrã: [título, texto, estilo] ou nada. */
  aviso(sim, car, mau) {
    const pode = car.bestLap > 0; if (pode && this.opcao.n !== this.oficial) this.opcao = { n: this.oficial, kids: [this.hud.chamaBoxes(), this.so ? diz('fica com este tempo') : diz`fica com o ${ord(this.oficial)} lugar`] };
    if (mau) return [mau, pode ? this.opcao.kids : car.lap < sim.laps ? diz('Na próxima volta tens o carro novo') : diz('Leva-o até à meta'), 'aviso'];
    if (car.lap === 0) { const T = sim.quali?.control.best.lap; return [diz('1.ª tentativa'), T < 1e4 ? diz`Tempo a bater: ${fmtTime(T)}` : diz('Dá o teu melhor!'), 'nota']; }
    if (car.lap > 1 && car.lapTime > 3.7 && car.lapTime < 11) return [diz`${car.lap}.ª tentativa`, pode ? this.opcao.kids : diz('Esta é que conta!'), 'nota'];
    return null;
  }
}
