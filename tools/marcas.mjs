#!/usr/bin/env node
// Fotografa as 10 equipas na garagem, aos pares. node tools/marcas.mjs [url] [prefixo]
import puppeteer from 'puppeteer-core'; import { vez } from './fila.mjs'; await vez('marcas');
const url = process.argv[2] || 'http://127.0.0.1:5173/', pre = process.argv[3] || '/tmp/marcas';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 60000, defaultViewport: { width: 1600, height: 460 }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output', '--window-size=1600,460'] });
try {
  const p = await b.newPage(); p.on('console', (m) => { if (m.type() === 'error') console.log('[erro]', m.text().slice(0, 300)); }); p.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300)));
  await p.goto(url); await p.waitForFunction('window.__READY__', { timeout: 40000 }); await p.addStyleTag({ content: '#ui{display:none!important}' });
  for (let i = 0; i < 5; i++) { await p.evaluate((i) => { const G = __game, S = G.showroom; S.setPlayers([i * 2, i * 2 + 1]); const r = [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }]; G.views = [0, 1].map((k) => { const c = S.cameras[k]; c.aspect = 800 / 460; c.updateProjectionMatrix(); return { camera: c, rect: r[k], scene: S.scene }; }); }, i); await new Promise((r) => setTimeout(r, 1700)); await p.screenshot({ path: `${pre}-${i}.png` }); }
  console.log('ok');
} catch (e) { console.log('FALHOU', e.message.slice(0, 400)); } finally { await b.close(); }
