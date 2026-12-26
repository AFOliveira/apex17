#!/usr/bin/env node
// Fotografa a corrida em N pontos da volta (com a simulação verdadeira a andar até lá). node tools/volta.mjs [prefixo] [n] [consulta]
import puppeteer from 'puppeteer-core'; const out = process.argv[2], N = +(process.argv[3] || 12), q = process.argv[4] || '';
import { vez } from './fila.mjs'; await vez('volta');
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 60000, defaultViewport: { width: 1280, height: 720 }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output', '--window-size=1280,720'] });
try {
  const p = await b.newPage(); p.on('pageerror', (e) => console.log('[pe]', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('[erro]', m.text().slice(0, 300)));
  await p.goto((process.env.URL_JOGO || 'http://127.0.0.1:5173/') + '?auto&skip&autopilot&players=1' + (/quality/.test(q) ? '' : '&quality=alta') + q); await p.waitForFunction('window.__READY__ && __game.mode === "race"', { timeout: 50000 }); await p.evaluate(() => { const S = __game.sim; while (S.phase !== 'race') S.update(1 / 60); __game.pipeline.escala.fixa = 1; });
  for (let i = 0; i < N; i++) { const s = await p.evaluate((i, N) => { const G = __game, S = G.sim, L = G.track.length, c = S.cars[0], alvo = (i + 0.35) / N * L; let g = 0; while (!(c.s > alvo && c.s < alvo + L / N) && g++ < 9000) S.update(1 / 60); return Math.round(c.s); }, i, N); await new Promise((r) => setTimeout(r, 900)); await p.screenshot({ path: `${out}-${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 88 }); process.stdout.write(s + ' '); }
} catch (e) { console.log('FALHOU', e.message); } finally { await b.close(); }
