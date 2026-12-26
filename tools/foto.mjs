// Abre o jogo direto, corre JS com G=__game e S=sim, e fotografa: node tools/foto.mjs <url?auto&...> <prefixo> "js1" "js2" ...
import puppeteer from 'puppeteer-core'; import { vez } from './fila.mjs'; await vez('foto');
const [url, pre, ...js] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 60000, defaultViewport: { width: 1600, height: 1000 }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output', '--autoplay-policy=no-user-gesture-required'] });
try { const p = await b.newPage(); p.on('console', (m) => { if (m.type() === 'error' || /desligad/.test(m.text())) console.log('ERRO', m.text().slice(0, 400)); }); p.on('pageerror', (e) => console.log('ERRO', String(e.stack || e).slice(0, 500)));
  await p.goto(url); await p.waitForFunction('window.__READY__', { timeout: 25000 }); let n = 0;
  for (const c of js) { const r = await p.evaluate((c) => (0, eval)(`(async()=>{const G=__game,S=G.sim,dorme=(ms)=>new Promise(r=>setTimeout(r,ms));${c}})()`), c); console.log(++n, JSON.stringify(r)); await p.screenshot({ path: `${pre}-${n}.jpg`, type: 'jpeg', quality: 80 }); }
} catch (e) { console.log('FALHOU', e.message.slice(0, 400)); } finally { await b.close(); }
