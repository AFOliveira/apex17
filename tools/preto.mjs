import puppeteer from 'puppeteer-core'; import { readFileSync } from 'node:fs'; const sl = (ms) => new Promise((r) => setTimeout(r, ms));
import { vez } from './fila.mjs'; await vez('preto');
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 40000, defaultViewport: { width: 1600, height: 1000 }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output', '--window-size=1600,1000'] });
try { const p = await b.newPage(), js = readFileSync(process.argv[3], 'utf8'), out = process.argv[4]; p.on('console', (m) => { if (!/tempo|RGBE|vite/.test(m.text())) console.log(`[${m.type()}]`, m.text().slice(0, 400)); }); p.on('pageerror', (e) => console.log('[pe]', e.stack.slice(0, 500)));
  await p.goto(process.argv[2]); await p.waitForFunction('window.__READY__', { timeout: 30000 }); await sl(1200); console.log(await p.evaluate(js)); await p.screenshot({ path: out + '-a.png' });
  await p.keyboard.press('Space'); await sl(400); await p.keyboard.press('KeyW'); await p.keyboard.press('Space'); await sl(1500); await p.screenshot({ path: out + '-b.png' }); console.log(await p.evaluate(js));
} catch (e) { console.log('FALHOU', e.message); } finally { await b.close(); }
