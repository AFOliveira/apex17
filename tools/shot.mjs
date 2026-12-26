#!/usr/bin/env node
// Abre uma página no Chrome headless com a GPU real, espera por window.__READY__, tira screenshots.
//   node tools/shot.mjs <url> [--out f.png] [--size 1920x1080] [--wait ms] [--timeout ms]
//        [--eval "js"]            corre JS na página antes do screenshot (pode ser async, imprime o resultado)
//        [--shots "nome:js;;nome2:js2"]  vários screenshots seguidos: corre js, espera --settle ms, grava <out>-nome.png
//        [--settle ms] [--keys "KeyW:1500,ArrowLeft:400"] [--fps] [--quiet]
import puppeteer from 'puppeteer-core';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import os from 'node:os';
import { vez } from './fila.mjs';

const args = process.argv.slice(2);
const url = args.find((a) => !a.startsWith('--') && /^https?:|^file:/.test(a));
const opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
const has = (n) => args.includes('--' + n);
if (!url) { console.error('uso: node tools/shot.mjs <url> [opções]'); process.exit(2); }
const [w, h] = opt('size', '1920x1080').split('x').map(Number);
const out = resolve(opt('out', '/tmp/apex17/shot.png'));
mkdirSync(dirname(out), { recursive: true });
const timeout = +opt('timeout', 90000);
const settle = +opt('settle', 400);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Quem está a jogar tem prioridade: testes com prioridade baixa de CPU, em fila (2 de cada vez; 1 se for medição) e, com o jogo aberto, a ~6 fps.

function utilizadorAJogar() { // tempo de GPU do Chrome do utilizador (não headless) em 0,4 s, pelos contadores DRM do kernel
  const soma = () => { let t = 0; for (const pid of readdirSync('/proc')) if (/^\d+$/.test(pid)) try { const c = readFileSync(`/proc/${pid}/cmdline`, 'utf8'); if (!/chrome.*--type=gpu-process/s.test(c) || /headless/.test(c)) continue; const v = new Set(); for (const f of readdirSync(`/proc/${pid}/fdinfo`)) { const i = readFileSync(`/proc/${pid}/fdinfo/${f}`, 'utf8'), id = /drm-client-id:\s*(\d+)/.exec(i)?.[1]; if (!id || v.has(id)) continue; v.add(id); for (const m of i.matchAll(/drm-engine-render:\s*(\d+) ns/g)) t += +m[1]; for (const m of i.matchAll(/drm-cycles-rcs:\s*(\d+)/g)) t += +m[1] * 52; } } catch { /* processo já saiu */ } return t; };
  const a = soma(); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400); return (soma() - a) / 4e8 > 0.06;
}
const FILA = os.tmpdir() + '/apex17-fila', medir = has('fps') || has('tempo-real'); mkdirSync(FILA, { recursive: true });
let vaga = null; const espera0 = Date.now();
while (!vaga) {
  for (const n of [0]) { const d = `${FILA}/${n}`; try { if (Date.now() - statSync(d).mtimeMs > 180000) rmSync(d, { recursive: true, force: true }); } catch { /* livre */ } if (!vaga) try { mkdirSync(d); vaga = d; } catch { /* ocupada */ } }
  if (!vaga) await sleep(400 + Math.random() * 400);
}
process.on('exit', () => rmSync(vaga, { recursive: true, force: true })); for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(1));
await vez('shot'); const calmo = !medir && utilizadorAJogar();
if (Date.now() - espera0 > 1500) console.log(`(esperei ${((Date.now() - espera0) / 1000).toFixed(0)} s na fila dos testes)`);
if (calmo) console.log('(alguém está a jogar: página limitada a ~6 fps, o tempo simulado anda mais devagar; --tempo-real desliga isto, usar só para medir)');

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
  protocolTimeout: 240000,
  defaultViewport: { width: w, height: h, deviceScaleFactor: 1 },
  args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=' + (process.env.ANGLE || 'gl-egl'),
    '--enable-webgl', '--disable-gpu-watchdog', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-audio-output',
    ...(has('novsync') ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []), `--window-size=${w},${h}`],
});
let code = 0;
try {
  const page = await browser.newPage();
  if (calmo) await page.evaluateOnNewDocument(() => { const raf = requestAnimationFrame.bind(window), t0 = performance.now(); window.requestAnimationFrame = (cb) => (performance.now() - t0 < 1500 ? raf(cb) : setTimeout(() => raf(cb), 150)); });
  const seen = new Map();
  const log = (s) => { const n = (seen.get(s) || 0) + 1; seen.set(s, n); if (n <= 3) console.log(s.slice(0, 1500)); };
  page.on('console', (m) => { if (!has('quiet') || m.type() === 'error') log(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => { code = 1; log('[pageerror] ' + (e.stack || e.message)); });
  page.on('requestfailed', (r) => log(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) log(`[http ${r.status()}] ${r.url()}`); });
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
  try { await page.waitForFunction('window.__READY__ === true', { timeout, polling: 100 }); console.log(`READY em ${Date.now() - t0} ms`); }
  catch { console.log('AVISO: window.__READY__ nunca ficou true'); code = 1; }
  await sleep(+opt('wait', 300));
  const run = async (js) => {
    const r = await page.evaluate(async (src) => {
      const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
      let f; try { f = new AsyncFunction('return (' + src + ')'); } catch { f = new AsyncFunction(src); }
      const v = await f(); try { return JSON.stringify(v); } catch { return String(v); }
    }, js);
    if (r !== undefined) console.log('eval → ' + r.slice(0, 6000));
  };
  const ev = opt('eval'); if (ev) { await run(ev); await sleep(settle); }
  const keys = opt('keys');
  if (keys) for (const k of keys.split(',')) { const [c, ms] = k.split(':'); const cs = c.split('+'); for (const x of cs) await page.keyboard.down(x); await sleep(+ms || 200); for (const x of cs) await page.keyboard.up(x); }
  if (has('fps')) {
    const r = await page.evaluate(() => new Promise((res) => { const t = []; const s = performance.now(); (function f(n) { t.push(n); n - s < 4000 ? requestAnimationFrame(f) : res(t); })(s); }));
    const d = r.slice(2).map((x, i) => x - r[i + 1]).sort((a, b) => a - b);
    console.log(`FPS médio ${(1000 * d.length / d.reduce((a, b) => a + b, 0)).toFixed(1)} | mediana ${d[d.length >> 1].toFixed(1)} ms | p95 ${d[(d.length * 0.95) | 0].toFixed(1)} ms | pior ${d.at(-1).toFixed(1)} ms`);
  }
  const shots = opt('shots');
  if (shots) for (const s of shots.split(';;')) { const i = s.indexOf(':'); const n = s.slice(0, i).trim(); await run(s.slice(i + 1)); await sleep(settle); const f = out.replace(/\.png$/, `-${n}.png`); await page.screenshot({ path: f }); console.log('screenshot → ' + f); }
  else { await page.screenshot({ path: out }); console.log('screenshot → ' + out); }
} catch (e) { console.error('FALHOU', e.message); code = 1; } finally { await browser.close(); }
process.exit(code);
