// Regista o service worker: só no telemóvel e fora deste computador (?sw=1 força, para testes). Ver src/core/sw.js.
import { APARELHO } from './aparelho.js';
import { moradasLeves } from './assets.js';

const casa = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname), sim = import.meta.env?.PROD && APARELHO.movel && 'serviceWorker' in navigator && (!casa || new URLSearchParams(location.search).get('sw') === '1');
let feito = false;
export function regista() {
  if (APARELHO.movel) { const l = document.createElement('link'); l.rel = 'manifest'; l.href = new URL('manifest.webmanifest', document.baseURI).href; const c = document.createElement('meta'); c.name = 'theme-color'; c.content = '#07080a'; document.head.append(l, c); } // só aqui: no computador a página fica igual
  if (sim) navigator.serviceWorker.register(new URL('sw.js', document.baseURI), { updateViaCache: 'none' }).catch((e) => console.warn('sem modo offline', e?.message));
}
/** Depois de a primeira corrida arrancar: guarda tudo o que foi preciso, para o jogo passar a abrir sem rede. */
export async function guardaTudo() {
  if (!sim || feito) return; feito = true;
  try { const r = await navigator.serviceWorker.ready, usados = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(new URL('./', document.baseURI).href)); r.active?.postMessage({ guarda: [...new Set([...usados, ...moradasLeves()])] }); navigator.storage?.persist?.().catch(() => {}); } catch { /* fica para a próxima corrida */ feito = false; }
}
