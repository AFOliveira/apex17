import { KEYS } from '../core/config.js';

// navegação: as teclas de condução de cada jogador (sempre lidas de KEYS); as setas servem de alternativa em todos os menus
export const NAV = { ArrowUp: ['up', 1], ArrowDown: ['down', 1], ArrowLeft: ['left', 1], ArrowRight: ['right', 1], NumpadEnter: ['ok', 1], Escape: ['back', -1], Backspace: ['back', -1] };
KEYS.forEach((K, p) => { for (const a of ['up', 'down', 'left', 'right']) NAV[K[a]] = [a, p]; NAV[K.boost] = ['ok', p]; });
