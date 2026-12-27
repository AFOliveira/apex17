// Contagem de quem joga, só na versão da net: uma linha por cada vez que a página abre, com o que se fez nessa visita (partidas, minutos a conduzir…).
// Não vão nomes, não se guarda nada no aparelho (nem cookies) e o número da visita é sorteado e esquecido ao fechar a página. Ver cloudflare/conta.js e tools/quem.mjs.
import { APARELHO } from './aparelho.js';
import { LINGUA } from './lingua.js';

const q = new URLSearchParams(location.search), teste = q.get('conta') === '1', liga = !!import.meta.env?.PROD && (teste || (/\.(com|dev)$/.test(location.hostname) && !navigator.webdriver));
const origem = () => { try { const h = new URL(document.referrer).hostname; return h === location.hostname ? '' : h; } catch { return ''; } };
const v = { id: '', ap: APARELHO.telefone ? 'telemovel' : APARELHO.movel ? 'tablet' : 'pc', lg: LINGUA, de: teste ? 'teste' : origem(), convite: q.has('sala') ? 1 : 0, pronto: 0, partidas: 0, acabadas: 0, segundos: 0, amigos: 0, dois: 0, juntos: 0, circuito: '' };
let mandado = '', andou = 0, marco = 10;

function manda() {
  if (!liga || !v.id) return; v.segundos = Math.round(andou); const t = JSON.stringify(v); if (t === mandado) return; mandado = t;
  try { if (!navigator.sendBeacon?.('/conta', t)) fetch('/conta', { method: 'POST', body: t, keepalive: true }).catch(() => {}); } catch { /* a contagem nunca pode estragar o jogo */ }
}
/** O menu está à vista. */
export function abriu() {
  if (!liga || v.id) return; v.id = [...crypto.getRandomValues(new Uint8Array(9))].map((b) => b.toString(16).padStart(2, '0')).join(''); manda();
  addEventListener('pagehide', manda); document.addEventListener('visibilitychange', () => { if (document.hidden) manda(); }); // nos telemóveis, muitas vezes é o último sinal
}
/** O carro em 3D apareceu e já se pode correr: segundos desde que a página abriu. */
export function pronto() { v.pronto = Math.max(1, Math.round(performance.now() / 1000)); manda(); }
/** juntos: pessoas na corrida de amigos (0 se não for). */
export function partida({ circuito, jogadores, juntos }) { v.partidas++; v.circuito = circuito; if (jogadores > 1) v.dois++; if (juntos) { v.amigos++; v.juntos = Math.max(v.juntos, juntos); } manda(); }
/** Só conta o tempo com o carro mesmo a andar: quem abre uma corrida e se vai embora não jogou. */
export function anda(dt, velocidade) { if (velocidade > 3 && (andou += dt) >= marco) { marco += 30; manda(); } } // aos 10 s e depois de 30 em 30: fechar a página nem sempre deixa mandar o último aviso
export function acabou() { v.acabadas++; manda(); }
