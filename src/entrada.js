// Porta de entrada: o menu, sem nada de 3D (uns 60 KB). Aparece logo que a página abre e já se pode escolher; o motor do jogo (main.js), o carro, a garagem e o
// circuito vão chegando por trás. Se a pessoa for mais rápida do que a internet, a escolha fica guardada e a corrida começa assim que o motor chegar.
import { GameUI } from './ui/index.js';
import { vigiaRotacao } from './ui/roda.js';
import { circuito } from './core/circuits.js';
import { APARELHO } from './core/aparelho.js';
import { Amigos } from './rede/amigos.js';
import { liga } from './core/ecraTodo.js';
import { diz } from './core/lingua.js';
import { abriu } from './core/conta.js';

const query = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
if (APARELHO.movel) { document.documentElement.classList.add('movel'); liga(); } // telemóvel: ecrã completo ao primeiro toque

export const settings = {
  players: [{ name: diz('Jogador 1'), teamIndex: 0 }, { name: diz('Jogador 2'), teamIndex: 1 }],
  laps: 3, difficulty: 'facil', sky: 'tarde', split: 'horizontal', quality: 'auto', volume: 0.8, session: 'corrida', regras: 'fia', circuito: 'cabo',
  volante: 'polegar', acelera: 'pedal', // só no telemóvel: 'polegar' | 'inclinar' e 'pedal' | 'sozinho'
};
export const amigos = new Amigos(APARELHO.movel);

/** O que a porta e o motor sabem um do outro. motor: { vista(v), som(nome), acao(a, v), rodou(alto) }, quando main.js estiver pronto. */
export const porta = { motor: null, vista: null, menu: null, escolheu: false, tocou: false, rotacao: null };
export const ui = new GameUI($('ui'), { onSound: (n) => porta.motor?.som(n), settings, onAcao: (a, v) => porta.motor?.acao(a, v) });
/** Abre o menu. A última vista pedida (ecrã, equipas e opções) fica em porta.vista para quando houver garagem. */
export function abreMenu() {
  porta.escolheu = false; const p = ui.showMenu(settings, { onPreview: (v) => { porta.vista = v; porta.motor?.vista(v); }, amigos });
  return p.then((s) => { porta.escolheu = true; if (!porta.motor) { ui.showLoading(circuito(s.circuito)); ui.setLoading(0.02, diz('A ligar os motores')); } return s; });
}

export async function ecraInteiro() { try { if (document.fullscreenElement) await document.exitFullscreen(); else { await document.documentElement.requestFullscreen(); await navigator.keyboard?.lock?.(['Escape']); } } catch { /* o browser pode recusar */ } }
export function fatal(msg) { const a = $('aviso'); a.textContent = msg; a.hidden = false; }

addEventListener('keydown', (e) => { if (e.code === 'KeyF' && !e.repeat && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) ecraInteiro(); });
for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, () => { porta.tocou = true; }, { once: true, capture: true, passive: true }); // o som só pode começar depois de alguém tocar em alguma coisa
if (APARELHO.movel) porta.rotacao = vigiaRotacao((alto) => { if (!alto) ui.resize(); porta.motor?.rodou(alto); });

if (query.has('auto')) { ui.showLoading(circuito(query.get('circuito') || settings.circuito)); ui.setLoading(0.02, diz('A ligar os motores')); } else porta.menu = abreMenu(); // ?auto: arranque direto para testes (main.js)
if (!query.has('auto') || query.get('conta') === '1') abriu();
$('porta')?.remove(); // o título que vinha escrito na página, igual ao do menu

// Motor: só depois de o menu estar desenhado, para não lhe tirar internet nem processador.
requestAnimationFrame(() => setTimeout(() => {
  globalThis.__motor?.(); // pede de uma vez todos os ficheiros do motor (vite.config.js), em vez de um atrás do outro
  import('./main.js').catch((e) => { console.error(e); fatal(diz('Não foi possível carregar o jogo. Vê se tens internet e volta a carregar a página.')); });
}));
