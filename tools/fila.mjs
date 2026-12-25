// Fila única da gráfica: só um teste com browser de cada vez em toda a máquina, para as medições serem fiáveis e o portátil não aquecer.
//   import { vez, versao } from './fila.mjs'; await vez('nome'); ... (liberta sozinha ao sair)
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'; import os from 'node:os';
const D = os.tmpdir() + '/apex17-grafica', dorme = (ms) => new Promise((r) => setTimeout(r, ms));
/** Tempo de gráfica (ns) gasto até agora pelos browsers abertos por pessoas (os de teste são headless). */
function graficaDaPessoa() {
  let soma = 0;
  for (const pid of readdirSync('/proc')) { if (!/^\d+$/.test(pid)) continue;
    try { const cmd = readFileSync(`/proc/${pid}/cmdline`, 'latin1'); if (!cmd.includes('--type=gpu-process') || cmd.includes('headless')) continue; const vistos = new Set();
      for (const f of readdirSync(`/proc/${pid}/fdinfo`)) { let t; try { t = readFileSync(`/proc/${pid}/fdinfo/${f}`, 'utf8'); } catch { continue; } const c = /drm-client-id:\s*(\d+)/.exec(t); if (!c || vistos.has(c[1])) continue; vistos.add(c[1]); soma += +(/drm-engine-render:\s*(\d+)/.exec(t)?.[1] || 0); }
    } catch { /* o processo acabou ou é de outra pessoa */ } }
  return soma;
}
/** Alguém está a jogar? (o browser usa mais de `lim` da gráfica durante 1 s) */
export async function aJogar(lim = 0.2) { const a = graficaDaPessoa(), t = performance.now(); await dorme(1000); return (graficaDaPessoa() - a) / 1e6 / (performance.now() - t) > lim; }
/** Só está livre depois de 8 s seguidos quase sem uso (um menu ou uma pausa esquecidos contam como livre): uma pausa para falar não é o fim do jogo. */
async function sossego() { for (let i = 0; i < 8; i++) if (await aJogar(0.14)) return false; return true; }
/** Enquanto um teste corre: se alguém volta a jogar, o teste acaba logo (código 75) e o browser dele fecha. */
async function vigia() { for (;;) { await new Promise((r) => setTimeout(r, 500).unref()); if (await aJogar(0.2)) { console.log('ESTAO_A_JOGAR: teste interrompido'); process.exit(75); } } }

export async function vez(nome = 'teste') {
  // Quem joga está primeiro: nenhum teste toca na gráfica enquanto houver jogo a correr. MESMO_A_JOGAR=1 ignora.
  if (!process.env.MESMO_A_JOGAR) { const lim = Date.now() + 1000 * +(process.env.ESPERA ?? 60); let dito = false; while (!(await sossego())) { if (!dito) { dito = true; console.log('(estão a jogar: à espera)'); } if (Date.now() > lim) { console.log('ESTAO_A_JOGAR: teste adiado'); process.exit(75); } await dorme(2000); } }
  try { os.setPriority(0, +(process.env.NICE ?? 10)); } catch { /* já tem prioridade mais baixa */ } const t0 = Date.now(); let avisei = false;
  for (;;) {
    // com /tmp/apex17-urgente (menos de 4 min) só passa quem tiver URGENTE=1: testes de uma versão prestes a ser publicada
    if (!process.env.URGENTE) { let espera = false; try { espera = Date.now() - statSync(os.tmpdir() + '/apex17-urgente').mtimeMs < 240000; } catch { /* sem urgência */ } if (espera) { await dorme(1000); continue; } }
    try { mkdirSync(D); writeFileSync(D + '/dono', `${process.pid} ${nome}`); break; } catch { /* ocupada */ }
    try { const pid = +readFileSync(D + '/dono', 'utf8').split(' ')[0]; let vivo = true; try { process.kill(pid, 0); } catch { vivo = false; } if (!vivo || Date.now() - statSync(D).mtimeMs > 120000) rmSync(D, { recursive: true, force: true }); } catch { /* ainda a ser criada */ }
    if (!avisei && Date.now() - t0 > 3000) { avisei = true; console.log('(à espera da vez na gráfica)'); } await dorme(300 + Math.random() * 300);
  }
  const larga = () => { try { if (+readFileSync(D + '/dono', 'utf8').split(' ')[0] === process.pid) rmSync(D, { recursive: true, force: true }); } catch { /* já livre */ } };
  process.on('exit', larga); for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(1)); if (!process.env.MESMO_A_JOGAR) vigia(); return larga;
}
