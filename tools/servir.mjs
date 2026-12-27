// Servidor estático mínimo para jogar: node tools/servir.mjs [porta]. Serve dist/ e abre o browser.
import { createServer } from 'node:http';
import { appendFileSync, createReadStream, existsSync, readdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { homedir, loadavg } from 'node:os';

const root = resolve(process.env.RAIZ || fileURLToPath(new URL('../dist', import.meta.url))), port = +(process.argv[2] || 8017);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.bin': 'application/octet-stream', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wasm': 'application/wasm' };
if (!existsSync(join(root, 'index.html'))) { console.error('Falta compilar o jogo: npm run build'); process.exit(1); }
// Modo de desempenho do sistema só enquanto o jogo está aberto: a página dá sinal de 15 em 15 s; sem sinal durante 40 s (ou se este servidor fechar) o pedido
// é largado e o computador volta sozinho ao modo em que estava. No modo equilibrado este portátil limita processador + gráfica a 22 W e o jogo fica lento.
let dono = null, sinal = 0;
function energia() {
  sinal = Date.now(); if (dono || process.env.SEM_ENERGIA || !existsSync('/usr/bin/powerprofilesctl')) return;
  const p = (dono = spawn('/usr/bin/powerprofilesctl', ['launch', '--profile', 'performance', '--reason', 'APEX 17 aberto', 'cat'], { stdio: ['pipe', 'ignore', 'ignore'] })); p.stdin.on('error', () => {}); // "cat" acaba quando o tubo fecha
  const fim = () => { if (dono === p) dono = null; clearInterval(t); }, t = setInterval(() => { if (Date.now() - sinal > 40000) p.stdin.end(); }, 5000); p.on('exit', fim); p.on('error', fim);
}
// Resumo de fluidez enviado pelo jogo, com o estado do computador nesse momento: uma linha por cada 10 s de corrida em medidas.jsonl.
const MEDIDAS = process.env.MEDIDAS || fileURLToPath(new URL('../medidas.jsonl', import.meta.url)), le = (f) => { try { return +readFileSync(f, 'utf8'); } catch { return 0; } };
const quente = (() => { try { const d = readdirSync('/sys/class/thermal').find((z) => { try { return readFileSync(`/sys/class/thermal/${z}/type`, 'utf8').trim() === 'x86_pkg_temp'; } catch { return false; } }); return d ? `/sys/class/thermal/${d}/temp` : ''; } catch { return ''; } })();
const relogio = (() => { try { return readdirSync('/sys/class/drm').filter((c) => /^card\d+$/.test(c)).map((c) => `/sys/class/drm/${c}/gt/gt0/rps_act_freq_mhz`).find((f) => existsSync(f)) || ''; } catch { return ''; } })();
function medida(b) { try { const m = JSON.parse(b); if (existsSync(MEDIDAS) && statSync(MEDIDAS).size > 3e6) renameSync(MEDIDAS, MEDIDAS + '.1'); appendFileSync(MEDIDAS, JSON.stringify({ h: new Date().toTimeString().slice(0, 8), graus: Math.round(le(quente) / 1000), grafMHz: le(relogio), carga: +loadavg()[0].toFixed(1), ...m }) + '\n'); } catch { /* resumo estragado: ignora */ } }
const server = createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/vivo') { energia(); res.writeHead(204).end(); return; }
  if (req.method === 'POST' && req.url === '/medida') { let b = ''; req.on('data', (d) => { if (b.length < 20000) b += d; }); req.on('end', () => { medida(b); res.writeHead(204).end(); }); return; }
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)), f = join(root, p.endsWith('/') ? p + 'index.html' : p);
  if (!f.startsWith(root) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end('404'); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream', 'Content-Length': statSync(f).size, 'Cache-Control': 'no-cache' }); createReadStream(f).pipe(res);
});
const url = `http://127.0.0.1:${port}/`, open = () => { if (!process.argv.includes('--sem-browser')) abre(); };
// Abre o jogo numa janela só dele, num grupo com 10x mais peso no processador e memória protegida: se o computador estiver ocupado com outras coisas, são elas que esperam.
function abre() {
  const chrome = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((f) => existsSync(f)), grupo = existsSync('/usr/bin/systemd-run');
  const simples = () => spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref(); if (!chrome) return simples();
  const args = [chrome, `--app=${url}`, `--user-data-dir=${join(homedir(), '.local/share/apex17')}`, '--no-first-run', '--no-default-browser-check', '--start-maximized', '--autoplay-policy=no-user-gesture-required'];
  if (grupo) args.unshift('/usr/bin/systemd-run', '--user', '--scope', '--collect', '--quiet', '-p', 'CPUWeight=1000', '-p', 'MemoryLow=2G', '--');
  const p = spawn(args[0], args.slice(1), { stdio: 'ignore', detached: true }); p.on('error', simples); p.unref();
}
server.on('error', (e) => { if (e.code === 'EADDRINUSE') { console.log(`O jogo já está aberto em ${url}`); open(); } else throw e; });
server.listen(port, '127.0.0.1', () => { console.log(`APEX 17 em ${url}  (Ctrl+C para fechar)`); open(); });
