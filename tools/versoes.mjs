#!/usr/bin/env node
// Tempo de gráfica por imagem de duas versões completas do jogo, no mesmo browser e com a mesma corrida congelada, em blocos alternados (ABBA).
//   node tools/versoes.mjs urlA urlB [--quality baixa] [--escala 0.6] [--players 2] [--sky tarde] [--t 12,40] [--voltas 8]
// Para saber o erro da medição: a mesma versão dos dois lados.
import puppeteer from 'puppeteer-core'; import { vez } from './fila.mjs';
const A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; }, urls = [A[0], A[1]], N = +opt('voltas', 8); await vez('versoes');
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 60000, defaultViewport: { width: 1920, height: 1200 }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output', '--window-size=1920,1200'] });
const fim = setTimeout(() => { console.log('tempo esgotado'); b.close().then(() => process.exit(1)); }, 110000);
try {
  const P = []; for (const u of urls) {
    const p = await b.newPage(); p.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 200)));
    await p.evaluateOnNewDocument(() => { const raf = requestAnimationFrame.bind(window); window.__raf = raf; window.__pausa = false; window.requestAnimationFrame = (cb) => raf((t) => { if (window.__pausa) window.__guardado = cb; else cb(t); }); window.__segue = () => { window.__pausa = false; const g = window.__guardado; window.__guardado = null; if (g) raf(g); }; });
    await p.goto(`${u}?auto&skip&autopilot&players=${opt('players', 2)}&sky=${opt('sky', 'tarde')}&quality=${opt('quality', 'baixa')}`); await p.waitForFunction('window.__READY__ && __game.mode === "race"', { timeout: 50000 }); await p.evaluate(() => { const S = __game.sim; while (S.phase !== 'race') S.update(1 / 60); }); P.push(p);
  }
  for (const T of opt('t', '12').split(',').map(Number)) {
    for (const p of P) { await p.bringToFront(); await p.evaluate(async (T, esc) => { const G = __game, R = G.pipeline, S = G.sim; __segue(); while (S.raceTime < T) S.update(1 / 60); R.escala.fixa = esc; await new Promise((r) => setTimeout(r, 700)); __pausa = true; await new Promise((r) => setTimeout(r, 150)); R.medir = true;
      window.__bloco = async (n) => { const c = R.crono, a = {}; for (let i = 0; i < 60 && c.fila.length; i++) { await new Promise((r) => __raf(r)); c.recolhe(); } c.aoLer = (k, ms) => { a[k] = (a[k] || 0) + ms; }; const q = () => R.render(G.world.scene, G.views, 1 / 60, G.time); c.aoLer = () => {}; q(); q(); for (let i = 0; i < 60 && c.fila.length; i++) { await new Promise((r) => __raf(r)); c.recolhe(); } c.aoLer = (k, ms) => { (a[k] ||= []).push(ms); };
        for (let i = 0; i < n; i++) { q(); if (i % 3 === 2) await new Promise((r) => __raf(r)); } for (let i = 0; i < 60 && c.fila.length; i++) { await new Promise((r) => __raf(r)); c.recolhe(); } return { a, st: { draws: R.stats.draws, tris: R.stats.tris, escala: R.stats.scale } }; }; }, T, +opt('escala', 0.6)); }
    const v = [[], []], st = []; for (let i = 0; i < N; i++) for (const k of i % 2 ? [1, 0, 0, 1] : [0, 1, 1, 0]) { await P[k].bringToFront(); const r = await P[k].evaluate(() => __bloco(9)); v[k].push(r.a); st[k] = r.st; }
    // Outros programas a usar a gráfica só somam tempo: o quartil de baixo é o quadro menos perturbado. Passes que não correm em todos os quadros contam pela média.
    const q1 = (x) => { const y = x.slice().sort((p, q) => p - q); return y[y.length >> 2] || 0; }, passe = (bl, k) => { const x = bl.flatMap((o) => o[k] || []), f = bl.length * 9; return x.length >= f * 0.9 ? q1(x) : x.reduce((p, q) => p + q, 0) / f; };
    const nomes = [...new Set(v.flat().flatMap(Object.keys))], total = (bl) => nomes.reduce((t, k) => t + passe(bl, k), 0), razao = []; for (let i = 0; i + 3 < v[0].length; i += 4) razao.push(total(v[1].slice(i, i + 4)) / total(v[0].slice(i, i + 4)));
    const [a, b2] = v.map(total); console.log(`t=${T}: A ${a.toFixed(2)} ms, B ${b2.toFixed(2)} ms; B/A ${(b2 / a).toFixed(3)} (partes: ${razao.map((x) => x.toFixed(2)).join(' ')}); escala ${st.map((s) => s.escala).join('/')}; draws ${st.map((s) => s.draws).join('/')}; tris ${st.map((s) => (s.tris / 1e6).toFixed(2) + 'M').join('/')}`);
    console.log('  por passe (A/B): ' + nomes.map((k) => `${k} ${v.map((x) => passe(x, k).toFixed(2)).join('/')}`).join(', '));
  }
} catch (e) { console.log('FALHOU', e.message.slice(0, 500)); } finally { clearTimeout(fim); await b.close(); }
