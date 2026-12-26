// Ecrãs do telemóvel: para cada tamanho e cada ecrã confirma por código que nada sai do ecrã, nada se sobrepõe e os alvos têm 44 px, e fotografa.
//   Usa o banco de ensaio da interface (dev/ui.html), sem gráficos 3D:  npx vite build --config tools/ecras.config.mjs --outDir <pasta>
//   RAIZ=<pasta> node tools/servir.mjs 8032 --sem-browser ;  node tools/ecras.mjs http://127.0.0.1:8032 <pasta das fotografias> [tamanhos] [ecrãs]
import puppeteer from 'puppeteer-core'; import { mkdirSync } from 'node:fs'; import { vez } from './fila.mjs';
const [base, fora, soTam = '', soEcra = ''] = process.argv.slice(2), dorme = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(fora, { recursive: true });
// [nome, largura, altura, [cima, direita, baixo, esquerda] tapados pelo entalhe e pela barra do sistema]
const TAMANHOS = [['844x390', 844, 390], ['667x375', 667, 375], ['740x360', 740, 360], ['932x430', 932, 430], ['1180x820', 1180, 820], ['entalhe', 844, 390, [0, 47, 21, 47]], ['barra', 844, 340, [0, 47, 21, 47]], ['se-barra', 667, 331]].filter((t) => !soTam || soTam.split(',').includes(t[0]));
const nada = 'await dorme(500)', corre = 'skip(8); await dorme(600)', aviso = "const v=u.huds[0]; v.queue.length=0; v.cur=null; v.flashEnd=0; u.flash(0,'Bandeira preta e branca','perdido','À próxima são 5 segundos')";
const ECRAS = [
  ['titulo', 'ecra=titulo', 'await dorme(1200)'], ['carros', 'ecra=carros', nada], ['corrida', 'ecra=corrida', nada], ['corrida-fundo', 'ecra=corrida', "document.querySelector('.lista').scrollTop=9999; await dorme(300)"],
  ['conduz', 'ecra=controlos', nada], ['conduz2', 'ecra=controlos', "document.querySelectorAll('.lista .ops').forEach(o=>o.lastElementChild.click()); await dorme(300)"], ['carregar', 'ecra=carregar', nada], ['intro', 'ecra=intro', nada],
  ['luzes', 'ecra=luzes', 'await dorme(500)'], ['hud', 'ecra=hud&nivel=linha', corre], ['hud-partida', 'ecra=hud&nivel=w', "skip(3); hold((s,u)=>{ s.inputs[0].throttle=0; u.setLights(-1) }); await dorme(500)"],
  ['hud-cheio', 'ecra=hud&nivel=linha', `skip(9); hold((s,u)=>{ const w=u.huds[0]; w.watch=()=>{}; window.dica={pedal:-1,turn:-1}; const c=s.cars[0]; c.flag=2; c.pen=5; c.broken=1; c.wear=[.9,.6,.2,.1]; ${aviso}; }); await dorme(400)`],
  ['hud-contramao', 'ecra=hud', 'skip(6); hold((s)=>{ s.cars[0].wrongWay=true; s.cars[0].pit=1; }); await dorme(300)'], ['hud-meta', 'ecra=hud', "skip(6); hold((s,u)=>u.flash(0,'Vitória!','meta','Mais 5 s de penalização')); await dorme(300)"],
  ['hud-quali', 'ecra=hud&sim=real&sessao=quali', "skip(95); await dorme(300)"], ['pausa', 'ecra=pausa&t=4', nada], ['pausa-treino', 'ecra=pausa&t=4&sessao=treino', nada], ['resultados', 'ecra=resultados&t=9', nada], ['quali', 'ecra=quali&t=9', nada], ['repeticao', 'ecra=repeticao', nada], ['podio', 'ecra=podio&t=9', 'await dorme(1200)'],
].filter((e) => !soEcra || soEcra.split(',').includes(e[0]));

