// O que um telemóvel faz à página a meio do jogo e que não pode deitar fora a corrida. Num computador não faz nada.
import { APARELHO } from './aparelho.js';
// Antes do iOS 16.4 não há telas fora do ecrã; uma tela normal serve para o mesmo (ler os píxeis das texturas da estrada).
// Também não há VideoFrame, e a three pergunta por ele sem ver primeiro se existe.
if (typeof OffscreenCanvas === 'undefined' && typeof document !== 'undefined') globalThis.OffscreenCanvas = function (width, height) { return Object.assign(document.createElement('canvas'), { width, height }); };
if (typeof VideoFrame === 'undefined') globalThis.VideoFrame = class {};
const tecla = (code) => dispatchEvent(new KeyboardEvent('keydown', { code })), escape = () => tecla('Escape');

export function protege(G) {
  if (!APARELHO.movel) return;
  // Voltar atrás (dedo a deslizar da borda no iPhone, botão ou gesto no Android): uma entrada a mais no histórico apanha-o. Em corrida fica em pausa, nos menus
  // recua um ecrã (no título não faz nada: ali qualquer tecla avança). O browser só respeita entradas postas depois de um toque; dois gestos seguidos, sem tocar no jogo pelo meio, saem mesmo.
  let posta = !!history.state?.apex; const poe = () => { if (posta) return; posta = true; try { history.pushState({ apex: 1 }, ''); } catch { /* o browser limita as entradas por minuto */ } };
  for (const e of ['touchend', 'click']) addEventListener(e, poe, { capture: true, passive: true });
  addEventListener('popstate', () => { posta = !!history.state?.apex; if (!G.paused && (G.mode === 'menu' && G.ui.menu?.screen !== 'titulo' || G.mode === 'race' || G.mode === 'replay')) escape(); });
  // Saltar a apresentação com um toque: o Safari do iPhone não gera 'click' ao tocar na tela, só em botões e ligações.
  addEventListener('touchend', () => { if (G.mode === 'intro') tecla('Space'); }, { passive: true });
  // Ao rodar, o iPhone avisa antes de o tamanho novo estar certo: volta a medir quando já assentou.
  addEventListener('orientationchange', () => { for (const ms of [250, 900]) setTimeout(() => dispatchEvent(new Event('resize')), ms); });
}
