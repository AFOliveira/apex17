// Tudo o que se corre antes de publicar, num só comando: node tools/movel_tudo.mjs [--so cpu|grafica] [--antes <commit ou pasta já compilada>] [--so-teste nome,nome] [--sair pasta]
// 1. compila para uma pasta temporária (nunca em dist/) e, ao mesmo tempo, corre em Node os testes da simulação; 2. serve a compilação e passa os testes com browser pela fila da gráfica, um a um.
//   LEVE=<leve.sh>  comando que põe os testes de CPU em prioridade mínima e escolhe quantos cabem conforme a temperatura (sem ele: nice 19, dois de cada vez)
//   PW=<pasta>      onde está o WebKit do Playwright (sem ele, o teste no motor do Safari é saltado e isso fica escrito no fim)
// Acaba com 0 só se tudo passou. Um teste adiado por haver alguém a jogar conta como "por correr", não como passado, e o comando acaba com 75.
import { spawn, execFileSync } from 'node:child_process'; import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'; import { createServer } from 'node:net'; import os from 'node:os'; import { join, resolve } from 'node:path'; import { fileURLToPath } from 'node:url';
const raiz = fileURLToPath(new URL('..', import.meta.url)), A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; }, so = opt('so', ''), escolha = opt('so-teste', '').split(',').filter(Boolean), quer = (n) => !escolha.length || escolha.includes(n);
const tmp = opt('sair') ? resolve(opt('sair')) : mkdtempSync(join(os.tmpdir(), 'apex17-publicar-')); mkdirSync(tmp, { recursive: true }); const LEVE = process.env.LEVE && existsSync(process.env.LEVE) ? [process.env.LEVE] : ['nice', '-n', '19'], CABEM = process.env.LEVE ? 4 : 2, NODE = process.execPath;
// falhas que já existiam antes da versão de telemóvel: não travam a publicação, mas aparecem sempre no fim. Qualquer outra linha má no mesmo teste conta como falha
const JA_ERA = { test_physics: /^FORA pose: salto por imagem/ }, MA = /^(FORA|FALHA)\b/;
const res = [], filhos = new Set(), t0 = Date.now(); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1)); process.on('exit', () => { for (const f of filhos) try { process.kill(f.pid); } catch { /* já acabou */ } });
/** Corre um comando, guarda a saída em <tmp>/<nome>.txt e resume numa linha. */
function corre(nome, cmd, { max = 180, espera = 0, env = {}, cwd = raiz } = {}) {
  return new Promise((fim) => { const t = Date.now(), p = spawn(cmd[0], cmd.slice(1), { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); let s = '', comecou = espera ? 0 : t, desistiu = false; filhos.add(p);
    const acaba = (m) => { clearInterval(cai); s += '\n' + m; p.kill(); setTimeout(() => p.kill('SIGKILL'), 3000).unref(); }; // a espera na fila da gráfica não conta como tempo do teste
    const cai = setInterval(() => { if (!comecou && s.split('\n').some((l) => l.trim() && !/à espera|^Skipping host/.test(l))) comecou = Date.now(); if (comecou && Date.now() - comecou > max * 1000) acaba('TEMPO MÁXIMO'); else if (!comecou && Date.now() - t > espera * 1000) { desistiu = true; acaba('a fila da gráfica nunca chegou'); } }, 500);
    for (const o of [p.stdout, p.stderr]) o.on('data', (d) => { s += d; }); p.on('error', (e) => { s += e.message; }); p.on('close', (c) => { clearInterval(cai); filhos.delete(p); writeFileSync(join(tmp, nome.replace(/\W+/g, '-') + '.txt'), s); const salto = /^SALTADO/m.test(s), mas = s.split('\n').filter((l) => MA.test(l)), velha = c === 1 && JA_ERA[nome] && mas.length > 0 && mas.every((l) => JA_ERA[nome].test(l)), r = { nome, estado: c === 75 || desistiu ? 'adiado' : velha ? 'já era' : c !== 0 ? 'FALHA' : salto ? 'saltado' : 'ok', seg: Math.round((Date.now() - t) / 1000) }; res.push(r); console.log(`${r.estado.padEnd(8)}${String(r.seg).padStart(4)}s  ${nome}`); if (r.estado === 'FALHA') console.log(s.split('\n').filter((l) => /falh|FALHA|erro|error|TEMPO|✗|not ok|PRETA/i.test(l)).slice(0, 8).map((l) => '            ' + l.slice(0, 220)).join('\n') || '            ' + s.slice(-300)); fim(r); }); });
}
async function junto(lista, n) { const q = lista.slice(); await Promise.all(Array.from({ length: n }, async () => { while (q.length) await q.shift()(); })); }
const compila = (nome, cwd, out) => corre(nome, [...LEVE, NODE, join(raiz, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', out, '--emptyOutDir'], { cwd, max: 120 });
/** Serve uma pasta num porto livre e confirma que é mesmo ela que responde: com o porto ocupado, servir.mjs sai sem erro e testava-se o jogo de outra pessoa. */
async function serve(dir) {
  const porto = await new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); }), url = `http://127.0.0.1:${porto}/`;
  const p = spawn(NODE, [join(raiz, 'tools/servir.mjs'), String(porto), '--sem-browser'], { env: { ...process.env, RAIZ: dir, SEM_ENERGIA: '1', MEDIDAS: join(tmp, 'medidas.jsonl') }, stdio: 'ignore' }); filhos.add(p); const certo = readFileSync(join(dir, 'index.html'), 'utf8');
  for (let k = 0; k < 40; k++) { await new Promise((r) => setTimeout(r, 100)); const t = await fetch(url).then((r) => r.text(), () => ''); if (t === certo) return url; if (t) break; } throw new Error(`o servidor de ${dir} não responde com a compilação certa`);
}

// ---------- 1. compilações e testes sem gráfica ----------
const novo = join(tmp, 'novo'), antes = opt('antes', ''); let velho = '';
const cpu = readdirSync(join(raiz, 'tools')).filter((f) => /^test_.*\.mjs$/.test(f)).map((f) => f.replace('.mjs', '')).filter((n) => so !== 'grafica' && quer(n)).map((n) => () => corre(n, [...LEVE, NODE, join('tools', n + '.mjs')], { max: 240 }));
if (so !== 'grafica' && quer('movel_ritmo')) await corre('movel_ritmo', [...LEVE, NODE, 'tools/movel_ritmo.mjs', 'spa', '60']); // antes dos outros e sozinho: mede tempo de processador, e acompanhado dava o triplo
if (so !== 'cpu') {
  if (antes && existsSync(join(antes, 'index.html'))) velho = resolve(antes);
  else if (antes) { const f = join(tmp, 'fonte-antes'); rmSync(f, { recursive: true, force: true }); mkdirSync(f); execFileSync('sh', ['-c', 'git -C "$1" archive "$2" | tar x -C "$3"', 'sh', raiz, antes, f]); symlinkSync(join(raiz, 'node_modules'), join(f, 'node_modules')); velho = join(tmp, 'antes'); cpu.unshift(() => compila('compilar versão anterior', f, velho)); }
}
cpu.unshift(() => compila('compilar', raiz, novo)); console.log(`saídas em ${tmp}`); await junto(cpu, CABEM);

// ---------- 2. com browser, um de cada vez (cada teste espera a sua vez na fila) ----------
if (so !== 'cpu' && existsSync(join(novo, 'index.html'))) {
  const url = await serve(novo), urlA = velho && existsSync(join(velho, 'index.html')) ? await serve(velho) : '', f = (n) => join(tmp, n), B = { max: 210, espera: 1800 }, T = (nome, arq, args = [], env = {}) => quer(nome) && [nome, [NODE, join('tools', arq + '.mjs'), ...args], { ...B, env }];
  const lista = [
    T('computador: menus', 'menutest', [url, f('menu')]), T('computador: ?movel=0', 'menutest', [url + '?movel=0', f('menu0')]), T('computador: teclas', 'keytest', [url]), T('computador: fim da corrida', 'endtest', [url, f('fim')]),
    urlA && T('computador igual ao anterior', 'movel_igual', [urlA, url, '', f('igual')]), urlA && T('computador igual com ?movel=0', 'movel_igual', [urlA, url, '&movel=0', f('igual0')]),
    T('telemóvel: iPhone 844x390', 'moveltest', [url, f('iphone')], { PERFIL: 'iphone', TELA: '844x390' }), T('telemóvel: Android 740x360', 'moveltest', [url, f('android')], { PERFIL: 'android', TELA: '740x360' }), T('telemóvel: iPhone pequeno 667x375', 'moveltest', [url, f('iphonese')], { PERFIL: 'iphone', TELA: '667x375' }),
    T('telemóvel: motor do Safari', 'movelwebkit', [url, f('safari')]), T('telemóvel: iPhone antigo', 'movelwebkit', [url, f('safari-antigo')], { ANTIGO: '1' }),
  ].filter(Boolean);
  for (const t of lista) { const r = await corre(...t); if (r.estado === 'adiado') { for (const o of lista.slice(lista.indexOf(t) + 1)) res.push({ nome: o[0], estado: 'adiado', seg: 0 }); console.log('Há alguém a jogar: os testes com gráfica ficam por correr.'); break; } }
  if (!urlA && !escolha.length) console.log('(sem --antes: não se comparou o computador com a versão anterior)');
}
const conta = (e) => res.filter((r) => r.estado === e).length; console.log(`\n${conta('ok')} passaram, ${conta('já era')} com a falha que já tinham, ${conta('FALHA')} falharam, ${conta('adiado')} por correr, ${conta('saltado')} saltados, em ${Math.round((Date.now() - t0) / 1000)} s`); for (const r of res) if (r.estado !== 'ok') console.log(`  ${r.estado}: ${r.nome}`);
process.exit(conta('FALHA') ? 1 : conta('adiado') ? 75 : 0);
