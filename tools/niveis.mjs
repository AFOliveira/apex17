#!/usr/bin/env node
// Fotografias dos níveis de condução: menu, partida, travagem e curva. node tools/niveis.mjs [url] [prefixo] [ceu]
import puppeteer from 'puppeteer-core'; import { vez } from './fila.mjs'; await vez('niveis');
const url = process.argv[2] || 'http://127.0.0.1:5173/', pre = process.argv[3] || '/tmp/nivel', ceu = process.argv[4] || 'tarde', dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 60000, defaultViewport: { width: 1920, height: 1200 }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output', '--window-size=1920,1200'] });
try {
  const p = await b.newPage(); p.on('console', (m) => { if (m.type() === 'error' || /desligad/.test(m.text())) console.log('[erro]', m.text().slice(0, 300)); }); p.on('pageerror', (e) => console.log('[pageerror]', (e.stack || e.message).slice(0, 400)));
  await p.goto(`${url}?auto&skip&players=2&help=linha,w&quality=baixa&sky=${ceu}`); await p.waitForFunction('window.__READY__ && __game.mode === "race"', { timeout: 60000 });
  await p.evaluate(() => { const S = __game.sim; while (S.phase !== 'race') S.update(1 / 60); }); await dorme(1500); await p.screenshot({ path: pre + '-partida.png' });
  await p.keyboard.down('KeyI'); await p.keyboard.down('KeyW'); await dorme(1500); console.log('jogador 2 só com I:', await p.evaluate(() => Math.round(__game.sim.cars[1].speed * 3.6) + ' km/h')); await p.keyboard.up('KeyW');
  // o jogador 1 é levado pelo piloto automático a ritmo de corrida até à travagem da 1.ª curva
  for (const [nome, cond] of [['trava', 'S.tip(0).pedal < 0 && S.cars[0].speed > 50'], ['curva', 'S.tip(0).turn !== 0 && S.cars[0].speed < 60 && S.raceTime > 10']]) {
    const t = await p.evaluate((c) => { const S = __game.sim; S.drivers[0].basePace = 1.02; S.autopilot(0, true); const f = new Function('S', 'return ' + c); let n = 0; while (!f(S) && n++ < 6000) S.update(1 / 60); return `${S.raceTime.toFixed(1)} s, ${(S.cars[0].speed * 3.6).toFixed(0)} km/h, dica ${JSON.stringify(S.tip(0))}`; }, cond); await dorme(350); await p.screenshot({ path: `${pre}-${nome}.png` }); console.log(nome, t);
  }
  await p.goto(url); await p.waitForFunction('window.__READY__', { timeout: 40000 }); await dorme(400); await p.keyboard.press('Space'); await dorme(300); const clica = (re) => p.evaluate((s) => { const e = [...document.querySelectorAll('#ui button')].find((q) => new RegExp(s, 'i').test(q.textContent) && q.offsetParent !== null); e?.click(); return !!e; }, re);
  await clica('^2 jogadores'); await dorme(300); await p.keyboard.press('Space'); await dorme(100); await p.keyboard.press('Enter'); await dorme(1100); await clica('^Fácil: só o I'); await dorme(200); await p.screenshot({ path: pre + '-menu.png' });
} catch (e) { console.log('FALHOU', e.message.slice(0, 400)); } finally { await b.close(); }
