#!/usr/bin/env node
// Joga o jogo a sério: Chrome headless com GPU, teclas reais para 1 ou 2 jogadores, screenshots, FPS e erros.
//   node tools/playtest.mjs [--url http://127.0.0.1:5173/] [--players 2] [--seconds 40] [--split horizontal] [--sky tarde] [--laps 3]
//        [--difficulty facil] [--quality auto] [--every 8] [--out prefixo] [--size 1920x1200] [--skill 0.9] [--cam n] [--query extra] [--mode bot|autopilot]
import puppeteer from 'puppeteer-core';
import { vez } from './fila.mjs'; await vez('playtest');
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; };
const [w, h] = opt('size', '1920x1200').split('x').map(Number), players = +opt('players', 2), secs = +opt('seconds', 40), every = +opt('every', 8), skill = +opt('skill', 0.9);
const out = opt('out', '/tmp/apex17/play/p'); mkdirSync(dirname(out), { recursive: true });
const auto = opt('mode', 'bot') === 'autopilot', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const url = `${opt('url', 'http://127.0.0.1:5173/')}?auto&skip&players=${players}&split=${opt('split', 'horizontal')}&sky=${opt('sky', 'tarde')}&laps=${opt('laps', 3)}&difficulty=${opt('difficulty', 'facil')}&quality=${opt('quality', 'auto')}${auto ? '&autopilot' : ''}${opt('query', '')}`;
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 240000, defaultViewport: { width: w, height: h }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=' + (process.env.ANGLE || 'gl-egl'), '--disable-gpu-watchdog', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-audio-output', `--window-size=${w},${h}`] });
let errors = 0;
try {
  const page = await browser.newPage(), seen = new Map();
  const log = (s, err) => { if (err) errors++; const n = (seen.get(s) || 0) + 1; seen.set(s, n); if (n <= 2) console.log(s.slice(0, 1200)); };
  page.on('console', (m) => { if (['error', 'warn'].includes(m.type())) log(`[${m.type()}] ${m.text()}`, m.type() === 'error'); });
  page.on('pageerror', (e) => log('[pageerror] ' + (e.stack || e.message), true)); page.on('response', (r) => { if (r.status() >= 400) log(`[http ${r.status()}] ${r.url()}`, true); });
  const t0 = Date.now(); await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction('window.__READY__ === true && window.__game.mode === "race"', { timeout: 120000, polling: 100 }); console.log(`em corrida ao fim de ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await page.evaluate((cam, k) => { const G = window.__game, T = G.track; for (let i = 0; i < cam; i++) G.rigs.forEach((r) => r.nextMode());
    const F = (window.__frames = []); let l = performance.now(); (function f(n) { F.push(n - l); l = n; requestAnimationFrame(f); })(l);
    window.__bot = (p) => { const c = G.sim.cars[p], v = Math.max(4, c.speed), L = 9 + v * 0.42, o = T.toWorld(c.s + L, T.at(T.raceD, c.s + L)); let e = Math.atan2(o.x - c.pos.x, o.z - c.pos.z) - c.heading; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI;
      let vmax = 99; for (let q = 0; q < 190; q += 5) { const kk = Math.abs(T.at(T.raceK, c.s + q)), lat = 19 + 0.0042 * v * v * 1.0, vc = Math.sqrt(Math.min(9e3, lat * k * k / Math.max(kk, 1e-4))); vmax = Math.min(vmax, Math.sqrt(vc * vc + 2 * 26 * k * Math.max(0, q - 8))); }
      return { l: e > 0.022, r: e < -0.022, u: c.speed < vmax - 1, d: c.speed > vmax + 3, s: c.s, d_: c.d, kmh: c.speed * 3.6, lap: c.lap, pos: c.position }; }; }, +opt('cam', 0), skill);
  const K = [{ l: 'KeyA', r: 'KeyD', u: 'KeyW', d: 'KeyS' }, { l: 'KeyJ', r: 'KeyL', u: 'KeyI', d: 'KeyK' }], held = new Set();
  const start = Date.now(); let next = 0, shot = 0;
  while (Date.now() - start < secs * 1000) {
    if (!auto) { const bots = await page.evaluate((n) => Array.from({ length: n }, (_, p) => window.__bot(p)), players); for (let p = 0; p < players; p++) for (const k of 'lrud') { const code = K[p][k], on = bots[p][k]; if (on && !held.has(code)) { held.add(code); await page.keyboard.down(code); } else if (!on && held.has(code)) { held.delete(code); await page.keyboard.up(code); } } }
    const t = (Date.now() - start) / 1000;
    if (t >= next) { next += every; const f = `${out}-${String(shot++).padStart(2, '0')}.png`; const i = await page.evaluate(() => { const G = window.__game, F = window.__frames.splice(0), d = F.slice(1).sort((a, b) => a - b), c = G.sim.cars; return { t: G.sim.raceTime?.toFixed(1), fase: G.sim.phase, modo: G.mode, fps: d.length ? +(1000 * d.length / d.reduce((a, b) => a + b, 0)).toFixed(1) : 0, p95: d.length ? +d[(d.length * 0.95) | 0].toFixed(1) : 0, pior: d.length ? +d.at(-1).toFixed(0) : 0, stats: G.pipeline.stats, carros: G.rigs.map((_, k) => ({ kmh: Math.round(c[k].speed * 3.6), s: Math.round(c[k].s), d: +c[k].d.toFixed(1), volta: c[k].lap, pos: c[k].position, ult: +c[k].lastLap.toFixed(2), sup: c[k].wheels[0].surface })) }; });
      await page.screenshot({ path: f }); await page.evaluate(() => { window.__frames.length = 0; }); console.log(`${t.toFixed(0)}s`, JSON.stringify(i), f); }
    await sleep(auto ? 200 : 25);
  }
  console.log('erros:', errors, ' módulos desligados:', (await page.evaluate(() => performance.getEntriesByType('mark').length, 0)) && '');
} catch (e) { console.error('FALHOU', e.message); errors++; } finally { await browser.close(); }
process.exit(errors ? 1 : 0);
