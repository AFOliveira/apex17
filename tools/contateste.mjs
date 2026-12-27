// Uma visita inteira como a de uma pessoa (abrir, correr, conduzir, fechar) e o que a contagem mandou: node tools/contateste.mjs <morada> . Junta ?conta=1: fica marcada como teste (apagar: LIMPA=1 node tools/quem.mjs). FECHA=1: fecha a página a meio da corrida
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { vez } from './fila.mjs'; await vez('contateste');
const url = process.argv[2] || 'http://127.0.0.1:8017/', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find(existsSync), headless: true, defaultViewport: { width: 1280, height: 800 }, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', '--mute-audio', '--disable-audio-output', '--user-agent=Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36'] }); // no arranque: posto na página, perdia-se no aviso de fechar e o servidor tomava-o por um robô
let mau = 0; const ok = (n, c, x = '') => { console.log(c ? '  ok   ' : '  FALHA', n, x); if (!c) mau++; };
try {
  const p = await b.newPage(), m = []; p.on('pageerror', (e) => ok('sem erros na página', false, e.message));
  p.on('request', (r) => { if (r.url().endsWith('/conta')) m.push(JSON.parse(r.postData() || '{}')); }); await p.goto(url + '?conta=1&lang=pt'); await p.waitForFunction('window.__READY__ === true', { timeout: 60000 }); await sleep(800);
  ok('avisa quando abre e quando o 3D aparece', m.length === 2 && m[0].pronto === 0 && m[1].pronto > 0, `(${m[1]?.pronto} s)`);
  const clica = async (re) => { if (!(await p.evaluate((s) => { const e = [...document.querySelectorAll('#ui button')].find((q) => new RegExp(s, 'i').test(q.textContent) && q.offsetParent !== null); e?.click(); return !!e; }, re))) throw new Error('não há botão ' + re); };
  await p.keyboard.press('Space'); await sleep(500); await clica('^1 jogador'); await sleep(700); await p.keyboard.press('Space'); await sleep(700); await clica('^Ir para a grelha');
  await p.waitForFunction('__game.mode === "intro"', { timeout: 90000 }); await p.keyboard.press('Space'); await p.waitForFunction('__game.mode === "race"', { timeout: 20000 }); await sleep(300); ok('conta a partida', m.at(-1).partidas === 1 && m.at(-1).circuito !== '', m.at(-1).circuito);
  await p.waitForFunction('__game.sim.phase === "race"', { timeout: 20000 }); await sleep(3000); await p.keyboard.down('KeyW'); await sleep(12000);
  if (process.env.FECHA) { const id = m.at(-1).id; await p.goto('about:blank'); await sleep(1500); console.log(`fechou a meio da corrida: a visita ${id} tem de ter uns 12 segundos na base de dados`); await b.close(); process.exit(0); } // o aviso de fechar a página não se vê daqui (o puppeteer perde-o)
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }); await sleep(800); // como quem muda de separador
  const u = m.at(-1); ok('conta só o tempo a andar', u.segundos >= 9 && u.segundos <= 13, `(${u.segundos} s, com o acelerador 12 s)`); ok('é sempre a mesma visita', new Set(m.map((x) => x.id)).size === 1, `${m.length} avisos`); ok('não leva nomes', Object.keys(u).sort().join() === 'acabadas,amigos,ap,circuito,convite,de,dois,id,juntos,lg,partidas,pronto,segundos'); console.log(JSON.stringify(u));
} catch (e) { ok('até ao fim', false, e.message); } finally { await b.close(); } console.log(mau ? mau + ' FALHAS' : 'Sem falhas'); process.exit(mau ? 1 : 0);
