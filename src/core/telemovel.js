// O que o telemóvel tem a mais no arranque: ecrã completo ao primeiro toque, app instalável, descarga adiantada e jogo sem rede. No computador não faz nada.
import { APARELHO } from './aparelho.js';
import { precarrega } from './assets.js';
import { resolveLighting } from './lighting.js';
import { liga, dicaInstalar } from './ecraTodo.js';
import { regista, guardaTudo } from './guardaRede.js';

if (APARELHO.movel && typeof document !== 'undefined') liga();
/** Jogo pronto. No menu, vai buscando já o que a corrida precisa. */
export function jogoPronto(modo, ceu) {
  if (!APARELHO.movel) return; regista();
  if (modo === 'menu') { precarrega(ceu, resolveLighting(ceu).hdri); setTimeout(dicaInstalar, 1500); }
}
/** A corrida começou: já se sabe tudo o que é preciso para jogar sem rede. */
export function emCorrida() { if (APARELHO.movel) setTimeout(guardaTudo, 5000); }
