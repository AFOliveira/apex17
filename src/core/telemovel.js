// O que o telemóvel tem a mais no arranque: app instalável e jogo sem rede. No computador não faz nada. (O ecrã completo ao primeiro toque liga-se em entrada.js.)
import { APARELHO } from './aparelho.js';
import { dicaInstalar } from './ecraTodo.js';
import { regista, guardaTudo } from './guardaRede.js';

/** Jogo pronto. */
export function jogoPronto(modo) { if (!APARELHO.movel) return; regista(); if (modo === 'menu') setTimeout(dicaInstalar, 1500); }
/** A corrida começou: já se sabe tudo o que é preciso para jogar sem rede. */
export function emCorrida() { if (APARELHO.movel) setTimeout(guardaTudo, 5000); }