/** Corre na página: devolve a lista de problemas. zonas = o painel de corrida tem de deixar livres os sítios dos comandos. */
function verifica(margem, zonas) {
  const out = [], W = innerWidth, H = innerHeight, [mc, md, mb, me] = margem, nome = (e) => (e.className?.baseVal ?? e.className ?? '') + '<' + (e.parentElement?.className?.baseVal ?? e.parentElement?.className ?? '');
  const vis = (e) => { for (let x = e; x && x !== document.body; x = x.parentElement) { const s = getComputedStyle(x); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity < 0.05) return false; } return true; };
  const raiz = document.querySelector('#roda.on') || document.getElementById('ui'), L = [];
  const recorta = (r, e) => { let { left: l, top: t, right: d, bottom: b } = r; for (let x = e.parentElement; x && x !== raiz; x = x.parentElement) if (/(hidden|auto)/.test(getComputedStyle(x).overflow)) { const q = x.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); d = Math.min(d, q.right); b = Math.min(b, q.bottom); } return { l, t, d, b }; };
  for (const e of raiz.querySelectorAll('*')) {
    const alvo = e.matches('button,input,[role=slider]'), txt = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); if (!(alvo || txt || e.matches('canvas,.chapa,.bloco,.f-tel')) || e.closest('.tudo') || !vis(e)) continue;
    let r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
    if (alvo) { const rola = e.closest('.lista,.res-dir'); if (r.width < 43.5 || r.height < 43.5) out.push(`ALVO ${r.width.toFixed(0)}x${r.height.toFixed(0)} ${nome(e)} "${e.textContent.slice(0, 16)}"`); if (rola) { const c = recorta(r, e); if (c.b - c.t < r.height - 1) continue; } }
    if (txt && !alvo) { const g = document.createRange(); g.selectNodeContents(e); r = g.getBoundingClientRect(); const p = e.closest('button'), q = p?.getBoundingClientRect(); if (q && (r.left < q.left - 1 || r.right > q.right + 1 || r.top < q.top - 3 || r.bottom > q.bottom + 3)) out.push(`SAI DO BOTÃO ${nome(e)} "${e.textContent.slice(0, 24)}"`); }
    const c = recorta(r, e); if (c.d - c.l < 1 || c.b - c.t < 1) continue; if (txt && !alvo && c.d - c.l < r.width - 1.5) out.push(`CORTADO ${nome(e)} "${e.textContent.slice(0, 24)}"`);
    if (txt && !alvo) { const f = (c.b - c.t) * 0.16; c.t += f; c.b -= f; } // a caixa das letras é mais alta do que as letras
    if (c.l < me - 1 || c.t < mc - 1 || c.d > W - md + 1 || c.b > H - (e.closest('.lista') ? 0 : mb) + 1) out.push(`FORA ${nome(e)} "${(e.textContent || '').slice(0, 20)}" ${c.l | 0},${c.t | 0},${c.d | 0},${c.b | 0}`);
    if (txt && !alvo && zonas) { const p = e.closest('.tempos,.lugar,.flash,.oficina,.contrario,.so-w,.pedal,.bandeira,.bx,.h-bc')?.getBoundingClientRect(); if (p && (r.left < p.left - 0.5 || r.right > p.right + 0.5)) out.push(`SAI DO PAINEL ${nome(e)} "${e.textContent.slice(0, 20)}"`); }
    L.push({ e, c });
  }
  L.forEach((a, i) => { for (const b of L.slice(i + 1)) { if (a.e.contains(b.e) || b.e.contains(a.e) || (a.e.closest('.etiqueta') && b.e.closest('.etiqueta'))) continue; const w = Math.min(a.c.d, b.c.d) - Math.max(a.c.l, b.c.l), h = Math.min(a.c.b, b.c.b) - Math.max(a.c.t, b.c.t); if (w > 1.5 && h > 1.5) out.push(`SOBREPOSTO ${nome(a.e)} × ${nome(b.e)} ${w | 0}x${h | 0} "${(a.e.textContent || '').slice(0, 14)}|${(b.e.textContent || '').slice(0, 14)}"`); } });
  if (zonas) for (const s of ['.lugar', '.torre', '.tempos', '.mini', '.h-bc .vel', '.h-bc .mud']) if (!document.querySelector('.vm ' + s) || !vis(document.querySelector('.vm ' + s)) || document.querySelector('.vm ' + s).getBoundingClientRect().width < 10) out.push('FALTA ' + s);
  if (zonas) { const uw = W - me - md, uh = H - mc - mb, Z = { volante: [me, H - mb - uh * 0.55, me + uw * 0.36, H - mb], pedais: [W - md - uw * 0.32, H - mb - uh * 0.55, W - md, H - mb], botoes: [W - md - 60, mc, W - md, mc + uh * 0.45] };
    for (const e of document.querySelectorAll('.vm > *, .h-tc > *')) { if (e.matches('.h-tc,.festa,.partida') || !vis(e)) continue; const r = e.getBoundingClientRect(); if (r.width < 2) continue; for (const k in Z) { const z = Z[k], w = Math.min(r.right, z[2]) - Math.max(r.left, z[0]), h = Math.min(r.bottom, z[3]) - Math.max(r.top, z[1]); if (w > 1 && h > 1) out.push(`ZONA ${k} × ${nome(e)} ${w | 0}x${h | 0}`); } }
    for (const k in Z) { const z = Z[k], d = document.createElement('div'); d.className = 'provisorio'; d.style.cssText = `position:fixed;left:${z[0]}px;top:${z[1]}px;width:${z[2] - z[0]}px;height:${z[3] - z[1]}px;background:rgba(255,255,255,.12);outline:1px dashed #fff;outline-offset:-1px`; document.body.append(d); } } // só para a fotografia
  return out;
}

