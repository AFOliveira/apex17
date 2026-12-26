// Telemóvel: ecrã completo, ao baixo e sempre aceso. Onde o browser não deixar (iPhone fora do ecrã principal), não faz nada e não dá erro.
import { APARELHO } from './aparelho.js';
import { diz } from './lingua.js';

const doc = document, raiz = doc.documentElement, pede = raiz.requestFullscreen || raiz.webkitRequestFullscreen;
let quero = false, luz = null, aPedir = false, ligado = false;
const cheio = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement);

/** O bloqueio de ecrã aceso perde-se sempre que a página sai da frente: volta a pedir-se no regresso. */
async function acende() { if (!quero || doc.hidden || (luz && !luz.released) || !navigator.wakeLock) return; try { luz = await navigator.wakeLock.request('screen'); if (!quero) luz.release(); } catch { /* pouca bateria ou sem permissão */ } }
async function aoBaixo() { try { await screen.orientation?.lock?.('landscape'); } catch { /* só há em ecrã completo e no Android */ } }

/** Tem de ser chamado dentro de um toque (touchend ou click). Pode chamar-se as vezes que for preciso. */
export async function entra() {
  quero = true; acende(); if (aPedir) return;
  if (pede && !cheio() && !APARELHO.instalado) { aPedir = true; try { await pede.call(raiz, { navigationUI: 'hide' }); } catch { /* recusado: fica para o próximo toque */ } finally { aPedir = false; } }
  if (cheio() || APARELHO.instalado) await aoBaixo();
}
export async function sai() {
  quero = false; try { await luz?.release(); } catch { /* já largado */ } luz = null;
  try { screen.orientation?.unlock?.(); } catch { /* não havia */ } try { if (cheio()) await (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc); } catch { /* já saiu */ }
}
/** Liga os toques: entra no primeiro e, se o ecrã completo se perder (gesto de voltar, chamada, outra app), volta a entrar no seguinte. */
export function liga() {
  if (ligado) return; ligado = true; let parou = false;
  for (const e of ['touchend', 'click']) addEventListener(e, () => { if (!parou && (!quero || !cheio())) entra(); }, { capture: true, passive: true });
  doc.addEventListener('visibilitychange', acende); liga.para = () => { parou = true; return sai(); };
}

/** iPhone no Safari: não há ecrã completo para páginas. Diz uma única vez como pôr o jogo no ecrã principal, onde já abre sem barras. */
export function dicaInstalar() {
  if (!APARELHO.ios || APARELHO.instalado || pede) return; const K = 'apex17.dicaEcra'; try { if (localStorage.getItem(K)) return; localStorage.setItem(K, '1'); } catch { return; }
  const d = doc.createElement('div'); d.setAttribute('role', 'status'); d.className = 'dica-ecra';
  d.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3.5M8 7l4-3.8L16 7M7 10.5H5.5v10h13v-10H17"/></svg>' + diz('<p>Para jogar em ecrã completo: toca em <b>Partilhar</b> e em <b>Adicionar ao ecrã principal</b>.</p>') + '<button type="button" aria-label="' + diz('Fechar') + '">✕</button>';
  const st = doc.createElement('style'); st.textContent = '.dica-ecra{position:fixed;z-index:60;left:50%;top:calc(10px + env(safe-area-inset-top));transform:translateX(-50%);display:flex;align-items:center;gap:12px;box-sizing:border-box;max-width:min(560px,calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right)));padding:4px 4px 4px 16px;border-radius:12px;background:#f3f5f7;color:#0b0d10;font:500 15px/1.35 "Apex Texto",system-ui,sans-serif;box-shadow:0 8px 30px #000a}.dica-ecra svg{flex:none}.dica-ecra p{margin:0}.dica-ecra button{flex:none;width:44px;height:44px;border:0;background:none;color:inherit;font:18px system-ui}';
  // quem segue para o menu não fica com ela à frente: sai ao primeiro toque, passados 4 s
  const t0 = performance.now(), fecha = () => { d.remove(); st.remove(); removeEventListener('touchend', toque); }, toque = () => setTimeout(fecha, Math.max(0, 4000 - performance.now() + t0));
  d.querySelector('button').addEventListener('click', fecha); addEventListener('touchend', toque, { passive: true }); setTimeout(fecha, 14000); doc.head.append(st); doc.body.append(d);
}
