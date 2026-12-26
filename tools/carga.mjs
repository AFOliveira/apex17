#!/usr/bin/env node
// Tempo de carregamento com o perfil do Chrome vazio (1.ª vez) e já usado (as seguintes, com os shaders em cache). node tools/carga.mjs [url] [n]
import puppeteer from 'puppeteer-core'; import { mkdtempSync, rmSync } from 'node:fs'; import os from 'node:os';
import { vez } from './fila.mjs'; await vez('carga');
const url = process.argv[2] || 'http://127.0.0.1:8018/', n = +(process.argv[3] || 2), dir = mkdtempSync(os.tmpdir() + '/apex17-perfil-');
for (let i = 0; i < n; i++) {
  const b = await puppeteer.launch({ userDataDir: dir, executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 60000, defaultViewport: { width: 1920, height: 1200 }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output', '--window-size=1920,1200'] });
  try { const p = await b.newPage(), L = []; p.on('console', (m) => { const t = m.text(); if (/^tempo/.test(t)) L.push(t.replace('tempo ', '').replace(/ \(total.*/, '')); }); const t0 = Date.now(); await p.goto(url + '?auto&skip&players=2&autopilot'); await p.waitForFunction('window.__READY__ && __game.mode === "race"', { timeout: 50000 }); console.log(i ? 'seguintes' : '1.ª vez  ', ((Date.now() - t0) / 1000).toFixed(1) + ' s |', L.join(', ')); await new Promise((r) => setTimeout(r, 1500)); } catch (e) { console.log('FALHOU', e.message); } finally { await b.close(); }
}
rmSync(dir, { recursive: true, force: true });
