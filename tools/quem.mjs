// Quem jogou na net: node tools/quem.mjs [dias]   (7 por omissão; precisa do login da Cloudflare: npx wrangler login)
//   LIMPA=1 node tools/quem.mjs   apaga as visitas de teste (?conta=1)
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dias = Math.max(1, Math.min(366, Math.round(+process.argv[2] || 7))), raiz = fileURLToPath(new URL('..', import.meta.url));
const pede = (sql) => { const t = execFileSync('npx', ['--yes', 'wrangler', 'd1', 'execute', 'apex17', '--remote', '--json', '--config', 'cloudflare/wrangler.jsonc', '--command', sql], { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' } }); return JSON.parse(t.slice(t.indexOf('[')))[0].results; };
if (process.env.LIMPA) { pede("DELETE FROM visitas WHERE origem = 'teste'"); console.log('Visitas de teste apagadas.'); process.exit(); }

const l = pede(`SELECT * FROM visitas WHERE abriu > unixepoch() - ${dias * 86400} AND origem <> 'teste' ORDER BY abriu`), dia = (v) => new Date(v.abriu * 1000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const jogou = (v) => v.segundos >= 10, pessoas = (a) => new Set(a.map((v) => v.pessoa)).size, soma = (a, k) => a.reduce((s, v) => s + v[k], 0), min = (s) => (s < 60 ? `${s} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);
const meio = (a) => (a.length ? min([...a].sort((x, y) => x - y)[a.length >> 1]) : '–'), pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');
const linha = (n, v) => console.log(`  ${n.padEnd(30)} ${v}`), paises = new Intl.DisplayNames(['pt-PT'], { type: 'region' }), pais = (c) => { try { return paises.of(c); } catch { return c || 'desconhecido'; } };
const NOMES = { pc: 'computador', telemovel: 'telemóvel', tablet: 'tablet', pt: 'português', en: 'inglês', '': 'direto ou app' };
const tabela = (titulo, chave, nome = (x) => NOMES[x] ?? x) => { const g = Map.groupBy(l, chave); console.log(`\n${titulo.padEnd(32)} abriram  jogaram`); for (const [k, a] of [...g].sort((x, y) => pessoas(y[1]) - pessoas(x[1])).slice(0, 12)) console.log(`  ${nome(k).padEnd(30)} ${String(pessoas(a)).padStart(7)}  ${String(pessoas(a.filter(jogou))).padStart(7)}`); };

if (!l.length) { console.log(`Ainda ninguém abriu o jogo nos últimos ${dias} dias (ou a contagem começou agora).`); process.exit(); }
const j = l.filter(jogou); console.log(`APEX 17, últimos ${dias} dias (jogar = conduzir 10 segundos ou mais)\n`);
linha('Pessoas que abriram', pessoas(l)); linha('Pessoas que jogaram', `${pessoas(j)} (${pct(pessoas(j), pessoas(l))})`); linha('Partidas começadas', soma(l, 'partidas')); linha('Partidas até ao fim', `${soma(l, 'acabadas')} (${pct(soma(l, 'acabadas'), soma(l, 'partidas'))})`);
linha('Tempo a conduzir, ao todo', min(soma(l, 'segundos'))); linha('Tempo por visita (a do meio)', meio(j.map((v) => v.segundos))); linha('Partidas com amigos na net', soma(l, 'amigos')); linha('Partidas a dois no teclado', soma(l, 'dois')); linha('Entraram por um convite', pessoas(l.filter((v) => v.convite)));
linha('Saíram antes de o 3D aparecer', l.filter((v) => !v.pronto).length); linha('Espera pelo 3D (a do meio)', meio(l.filter((v) => v.pronto).map((v) => v.pronto)));
tabela('Por dia', dia, (x) => x); tabela('País', (v) => v.pais, pais); tabela('Aparelho', (v) => v.aparelho); tabela('De onde vieram', (v) => v.origem); tabela('Circuito (o último)', (v) => v.circuito || '–', (x) => x);
console.log('\nA mesma pessoa conta uma vez por dia e por aparelho.');
