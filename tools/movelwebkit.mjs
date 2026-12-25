// Corre o jogo no motor do Safari (WebKit do Playwright, em Linux) com um iPhone ao baixo e junta todos os erros de JavaScript, CSS e WebGL.
//   PW=<pasta onde se instalou o playwright> node tools/movelwebkit.mjs <url> [prefixo das imagens] [parâmetros a juntar]
// O Playwright não faz parte do projeto: sem PW (ou sem o WebKit instalado) o teste salta e diz porquê. É o motor do Safari, não é um iPhone: a gráfica, a memória e o som são os do computador.
import { createRequire } from 'node:module'; import { existsSync } from 'node:fs'; import { limita, PERFIS } from './movel_limites.mjs'; import { vez } from './fila.mjs';
const PW = process.env.PW || '', url = process.argv[2] || 'http://127.0.0.1:8035/', pre = process.argv[3] || '', mais = process.argv[4] ?? '?auto&skip&players=1&movel=1&circuito=spa&autopilot', dorme = (ms) => new Promise((r) => setTimeout(r, ms));
if (!PW || !existsSync(PW + '/node_modules/playwright')) { console.log('SALTADO: falta o WebKit do Playwright (variável PW)'); process.exit(0); }
process.env.PLAYWRIGHT_BROWSERS_PATH ||= PW + '/navegadores'; process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS ||= '1';
const { webkit } = createRequire(PW + '/')('playwright'); await vez('movelwebkit'); let maus = 0; const vistos = new Map(), t0 = Date.now();
const nota = (tipo, t) => { t = String(t).slice(0, 700); const k = tipo + t.replace(/\d+/g, '#'); vistos.set(k, (vistos.get(k) || 0) + 1); if (vistos.get(k) > 1) return; const grave = tipo !== 'aviso' && tipo !== 'info'; if (grave) maus++; console.log(`[${tipo}] ${((Date.now() - t0) / 1000).toFixed(0)}s`, t); };
const b = await webkit.launch({ headless: true }); setTimeout(() => { console.log('FALHA tempo máximo'); b.close().finally(() => process.exit(2)); setTimeout(() => process.exit(2), 3000); }, +(process.env.MAXIMO || 100) * 1000).unref();
try {
  const c = await b.newContext({ viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' });
  await c.addInitScript(limita, PERFIS.iphone); const p = await c.newPage(); // com SEM_LIMITES=1 vê-se o WebKit do Linux tal como é
  p.on('console', (m) => { const t = m.text(); if (m.type() === 'error') nota('erro', t); else if (m.type() === 'warning') nota(/WebGL|THREE|INVALID/.test(t) ? 'webgl' : 'aviso', t); else if (/desligad|tempo|incompleto/.test(t)) nota('info', t); });
  p.on('pageerror', (e) => nota('exceção', e.stack || e.message)); p.on('crash', () => nota('erro', 'a página foi abaixo')); p.on('response', (r) => { if (r.status() >= 400) nota('http', `${r.status()} ${r.url()}`); }); p.on('requestfailed', (r) => nota('pedido', `${r.url()} ${r.failure()?.errorText}`));
  const foto = async (n) => { if (pre) await p.screenshot({ path: `${pre}-${n}.jpg`, type: 'jpeg', quality: 80, timeout: 15000 }).catch((e) => nota('aviso', 'sem fotografia: ' + e.message.slice(0, 200))); };
  const imagem = async (n) => { const r = await p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => { const c = document.getElementById('cena'), t = document.createElement('canvas'); t.width = 160; t.height = 74; const x = t.getContext('2d'); x.drawImage(c, 0, 0, 160, 74); const d = x.getImageData(0, 0, 160, 74).data; let s = 0, m = 0, n = 0; for (let i = 0; i < d.length; i += 4) { const v = d[i] + d[i + 1] + d[i + 2]; s += v; m = Math.max(m, v); if (v > 60) n++; } ok({ media: +(s / 160 / 74 / 3).toFixed(1), max: Math.round(m / 3), cheio: +(n / 160 / 74).toFixed(2), tela: [c.width, c.height] }); }))); const bom = r.max > 90 && r.cheio > 0.03; if (!bom) maus++; console.log(bom ? 'imagem ok   ' : 'IMAGEM PRETA', n, JSON.stringify(r)); };
  await p.goto(url + mais, { timeout: 30000 }); await p.waitForFunction('window.__READY__ === true || !document.getElementById("aviso").hidden', null, { timeout: 80000 });
  const av = await p.evaluate(() => (document.getElementById('aviso').hidden ? '' : document.getElementById('aviso').textContent)); if (av) nota('erro', 'aviso no ecrã: ' + av);
  if (!av) {
    if (/auto/.test(mais)) await p.waitForFunction('__game.mode === "race" && __game.sim.phase === "race"', null, { timeout: 30000 }).catch(() => nota('erro', 'a corrida não começa'));
    await dorme(4000); await imagem('1'); await foto('1');
    console.log('estado', JSON.stringify(await p.evaluate(() => { const G = __game, gl = G.pipeline?.gl; return { modo: G.mode, fase: G.sim?.phase, kmh: Math.round((G.sim?.cars[0]?.speed || 0) * 3.6), fps: Math.round(G.fps), nivel: G.pipeline?.stats.quality, mundo: G.worldKey, escala: +G.pipeline?.stats.scale.toFixed(2), z: G.pipeline?.invertido, glErro: gl?.getError(), movel: document.documentElement.className, som: G.audio?.ctx?.state }; })));
    if (/auto/.test(mais)) { await p.evaluate(() => { for (let i = 0; i < 60; i++) __game.sim.update(1 / 60); __game.rigs[0].nextMode(); }); await dorme(2500); await imagem('2'); await foto('2'); }
  }
  const r = await p.evaluate(() => window.__LIMITES?.relatorio()); if (r) { for (const f of r.falhas) nota('limite', f); delete r.falhas; console.log('limites', JSON.stringify(r, null, 1).replace(/\n\s+/g, ' ')); }
} catch (e) { nota('FALHOU', e.message); } finally { await Promise.race([b.close(), dorme(4000)]); }
for (const [k, n] of vistos) if (n > 1) console.log(`  x${n}`, k.slice(0, 110)); console.log('problemas:', maus); process.exit(maus ? 1 : 0);
