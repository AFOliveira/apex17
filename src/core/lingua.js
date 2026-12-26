// Língua do jogo: português ou inglês. As frases ficam escritas em português no código, dentro de diz(…); ingles.js tem a tradução de cada uma.
//   diz('Voltar')              diz`Volta ${n} de ${m}` → procura 'Volta {0} de {1}'          diz('Curvas#carro') → o que vem depois de # só distingue frases iguais
// Escolhe-se uma vez, no arranque: ?lang=en ou ?lang=pt na morada, depois o que a pessoa escolheu no menu, depois a língua do computador, que o browser diz por ordem de preferência. Quem não tem nem uma nem outra vê inglês.
import { INGLES } from './ingles.js';

const jan = typeof window !== 'undefined' && typeof location !== 'undefined' ? window : null, CHAVE = 'apex17.lingua', serve = (l) => (l === 'pt' || l === 'en' ? l : '');
function escolhe() {
  if (!jan) return 'pt'; let guardada = ''; try { guardada = localStorage.getItem(CHAVE); } catch { /* sem armazenamento */ }
  const linguas = navigator.languages?.length ? navigator.languages : [navigator.language || ''], dele = linguas.map((l) => l.slice(0, 2).toLowerCase()).find(serve); // a primeira da lista que o jogo tenha
  return serve(new URLSearchParams(location.search).get('lang')) || serve(guardada) || (document.documentElement.lang === 'en' ? 'en' : dele || 'en');
}
export const LINGUA = escolhe(), EN = LINGUA === 'en';
if (jan) document.documentElement.lang = EN ? 'en' : 'pt-PT';

const sem = (s) => { const i = s.indexOf('#'); return i < 0 ? s : s.slice(0, i); };
export function diz(s, ...v) {
  if (typeof s === 'string') return EN ? INGLES[s] ?? sem(s) : sem(s);
  let k = s[0]; for (let i = 0; i < v.length; i++) k += `{${i}}` + s[i + 1];
  return (EN ? INGLES[k] ?? k : k).replace(/\{(\d)\}/g, (_, i) => v[i]);
}
/** Nome que o jogo deu a quem não escreveu nenhum ("Jogador 1"), numa língua ou na outra. */
export const semNome = (n) => /^\s*(jogador|player)\s*\d?\s*$/i.test(n || '');
/** Muda de língua: guarda a escolha e abre o jogo outra vez, já com tudo traduzido. */
export function mudaLingua() {
  try { localStorage.setItem(CHAVE, EN ? 'pt' : 'en'); } catch { /* sem armazenamento */ } const u = new URL(location.href); u.searchParams.delete('lang'); if (u.href === location.href) location.reload(); else location.replace(u.href);
}
