// Aviso "Roda o telemóvel": tapa tudo enquanto o ecrã está ao alto. O jogo fica parado por baixo e continua quando se volta a deitar.
import { h, svg } from './util.js';
import { APARELHO } from '../core/aparelho.js';
import { diz } from '../core/lingua.js';

const FOLGA = 700; // ms entre deitar o telemóvel e o jogo voltar a andar: tempo de pôr os polegares no sítio

/** aoMudar(alto): chamado quando o jogo tem de parar (true) e quando pode continuar (false). Devolve { alto }. */
export function vigiaRotacao(aoMudar) {
  const mq = matchMedia('(orientation: portrait)'), estado = { alto: false }; let t = 0;
  const el = h('div', { id: 'roda', role: 'alert' },
    svg('svg', { viewBox: '0 0 120 120', 'aria-hidden': true }, svg('path', { class: 'r-seta', d: 'M22 52A42 42 0 0 1 60 16M60 6 74 17 60 28' }), svg('g', { class: 'r-tel' }, svg('rect', { x: 39, y: 34, width: 42, height: 74, rx: 7 }), svg('path', { d: 'M55 100h10' }))),
    h('b', {}, APARELHO.telefone ? diz('Roda o telemóvel') : diz('Roda o tablet')), h('p', {}, diz('O jogo é com o ecrã deitado.')));
  document.body.append(el);
  const ve = () => {
    clearTimeout(t); el.classList.toggle('on', mq.matches);
    if (mq.matches) { if (!estado.alto) { estado.alto = true; document.activeElement?.blur?.(); aoMudar(true); } } else if (estado.alto) t = setTimeout(() => { estado.alto = false; aoMudar(false); }, FOLGA);
  };
  mq.addEventListener('change', ve); ve(); return estado;
}
