// Que voltas contam para o quadro mundial (src/rede/mundo.js, Voltas). Só simulação: node tools/test_voltas.mjs
import { getTrack } from '../src/core/track.js'; import { RaceSim } from '../src/sim/index.js'; import { Voltas } from '../src/rede/mundo.js';
let mau = 0; const ok = (n, c, x = '') => { console.log(c ? '  ok   ' : '  FALHA', n, c ? '' : x); if (!c) mau++; }, track = getTrack('redbull');
/** Uma sessão de duas voltas. guia(sim, T): o que a pessoa faz em cada passo. */
function sessao({ help = 'nao', regras = true, antes = null, guia = () => {}, session = 'quali', nome = 'Mia' }) {
  const p = [{ name: nome, teamIndex: 3, help }], sim = new RaceSim({ track, difficulty: 'medio', session, laps: 2, seed: 5, players: p, regras }), V = new Voltas(sim, { circuito: 'redbull', pessoas: p, regras }, antes); sim.startLights(); const voltas = [];
  for (let T = 0; T < 400 && !sim.cars[0].finished; T += 1 / 60) { guia(sim, T); sim.update(1 / 60); for (const e of sim.drainEvents()) if (e.type === 'lap' && e.car === 0) { voltas.push(e); V.volta(e); } V.passo(); } return { V, voltas, sim };
}
const fundo = (sim) => sim.setInput(0, { throttle: 1 }), ms = (l) => Math.round(Math.min(...l.map((e) => e.time)) * 1000);
let a = sessao({ help: 'w', guia: fundo }); ok('fácil: conta, no quadro do fácil', a.voltas.length === 2 && a.V.lista[0].tempo === ms(a.voltas) && a.V.lista[0].modo === 'f', JSON.stringify(a.V.lista));
let b = sessao({ guia: (s, T) => T < 0.1 && s.autopilot(0, true) }); ok('difícil guiado pelo computador: não conta', b.voltas.length === 2 && b.V.lista[0].tempo === 0, JSON.stringify(b.V.lista));
let c = sessao({ guia: (s, T) => { if (T < 0.1) s.autopilot(0, true); } }); c.V.volta({ car: 0, time: 80, deleted: false }); c.V.suja[0] = false; c.V.volta({ car: 0, time: 81.2345, deleted: false }); ok('a volta a seguir, já sem ajuda, conta', c.V.lista[0].tempo === 81235, JSON.stringify(c.V.lista)); c.V.volta({ car: 0, time: 70, deleted: true }); ok('volta anulada não conta', c.V.lista[0].tempo === 81235); c.V.volta({ car: 4, time: 60 }); ok('as dos adversários também não', c.V.lista.length === 1 && c.V.lista[0].tempo === 81235);
let d = sessao({ help: 'w', regras: false, guia: fundo }); ok('sem penalizações: não conta', d.voltas.length === 2 && d.V.lista[0].tempo === 0);
const nova = (antes, o = {}) => new Voltas(a.sim, { circuito: 'redbull', pessoas: [{ name: 'Mia', teamIndex: 3 }], regras: true, ...o }, antes); ok('a volta da qualificação ainda vale na corrida', nova(a.V).lista[0].tempo === a.V.lista[0].tempo); ok('mas não noutra pista', nova(a.V, { circuito: 'spa' }).lista[0].tempo === 0); ok('nem para outra pessoa', nova(a.V, { pessoas: [{ name: 'Rui', teamIndex: 3 }] }).lista[0].tempo === 0);
a.V.lista[0].letras = 'MIA'; ok('nem depois de já estar no quadro', nova(a.V).lista[0].tempo === 0); console.log(mau ? mau + ' FALHAS' : 'Sem falhas'); process.exit(mau ? 1 : 0);
