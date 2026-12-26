// A gráfica de um telemóvel pode desaparecer a meio (falta de memória, app em segundo plano). Avisa, espera que a página esteja à vista e recarrega sozinha,
// mas no máximo duas vezes em cinco minutos: à terceira para e pede um toque. Uma perda com o jogo à vista liga o modo poupado (ver POUPA em index.js).
import { diz } from '../core/lingua.js';
const JANELA = 5 * 60e3, MAX = 2, CHAVE = 'apex17-perdas', POUPADO = 'apex17-poupa', SEMANA = 7 * 864e5;
const guarda = (a, k, v) => { try { a().setItem(k, v); return true; } catch { return false; } }, le = (a, k) => { try { return a().getItem(k) || ''; } catch { return ''; } }, S = () => sessionStorage, L = () => localStorage;
/** Uma semana depois da última perda volta a experimentar a qualidade normal. */
export const poupado = () => Date.now() - (+le(L, POUPADO) || 0) < SEMANA;

export function trataPerda() {
  const antes = le(S, CHAVE).split(',').map(Number).filter((t) => t && Date.now() - t < JANELA), sabe = guarda(S, CHAVE, [...antes, Date.now()].join(',')), sozinho = sabe && antes.length < MAX; if (!document.hidden) guarda(L, POUPADO, String(Date.now()));
  const cx = document.getElementById('aviso'), recarrega = () => location.reload(); if (!cx) { if (sozinho) recarrega(); return; }
  const p = document.createElement('p'); cx.replaceChildren(p); cx.hidden = false;
  if (sozinho) { p.textContent = diz('O telemóvel ficou sem memória para os gráficos. O jogo volta já.'); const vai = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', vai); setTimeout(recarrega, 1500); }; document.addEventListener('visibilitychange', vai); vai(); return; }
  p.textContent = diz('Os gráficos pararam outra vez. Fecha outras aplicações e tenta de novo.'); const b = document.createElement('button'); b.type = 'button'; b.textContent = diz('Tentar outra vez'); b.style.cssText = 'font:inherit;font-weight:700;padding:14px 28px;margin:12px auto;border:0;background:#ffc800;color:#000;touch-action:manipulation'; b.onclick = () => { guarda(S, CHAVE, ''); recarrega(); }; cx.append(b);
}
