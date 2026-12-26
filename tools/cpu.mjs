#!/usr/bin/env node
// Tempo de processador por quadro, por fio do Chrome (jogo, processo da gráfica, compositor), e funções mais caras do jogo. node tools/cpu.mjs [url] [consulta extra]
import puppeteer from 'puppeteer-core'; const url = process.argv[2] || 'http://127.0.0.1:5173/', extra = process.argv[3] || '';
import { vez } from './fila.mjs'; await vez('cpu');
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 60000, defaultViewport: { width: 1920, height: 1200 }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output', '--autoplay-policy=no-user-gesture-required', '--window-size=1920,1200'] });
try {
  const p = await b.newPage(); await p.goto(url + '?auto&skip&players=2&autopilot&quality=baixa' + extra); await p.waitForFunction('window.__READY__ && __game.mode === "race"', { timeout: 50000 });
  await p.evaluate(() => { const S = __game.sim; while (S.phase !== 'race') S.update(1 / 60); while (S.raceTime < 8) S.update(1 / 60); }); await new Promise((r) => setTimeout(r, 2500));
  const n0 = await p.evaluate(() => __game.pipeline.quadro); await p.tracing.start({ categories: ['toplevel', 'disabled-by-default-v8.cpu_profiler', 'gpu'] }); await new Promise((r) => setTimeout(r, 3000)); const buf = await p.tracing.stop(), quadros = await p.evaluate(() => __game.pipeline.quadro) - n0;
  const T = JSON.parse(new TextDecoder().decode(buf)).traceEvents, nome = {}; for (const e of T) if (e.name === 'thread_name') nome[e.pid + '/' + e.tid] = e.args.name; const pn = {}; for (const e of T) if (e.name === 'process_name') pn[e.pid] = e.args.name;
  const fios = {}; for (const e of T) if (e.ph === 'X' && /toplevel/.test(e.cat)) (fios[e.pid + '/' + e.tid] ||= []).push(e); const L = [];
  for (const k in fios) { const v = fios[k].sort((a, b) => a.ts - b.ts); let fim = 0, s = 0, c = 0; for (const e of v) if (e.ts >= fim) { s += e.dur || 0; c += e.tdur || 0; fim = e.ts + (e.dur || 0); } L.push([s / 1e3 / quadros, c / 1e3 / quadros, `${pn[k.split('/')[0]]} / ${nome[k]}`]); }
  console.log(`${quadros} quadros em 3 s (~${(quadros / 3).toFixed(0)} fps); ms por quadro: relógio (processador)`); for (const [s, c, k] of L.sort((a, b) => b[0] - a[0]).slice(0, 8)) console.log(`  ${s.toFixed(2)} (${c.toFixed(2)})  ${k}`);
  const nos = {}, self = {}; for (const e of T) if (e.name === 'ProfileChunk') { const c = e.args.data; for (const n of c.cpuProfile?.nodes || []) nos[e.id + n.id] = n.callFrame; const s = c.cpuProfile?.samples || [], d = c.timeDeltas || []; s.forEach((x, i) => { const f = nos[e.id + x]; if (!f) return; const k = `${f.functionName || '(anónima)'} ${(f.url || '').split('/').slice(-2).join('/').split('?')[0]}:${f.lineNumber ?? ''}`; self[k] = (self[k] || 0) + d[i]; }); }
  console.log('funções (ms por quadro, próprias):'); for (const [k, v] of Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 26)) console.log(`  ${(v / 1e3 / quadros).toFixed(2)}  ${k}`);
} catch (e) { console.log('FALHOU', e.message); } finally { await b.close(); }
