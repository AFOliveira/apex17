// Quadro mundial: ver e apagar tempos (precisa do login da Cloudflare).
//   node tools/tempos.mjs                 os últimos 30 a entrar        node tools/tempos.mjs cabo     os 30 melhores do Cabo
//   APAGA=12,15 node tools/tempos.mjs     apaga as linhas 12 e 15       APAGA=12 TUDO=1 …              apaga tudo o que esse aparelho lá pôs
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const pede = (sql) => { const t = execFileSync('npx', ['--yes', 'wrangler', 'd1', 'execute', 'apex17', '--remote', '--json', '--config', 'cloudflare/wrangler.jsonc', '--command', sql], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' } }); return JSON.parse(t.slice(t.indexOf('[')))[0].results; };
const c = (process.argv[2] || '').replace(/[^a-z]/g, ''), ns = (process.env.APAGA || '').split(',').map(Number).filter((n) => n > 0 && Number.isInteger(n)), volta = (t) => `${Math.floor(t / 60000)}:${((t % 60000) / 1000).toFixed(3).padStart(6, '0')}`;
const mostra = (l) => { for (const x of l) console.log(`${String(x.n).padStart(5)}  ${x.circuito.padEnd(12)} ${x.modo === 'f' ? 'fácil' : 'normal'}  ${x.iniciais}  ${volta(x.tempo).padStart(9)}  ${(x.pais || '--')}  ${x.aparelho.padEnd(9)}  ${new Date(x.quando * 1000).toLocaleString('pt-PT')}`); if (!l.length) console.log('Nada.'); };
if (ns.length) { const onde = process.env.TUDO ? `ficha IN (SELECT ficha FROM tempos WHERE n IN (${ns}))` : `n IN (${ns})`; mostra(pede(`SELECT * FROM tempos WHERE ${onde}`)); pede(`DELETE FROM tempos WHERE ${onde}`); console.log('Apagado.'); }
else mostra(pede(c ? `SELECT * FROM tempos WHERE circuito = '${c}' ORDER BY modo DESC, tempo LIMIT 30` : 'SELECT * FROM tempos ORDER BY quando DESC LIMIT 30'));
