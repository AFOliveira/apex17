#!/usr/bin/env node
// Quanto se descarrega e quanto demora num telemóvel com 4G: até ao menu e até à corrida. Serve a compilação como a Cloudflare (texto em brotli, cache pelos caminhos).
//   node tools/descarga.mjs <pasta da compilação> [porto] [&parâmetros] [foto.jpg]        REDE=9,170 (Mbit/s, ms de ida e volta)
import puppeteer from 'puppeteer-core'; import { createServer } from 'node:http'; import { brotliCompressSync, constants } from 'node:zlib'; import { existsSync, readFileSync, statSync } from 'node:fs'; import { extname, join, normalize, resolve } from 'node:path';
import { vez } from './fila.mjs';
const [pasta, porto = '8034', extra = '&movel=1', foto] = process.argv.slice(2), raiz = resolve(pasta), [mbps, rtt] = (process.env.REDE || '9,170').split(',').map(Number);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }, br = new Map();
const servidor = createServer((req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)), f = join(raiz, p.endsWith('/') ? p + 'index.html' : p); if (req.method !== 'GET' || !f.startsWith(raiz) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end(); if (req.method === 'GET') console.log('  404', p); return; }
  const e = extname(f), texto = /^\.(html|js|css|webmanifest|json|svg)$/.test(e); if (texto && !br.has(f)) br.set(f, brotliCompressSync(readFileSync(f), { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }));
  const b = texto ? br.get(f) : readFileSync(f); res.writeHead(200, { 'Content-Type': MIME[e] || 'application/octet-stream', 'Content-Length': b.length, 'Cache-Control': /^\/(assets|m)\//.test(p) ? 'public, max-age=31536000, immutable' : 'no-cache', ...(texto ? { 'Content-Encoding': 'br' } : {}) }).end(b);
});
for (const f of ['index.html']) if (!existsSync(join(raiz, f))) throw new Error('falta compilar');
await vez('descarga'); await new Promise((r) => servidor.listen(+porto, '127.0.0.1', r)); setTimeout(() => { console.log('FALHOU: passou o tempo'); process.exit(1); }, 110000).unref();
async function corre(nome, q, espera) {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 90000, defaultViewport: { width: 844, height: 390, deviceScaleFactor: 3, isMobile: true, hasTouch: true, isLandscape: true }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const p = await b.newPage(), c = await p.createCDPSession(), R = new Map(), tipo = {}, tempos = []; let total = 0, n = 0; p.on('pageerror', (e) => console.log('  ERRO', String(e).slice(0, 300))); p.on('console', (m) => { const t = /^tempo (.+?): (\d+) ms/.exec(m.text()); if (t) tempos.push(t[1] + ' ' + (t[2] / 1000).toFixed(1)); if (m.type() === 'error' && !/status of 404/.test(m.text()) || /desligad|versão pequena|provisório em vez/.test(m.text())) console.log('  AVISO', m.text().slice(0, 300)); });
    await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: rtt, downloadThroughput: mbps * 125000, uploadThroughput: mbps * 40000 });
    c.on('Network.requestWillBeSent', (e) => R.set(e.requestId, e.request.url)); c.on('Network.loadingFinished', (e) => { const u = R.get(e.requestId) || ''; if (!u.startsWith('http')) return; total += e.encodedDataLength; n++; const k = u.includes('/m/') ? 'm/' + (u.split('/m/')[1].split('/').slice(0, -1).join('/') || 'raiz') : u.includes('/assets/') ? (/(textures|hdri|models|fonts)\/([a-z]+\/)?/.exec(u)?.[0] || 'código') : 'página'; tipo[k] = (tipo[k] || 0) + e.encodedDataLength; });
    const t0 = Date.now(); await p.goto(`http://127.0.0.1:${porto}/?${q}${extra}`, { waitUntil: 'domcontentloaded', timeout: 60000 }); await p.waitForFunction(espera, { timeout: 100000, polling: 100 });
    console.log(`${nome}: ${(total / 1e6).toFixed(2)} MB em ${n} pedidos, ${((Date.now() - t0) / 1000).toFixed(1)} s |`, Object.entries(tipo).sort((a, z) => z[1] - a[1]).map(([k, v]) => `${k} ${(v / 1e6).toFixed(2)}`).join(', '), '\n  segundos:', tempos.join(', '));
    if (foto) { await new Promise((r) => setTimeout(r, 1500)); await p.screenshot({ path: foto.replace('.', `-${nome.split(' ').pop()}.`), type: 'jpeg', quality: 85 }); }
  } finally { await b.close(); }
}
try { await corre('até ao menu', 'x', 'window.__READY__ && __game.mode === "menu"'); await corre('até à corrida', 'auto&skip&players=1&circuito=spa', 'window.__game && __game.mode === "race"'); } catch (e) { console.log('FALHOU', e.message.slice(0, 300), String(e.cause?.message || '').slice(0, 400)); } process.exit(0);
