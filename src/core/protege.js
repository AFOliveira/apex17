// O que um telemóvel faz à página a meio do jogo e que não pode deitar fora a corrida. Num computador não faz nada.
import { APARELHO } from './aparelho.js';
const tecla = (code) => dispatchEvent(new KeyboardEvent('keydown', { code })), escape = () => tecla('Escape');

export function protege(G, canvas, aviso) {
  if (!APARELHO.movel) return;
  // Voltar atrás (dedo a deslizar da borda no iPhone, botão ou gesto no Android): uma entrada a mais no histórico apanha-o. Em corrida fica em pausa, nos menus
  // recua um ecrã. O browser só respeita entradas postas depois de um toque; dois gestos seguidos, sem tocar no jogo pelo meio, saem mesmo.
  let posta = !!history.state?.apex; const poe = () => { if (posta) return; posta = true; try { history.pushState({ apex: 1 }, ''); } catch { /* o browser limita as entradas por minuto */ } };
  for (const e of ['touchend', 'click']) addEventListener(e, poe, { capture: true, passive: true });
  addEventListener('popstate', () => { posta = !!history.state?.apex; if (!G.paused && (G.mode === 'menu' || G.mode === 'race' || G.mode === 'replay')) escape(); });
  // Saltar a apresentação com um toque: o Safari do iPhone não gera 'click' ao tocar na tela, só em botões e ligações.
  addEventListener('touchend', () => { if (G.mode === 'intro') tecla('Space'); }, { passive: true });
  // Ao rodar, o iPhone avisa antes de o tamanho novo estar certo: volta a medir quando já assentou.
  addEventListener('orientationchange', () => { for (const ms of [250, 900]) setTimeout(() => dispatchEvent(new Event('resize')), ms); });
  // O sistema pode tirar a gráfica à página (memória, outra aplicação à frente). Quando a devolve, o jogo recarrega; se não a devolver, a imagem ficava parada para sempre.
  let t = 0; const recarrega = () => { if (document.hidden) document.addEventListener('visibilitychange', recarrega, { once: true }); else location.reload(); };
  canvas.addEventListener('webglcontextlost', () => { if (G.mode === 'race' && !G.paused) escape(); aviso('O telemóvel precisou da memória. O jogo já volta…'); clearTimeout(t); t = setTimeout(recarrega, 2500); });
}
