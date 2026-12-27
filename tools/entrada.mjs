#!/usr/bin/env node
// Quanto espera quem abre o link pela primeira vez (cache vazia): até ver alguma coisa, até poder escolher, até o carro em 3D e, a clicar sem parar, até à corrida.
//   node tools/entrada.mjs <pasta da compilação> [pc|movel] [Mbit/s,ms de ida e volta] [pasta para fotos]       CPU=4 abranda o processador; ATE=menu|carro|corrida para mais cedo; PENSA=3000 ms que a pessoa demora em cada ecrã
import puppeteer from 'puppeteer-core'; import { createServer } from 'node:http'; import { brotliCompressSync, constants } from 'node:zlib'; import { existsSync, readFileSync, statSync, mkdirSync } from 'node:fs'; import { extname, join, normalize, resolve } from 'node:path';
import { vez } from './fila.mjs';
const [pasta, aparelho = 'pc', rede = '30,40', fotos] = process.argv.slice(2), raiz = resolve(pasta), [mbps, rtt] = rede.split(',').map(Number), movel = aparelho === 'movel', cpu = +(process.env.CPU || 1), ATE = process.env.ATE || 'corrida', PENSA = +(process.env.PENSA || 400), dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }, br = new Map();
const servidor = createServer((req, res) => { // como a Cloudflare: texto em brotli, ficheiros com impressão digital guardados para sempre
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)), f = join(raiz, p.endsWith('/') ? p + 'index.html' : p); if (req.method !== 'GET' || !f.startsWith(raiz) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end(); if (req.method === 'GET') console.log('  404', p); return; }
  const e = extname(f), texto = /^\.(html|js|css|webmanifest|json|svg)$/.test(e); if (texto && !br.has(f)) br.set(f, brotliCompressSync(readFileSync(f), { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }));
  const b = texto ? br.get(f) : readFileSync(f); res.writeHead(200, { 'Content-Type': MIME[e] || 'application/octet-stream', 'Content-Length': b.length, 'Cache-Control': /^\/(assets|m|p)\//.test(p) ? 'public, max-age=31536000, immutable' : 'no-cache', ...(texto ? { 'Content-Encoding': 'br' } : {}) }).end(b);
});
await vez('entrada'); await new Promise((r) => servidor.listen(0, '127.0.0.1', r)); const porto = servidor.address().port; setTimeout(() => { console.log('FALHOU: passou o tempo'); process.exit(1); }, 170000).unref(); if (fotos) mkdirSync(fotos, { recursive: true });
const vista = movel ? { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true } : { width: 1600, height: 900 };
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 170000, defaultViewport: vista, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output', '--accept-lang=en-US,en', ...(movel ? [] : ['--window-size=1600,900'])] });
let codigo = 0; const tempos = [];
try {
  const p = await b.newPage(), c = await p.createCDPSession(), R = new Map(); let total = 0, n = 0, t0 = 0; const s = () => ((Date.now() - t0) / 1000).toFixed(1).padStart(5) + ' s', diz = (nome, extra = '') => console.log(`${nome.padEnd(34)} ${s()}   ${(total / 1e6).toFixed(2).padStart(6)} MB em ${n} pedidos ${extra}`);
  p.on('pageerror', (e) => { codigo = 1; console.log('  ERRO', String(e.stack || e).slice(0, 400)); }); p.on('console', (m) => { if (/^tempo/.test(m.text())) return tempos.push(m.text().replace('tempo ', '').replace(/ \(total.*/, '')); if (m.type() === 'error' && !/status of 404/.test(m.text()) || /desligad|versão pequena|provisório em vez/.test(m.text())) console.log('  AVISO', m.text().slice(0, 300)); });
  await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: rtt, downloadThroughput: mbps * 125000, uploadThroughput: mbps * 40000 }); if (cpu > 1) await c.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  c.on('Network.requestWillBeSent', (e) => R.set(e.requestId, e.request.url)); c.on('Network.dataReceived', (e) => { if ((R.get(e.requestId) || '').startsWith('http')) total += e.encodedDataLength; }); c.on('Network.loadingFinished', (e) => { if ((R.get(e.requestId) || '').startsWith('http')) n++; });
  await p.evaluateOnNewDocument(() => { // passa pelos ecrãs sozinho, logo que cada um aparece; regista paragens da página
    window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] });
  });
  const foto = async (nome) => { if (fotos) await p.screenshot({ path: join(fotos, `${aparelho}-${nome}.jpg`), type: 'jpeg', quality: 80 }).catch(() => {}); };
  console.log(`== ${aparelho}, ${mbps} Mbit/s, ${rtt} ms, processador ÷${cpu}`); t0 = Date.now(); p.goto(`http://127.0.0.1:${porto}/${movel ? '?movel=1' : ''}`, { timeout: 120000 }).catch((e) => console.log('  goto', e.message));
  await p.waitForFunction('performance.getEntriesByName("first-contentful-paint").length', { timeout: 100000, polling: 50 }).catch(() => {}); diz('vê-se alguma coisa');
  await p.waitForFunction('document.querySelector(".tela.menu .tudo")', { timeout: 120000, polling: 50 }); diz('já se pode escolher'); await foto('1-titulo');
  const clica = (f) => p.evaluate(f), carro = p.waitForFunction('window.__READY__', { timeout: 150000, polling: 50 }).then(async () => { diz('carro em 3D'); }); carro.catch(() => {});
  if (ATE === 'menu') throw 0;
  await dorme(PENSA); await clica(() => document.querySelector('.tela.menu .tudo').click()); await dorme(700); if (!movel) { await foto('2-jogadores'); await dorme(PENSA - 400); await clica(() => document.querySelector('.tela.menu .grande').click()); await dorme(700); } await foto('3-carros'); diz('no ecrã dos carros');
  if (ATE === 'carro') { await carro; await dorme(1500); await foto('3b-carro3d'); throw 0; }
  await dorme(PENSA - 400); await clica(() => document.querySelector('.tela.menu .faixa button:nth-child(4)').click()); await dorme(300); await clica(() => document.querySelector('.tela.menu .pronto').click()); await p.waitForFunction('document.querySelector(".tela.menu .arranque")', { timeout: 20000, polling: 50 }); await dorme(300); await foto('4-corrida'); await dorme(PENSA - 400);
  await clica(() => document.querySelector('.tela.menu .arranque').click()); diz('carregou em "Ir para a grelha"'); await dorme(500); await foto('5-espera'); await p.waitForFunction('window.__game && ["intro","race"].includes(__game.mode)', { timeout: 150000, polling: 50 }); diz('na pista'); await dorme(700); await foto('6-pista');
} catch (e) { if (e !== 0) { codigo = 1; console.log('FALHOU', e.message?.slice(0, 300)); } } finally {
  try { const p = (await b.pages()).at(-1), lt = await p.evaluate(() => __lt); console.log('etapas:', tempos.join(', ')); console.log('paragens > 150 ms (segundo:ms):', lt.filter((x) => x[1] > 150).map((x) => `${(x[0] / 1000).toFixed(1)}:${x[1]}`).join(' ') || 'nenhuma'); } catch { /* página já fechada */ }
  await b.close(); process.exit(codigo);
}
