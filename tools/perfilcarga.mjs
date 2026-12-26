#!/usr/bin/env node
// Funções que gastam o processador durante o carregamento, e tarefas longas (bloqueios) por fase. node tools/perfilcarga.mjs [url]
import puppeteer from 'puppeteer-core'; import { vez } from './fila.mjs'; await vez('perfilcarga');
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 60000, defaultViewport: { width: 1920, height: 1200 }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output', '--window-size=1920,1200'] });
try {
  const p = await b.newPage(), c = await p.createCDPSession(), L = []; p.on('console', (m) => { if (/^tempo/.test(m.text())) L.push(m.text().replace('tempo ', '').replace(/ \(total.*/, '')); });
  await p.evaluateOnNewDocument(() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); });
  await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 500 }); await c.send('Profiler.start'); await p.goto((process.argv[2] || 'http://127.0.0.1:5173/') + '?auto&skip&players=2&autopilot&quality=baixa'); await p.waitForFunction('window.__READY__ && __game.mode === "race"', { timeout: 60000 });
  const { profile: P } = await c.send('Profiler.stop'), nos = new Map(P.nodes.map((n) => [n.id, n])), self = {}, mod = {}, pai = new Map(); for (const n of P.nodes) for (const k of n.children || []) pai.set(k, n.id);
  const inc = {}; P.samples.forEach((s, i) => { const d = P.timeDeltas[i] / 1000, vistos = new Set(); let n = nos.get(s); const k0 = (f) => `${f.functionName || '(anónima)'} ${f.url.split('/').slice(-2).join('/').split('?')[0]}:${f.lineNumber + 1}`; self[k0(n.callFrame)] = (self[k0(n.callFrame)] || 0) + d; while (n) { const k = k0(n.callFrame); if (!vistos.has(k)) { vistos.add(k); inc[k] = (inc[k] || 0) + d; } n = nos.get(pai.get(n.id)); } });
  console.log(L.join(', ')); const top = (o, n) => Object.entries(o).filter(([k]) => !/^\((idle|root|program)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `  ${v.toFixed(0).padStart(5)} ms  ${k}`).join('\n');
  console.log('próprio:\n' + top(self, 24)); console.log('com o que chamam:\n' + top(inc, 40)); const lt = await p.evaluate(() => __lt); console.log('tarefas > 120 ms:', lt.filter((x) => x[1] > 120).map((x) => `${(x[0] / 1000).toFixed(1)}s:${x[1]}`).join(' '));
} catch (e) { console.log('FALHOU', e.message); } finally { await b.close(); }
