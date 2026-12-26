// Confirma, com teclas reais, que cada jogador acelera, vira para o lado certo e trava. node tools/keytest.mjs [url]
import puppeteer from 'puppeteer-core';
import { vez } from './fila.mjs'; await vez('keytest');
const url = (process.argv[2] || 'http://127.0.0.1:8017/') + '?auto&skip&players=2', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, defaultViewport: { width: 960, height: 600 }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output'] }); let bad = 0;
try {
  const p = await b.newPage(); await p.goto(url); await p.waitForFunction('window.__READY__ && __game.sim?.phase === "race"', { timeout: 40000 });
  const st = () => p.evaluate(() => __game.sim.cars.slice(0, 2).map((c) => ({ v: c.speed, st: c.steer, h: c.heading })));
  const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok   ' : 'FALHA', n, x); };
  for (const k of ['KeyW', 'KeyI']) await p.keyboard.down(k); await sleep(2500); let s = await st(); ok('J1 W acelera', s[0].v > 15, (s[0].v * 3.6).toFixed(0) + ' km/h'); ok('J2 I acelera', s[1].v > 15, (s[1].v * 3.6).toFixed(0) + ' km/h');
  await p.keyboard.down('KeyA'); await p.keyboard.down('KeyL'); await sleep(350); let q = await st(); ok('J1 A vira à esquerda', q[0].st > 0.05 && q[0].h > s[0].h, q[0].st.toFixed(2)); ok('J2 L vira à direita', q[1].st < -0.05 && q[1].h < s[1].h, q[1].st.toFixed(2)); await p.keyboard.up('KeyA'); await p.keyboard.up('KeyL');
  await p.keyboard.down('KeyD'); await p.keyboard.down('KeyJ'); await sleep(700); q = await st(); ok('J1 D vira à direita', q[0].st < -0.05, q[0].st.toFixed(2)); ok('J2 J vira à esquerda', q[1].st > 0.05, q[1].st.toFixed(2)); await p.keyboard.up('KeyD'); await p.keyboard.up('KeyJ');
  for (const k of ['KeyW', 'KeyI']) await p.keyboard.up(k); s = await st(); for (const k of ['KeyS', 'KeyK']) await p.keyboard.down(k); await sleep(700); q = await st(); ok('J1 S trava', q[0].v < s[0].v - 4, `${(s[0].v * 3.6).toFixed(0)}→${(q[0].v * 3.6).toFixed(0)}`); ok('J2 K trava', q[1].v < s[1].v - 4, `${(s[1].v * 3.6).toFixed(0)}→${(q[1].v * 3.6).toFixed(0)}`);
} catch (e) { bad++; console.log('FALHOU', e.message); } finally { await b.close(); } process.exit(bad ? 1 : 0);
