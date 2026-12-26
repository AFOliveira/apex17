#!/usr/bin/env node
// Mesma imagem da corrida, congelada, com variantes de código: node tools/compara.mjs --t 21 --out prefixo --var "nome:js;;nome2:js2" [--q "&players=1"] [--corte x,y,w,h]
import puppeteer from 'puppeteer-core'; const A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; };
import { vez } from './fila.mjs'; await vez('compara');
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 60000, defaultViewport: { width: 1920, height: 1200 }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output', '--window-size=1920,1200'] });
try {
  const p = await b.newPage(); p.on('pageerror', (e) => console.log('[pe]', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('[erro]', m.text().slice(0, 300)));
  await p.evaluateOnNewDocument(() => { const raf = requestAnimationFrame.bind(window); window.__raf = raf; window.__pausa = false; window.requestAnimationFrame = (cb) => raf((t) => (window.__pausa ? 0 : cb(t))); });
  await p.goto((opt('url', 'http://127.0.0.1:5173/')) + '?auto&skip&autopilot&quality=alta' + opt('q', '&players=1')); await p.waitForFunction('window.__READY__ && __game.mode === "race"', { timeout: 50000 });
  await p.evaluate((T) => { const S = __game.sim; while (S.phase !== 'race') S.update(1 / 60); while (S.raceTime < T) S.update(1 / 60); window.G = __game; G.pipeline.escala.fixa = 1; }, +opt('t', 20)); await new Promise((r) => setTimeout(r, 1500)); await p.evaluate(() => { __pausa = true; });
  const c = opt('corte', '')?.split(',').map(Number), clip = c?.length === 4 ? { x: c[0], y: c[1], width: c[2], height: c[3] } : undefined;
  for (const v of ('base:0;;' + opt('var', '')).split(';;').filter(Boolean)) { const i = v.indexOf(':'), n = v.slice(0, i); await p.evaluate(async (js) => { (0, eval)(js); for (let k = 0; k < 4; k++) { G.pipeline.render(G.world.scene, G.views, 1 / 60, G.time); await new Promise((r) => __raf(r)); } }, v.slice(i + 1)); await p.screenshot({ path: `${opt('out')}-${n}.png`, clip }); }
} catch (e) { console.log('FALHOU', e.message); } finally { await b.close(); }