await vez('ecras'); const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 30000, args: ['--no-sandbox', '--mute-audio', '--disable-audio-output', '--hide-scrollbars'] }); let maus = 0;
setTimeout(() => { console.log('TEMPO ESGOTADO'); process.exit(3); }, 170000).unref();
try {
  for (const [tam, width, height, margem = [0, 0, 0, 0]] of TAMANHOS) {
    const p = await b.newPage(); await p.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true }); p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.location()?.url)) console.log('CONSOLA', m.text().slice(0, 300), m.location()?.url || ''); }); p.on('pageerror', (e) => { maus++; console.log('ERRO', String(e.stack || e).slice(0, 400)); });
    if (margem.some(Boolean)) { const c = await p.createCDPSession(); await c.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: margem[0], right: margem[1], bottom: margem[2], left: margem[3] } }); }
    for (const [nome, q, js] of ECRAS) {
      await p.goto(`${base}/dev/ui.html?movel=1&n=1&parado&${q}`); await p.waitForFunction('window.__READY__', { timeout: 15000 });
      await p.evaluate(`(async()=>{const dorme=(ms)=>new Promise(r=>setTimeout(r,ms));${js}})()`); const r = await p.evaluate(verifica, margem, /^(hud|luzes)/.test(nome)); maus += r.length;
      console.log(r.length ? `✗ ${tam} ${nome}\n   ${r.slice(0, 12).join('\n   ')}${r.length > 12 ? `\n   … mais ${r.length - 12}` : ''}` : `✓ ${tam} ${nome}`); await p.screenshot({ path: `${fora}/${tam}-${nome}.jpg`, type: 'jpeg', quality: 82 });
    }
    await p.close();
  }
} catch (e) { maus++; console.log('FALHOU', e.message.slice(0, 300)); } finally { await b.close(); }
console.log('problemas:', maus); process.exit(maus ? 1 : 0);
