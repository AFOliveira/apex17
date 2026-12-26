#!/usr/bin/env node
// Custo de GPU por material/grupo com a corrida congelada: alterna "tudo" e "sem X" no mesmo frame, por isso a frequência da gráfica não engana.
//   node tools/custos.mjs [--t 12] [--quality baixa] [--escala 0.6] [--n 10] [--so regex] [--antes "js"]
import puppeteer from 'puppeteer-core'; import os from 'node:os';
import { vez } from './fila.mjs'; await vez('custos');
const A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; };
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 90000, defaultViewport: { width: 1920, height: 1200 }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output', '--disable-gpu-watchdog', '--window-size=1920,1200'] });
const fim = setTimeout(() => { console.log('tempo esgotado'); b.close().then(() => process.exit(1)); }, 85000);
try {
  const p = await b.newPage(); p.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300))); p.on('console', (m) => { if (m.type() === 'error') console.log('[erro]', m.text().slice(0, 300)); });
  await p.evaluateOnNewDocument(() => { const raf = requestAnimationFrame.bind(window); window.__raf = raf; window.__pausa = false; window.requestAnimationFrame = (cb) => raf((t) => (window.__pausa ? 0 : cb(t))); });
  await p.goto(`http://127.0.0.1:5173/?auto&skip&players=2&autopilot&sky=${opt('sky', 'tarde')}&quality=${opt('quality', 'baixa')}${opt('q', '')}`); await p.waitForFunction('window.__READY__ && __game.mode === "race"', { timeout: 60000 });
  const r = await p.evaluate(async (T, esc, N, so, antes, ab) => {
    const G = __game, P = G.pipeline, S = G.sim; while (S.phase !== 'race') S.update(1 / 60); while (S.raceTime < T) S.update(1 / 60);
    P.escala.fixa = esc; await new Promise((r) => setTimeout(r, 900)); __pausa = true; await new Promise((r) => setTimeout(r, 200)); if (antes) await (0, eval)(`(async()=>{${antes}})()`);
    const grupos = new Map(), add = (k, o) => { if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(o); };
    G.world.scene.traverse((o) => { if (!(o.isMesh || o.isPoints || o.isLine) || !o.visible) return; let q = o, dono = 'mundo'; while (q) { if (G.visuals.some((v) => v.root === q)) dono = 'carro'; for (const k in G.world.parts) if (G.world.parts[k].group === q) dono = k; if (q === (G.fx.group || G.fx.root)) dono = 'fx'; q = q.parent; } const m = Array.isArray(o.material) ? o.material[0] : o.material; add(`${dono}/${dono === 'carro' ? '' : (o.name || '').replace(/[\d_.-]+$/, '') + ':'}${m.name || m.customProgramCacheKey?.().slice(0, 18).replace(/\s+/g, ' ') || m.type}`, o); add(`= ${dono}`, o); });
    P.medir = true; const c = P.crono, le = { cena: 0, tudo: 0 }; let acum = {}; c.aoLer = (n, ms) => { acum[n] = (acum[n] || 0) + ms; };
    const quadro = () => P.render(G.world.scene, G.views, 1 / 60, G.time), escoa = async () => { for (let i = 0; i < 40 && c.fila.length; i++) { await new Promise((r) => __raf(r)); c.recolhe(); } };
    // alterna A/B quadro a quadro, 4 por rAF, para a gráfica ficar sempre cheia; o nome do passe leva o lado
    let lado = 'A'; const ini = c.inicio.bind(c); c.inicio = (n) => ini(n + '|' + lado); const v = { A: [], B: [] }; c.aoLer = (n, ms) => { acum[n] = (acum[n] || 0) + ms; const [q, l] = n.split('|'); if (q === 'cena') v[l].push(ms); };
    const med = (x) => { const y = x.slice().sort((a, b) => a - b); return y[y.length >> 1] || 0; }, par = (x) => { const o = []; for (let i = 0; i + 1 < x.length; i += 2) o.push(x[i] + x[i + 1]); return o; };
    for (let i = 0; i < 12; i++) { quadro(); quadro(); await new Promise((r) => __raf(r)); } await escoa(); acum = {}; v.A.length = 0;
    for (let i = 0; i < 10; i++) { for (let j = 0; j < 3; j++) quadro(); await new Promise((r) => __raf(r)); } await escoa(); const st = { ...P.stats }, passes = Object.fromEntries(Object.entries(acum).map(([k, x]) => [k.split('|')[0], +(x / 30).toFixed(2)])), base = [med(par(v.A)), Object.values(passes).reduce((a, b) => a + b, 0)], out = [];
    // quem é desenhado em segundo sai mais barato: ABBA, BAAB, ... reparte esse viés; a linha nula mostra o erro que sobra
    const ABBA = (i) => (i % 2 ? [1, 0, 0, 1] : [0, 1, 1, 0]);
    if (ab) { window.G = G; for (const linha of ['(v)=>{/* nula: erro da medição */}', ...ab.split(';;')]) { const f = (0, eval)(linha); f(1); quadro(); quadro(); const sb = { ...P.stats }; f(0); quadro(); quadro(); await escoa(); v.A.length = v.B.length = 0;
      for (let i = 0; i < N * 2; i++) { for (const k of ABBA(i)) { lado = k ? 'B' : 'A'; f(k); quadro(); } await new Promise((r) => __raf(r)); } lado = 'A'; f(0); await escoa(); out.push(['= ' + linha.slice(0, 110), +(med(par(v.A)) - med(par(v.B))).toFixed(2), st.draws - sb.draws, Math.round((st.tris - sb.tris) / 1e3)]); }
      return { base: base.map((x) => +x.toFixed(2)), passes, st, out }; }
    grupos.set('= (nada: erro da medição)', []);
    for (const [k, L] of grupos) { if (so && L.length && !new RegExp(so).test(k)) continue; const vis = L.map((o) => o.layers.mask); lado = 'B'; L.forEach((o) => (o.layers.mask = 0)); quadro(); const d = st.draws - P.stats.draws, t = st.tris - P.stats.tris; L.forEach((o, i) => (o.layers.mask = vis[i])); if (d <= 0 && L.length) continue; await escoa(); v.A.length = v.B.length = 0;
      for (let i = 0; i < N; i++) { for (const k of ABBA(i)) { lado = k ? 'B' : 'A'; if (k) L.forEach((o) => (o.layers.mask = 0)); quadro(); if (k) L.forEach((o, i) => (o.layers.mask = vis[i])); } await new Promise((r) => __raf(r)); } lado = 'A'; await escoa(); out.push([k, +(med(par(v.A)) - med(par(v.B))).toFixed(2), d, Math.round(t / 1e3)]); }
    return { base: base.map((x) => +x.toFixed(2)), passes, st, out: out.sort((a, b) => b[1] - a[1]) };
  }, +opt('t', 12), +opt('escala', 0.6), +opt('n', 10), opt('so', ''), opt('antes', ''), opt('ab', ''));
  console.log(`cena ${r.base[0]} ms, total ${r.base[1]} ms; draws ${r.st.draws}, tris ${(r.st.tris / 1e6).toFixed(2)}M, nível ${r.st.quality}`); console.log(JSON.stringify(r.passes)); for (const [k, ms, d, t] of r.out) if (Math.abs(ms) > 0.12 || k[0] === '=') console.log(`${String(ms).padStart(6)} ms  ${String(d).padStart(4)} draws ${String(t).padStart(5)}k tri  ${k}`);
} catch (e) { console.log('FALHOU', e.message.slice(0, 600)); } finally { clearTimeout(fim); await b.close(); }
