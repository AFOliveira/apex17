#!/usr/bin/env node
// App de telemóvel: instala-se, abre sem rede depois da primeira corrida e nunca fica presa na versão antiga.
//   npx vite build --outDir <a>; VITE_MARCAS=inventadas npx vite build --outDir <b>; node tools/semrede.mjs <a> <b> [porto]
import puppeteer from 'puppeteer-core'; import { createServer } from 'node:http'; import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'; import os from 'node:os'; import { extname, join, normalize, resolve } from 'node:path';
import { vez } from './fila.mjs';
const [a, b, porto = '8034'] = process.argv.slice(2), base = `http://127.0.0.1:${porto}/`, dorme = (ms) => new Promise((r) => setTimeout(r, ms)), entrada = (d) => /src="\.\/(assets\/index-[^"]+)"/.exec(readFileSync(join(d, 'index.html'), 'utf8'))[1];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
let raiz = resolve(a), rede = true, pedidos = 0;
const servidor = createServer((req, res) => {
  if (!rede) { req.socket.destroy(); return; } pedidos++; const p = normalize(decodeURIComponent(new URL(req.url, base).pathname)), f = join(raiz, p.endsWith('/') ? p + 'index.html' : p); if (req.method !== 'GET' || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream', 'Cache-Control': /^\/(assets|m)\//.test(p) ? 'public, max-age=31536000, immutable' : 'no-cache' }).end(readFileSync(f));
});
let falhas = 0; const ok = (n, v, x = '') => { if (!v) falhas++; console.log(v ? 'ok   ' : 'FALHA', n, x); };
await vez('semrede'); await new Promise((r) => servidor.listen(+porto, '127.0.0.1', r)); setTimeout(() => { console.log('FALHOU: passou o tempo'); process.exit(1); }, 110000).unref();
const perfil = mkdtempSync(os.tmpdir() + '/apex17-semrede-'), n = await puppeteer.launch({ userDataDir: perfil, executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 60000, defaultViewport: { width: 844, height: 390, deviceScaleFactor: 1, isMobile: true, hasTouch: true, isLandscape: true }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output'] });
const abre = async (q) => { const p = await n.newPage(); p.on('pageerror', (e) => console.log('  ERRO', String(e).slice(0, 200))); p.on('console', (m) => { if (/sem versão|desligad|provisório em vez|sem modo/.test(m.text())) console.log('  AVISO', m.text().slice(0, 200)); }); await p.goto(`${base}?movel=1&sw=1${q}`, { waitUntil: 'domcontentloaded' }); return p; };
const versao = (p) => p.evaluate(() => document.querySelector('script[type=module][src]')?.getAttribute('src').slice(2)), caches_ = (p) => p.evaluate(async () => Object.fromEntries(await Promise.all((await caches.keys()).map(async (k) => [k, (await (await caches.open(k)).keys()).length]))));
try {
  let p = await abre(''); await p.waitForFunction('window.__READY__', { timeout: 40000 }); await dorme(500);
  const c = await p.createCDPSession(), m = await c.send('Page.getAppManifest'), e = await c.send('Page.getInstallabilityErrors').catch(() => null); ok('manifesto lido sem erros', m.url && !m.errors.length, m.errors.map((x) => x.message).join('; ')); ok('instalável', e && !e.installabilityErrors.length, JSON.stringify(e?.installabilityErrors));
  await p.touchscreen.tap(422, 195); await dorme(700); const ec = await p.evaluate(() => ({ cheio: !!document.fullscreenElement, som: __game.audio.ctx?.state })); ok('primeiro toque: ecrã completo e som', ec.cheio && ec.som === 'running', JSON.stringify(ec)); await p.close();
  p = await abre('&auto&skip&players=1&circuito=spa'); await p.waitForFunction('window.__game && __game.mode === "race"', { timeout: 60000 }); await p.evaluate(() => new Promise((r) => { navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.guardado) r(); }); setTimeout(r, 20000); })); console.log('  cache:', JSON.stringify(await caches_(p))); await p.close();
  rede = false; servidor.closeAllConnections(); pedidos = 0;
  p = await abre('&auto&skip&players=1&circuito=spa&sky=sunset'); await p.waitForFunction('window.__game && __game.mode === "race"', { timeout: 45000 }); ok('sem rede: abre e corre, com outro céu', (await versao(p)) === entrada(a)); await p.close();
  rede = true; raiz = resolve(b); p = await abre(''); ok('versão nova logo na primeira visita', (await versao(p)) === entrada(b), await versao(p)); await p.waitForFunction('window.__READY__', { timeout: 40000 }); await p.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.waiting, { timeout: 15000, polling: 300 }); await p.close(); await dorme(1200);
  p = await abre(''); await p.waitForFunction('window.__READY__', { timeout: 40000 }); await dorme(500); const k = await caches_(p); ok('caches antigas apagadas', Object.keys(k).length === 2, JSON.stringify(k)); const velhos = await p.evaluate(async (v) => (await (await caches.open('apex17-ficheiros')).keys()).filter((r) => r.url.endsWith(v)).length, entrada(a)); ok('código antigo apagado', velhos === 0); await p.close();
  rede = false; servidor.closeAllConnections(); p = await abre(''); await p.waitForFunction('window.__READY__', { timeout: 40000 }); ok('sem rede: já abre a nova', (await versao(p)) === entrada(b)); await p.close();
} catch (e) { falhas++; console.log('FALHOU', e.message.slice(0, 300)); } finally { await n.close(); rmSync(perfil, { recursive: true, force: true }); }
process.exit(falhas ? 1 : 0);
