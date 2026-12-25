// Aquecimento da simulação, para chamar durante o ecrã de carregamento. O motor de JavaScript só compila a física e os pilotos depois de os ver
// trabalhar, e volta atrás sempre que aparece um caso novo (primeira relva, primeiro muro, primeira paragem). Sem isto, a primeira corrida depois
// de abrir o jogo faz esse trabalho aos solavancos, com os jogadores já na pista. Aqui corre-se um ensaio curto e invisível que passa por todos esses casos.
// Não mexe em nada da corrida a sério: tem a sua própria RaceSim, com o seu próprio acaso.
import { RaceSim } from './index.js';
import { Recorder } from './recorder.js';
import { decimais } from './vehicle.js';

const DT = 1 / 60, FATIA = 10; // ms de trabalho entre pausas
let feito = false;

/** respira: função assíncrona chamada entre fatias, para o ecrã de carregamento não parar. Só trabalha na primeira vez. */
export async function aquece(track, respira = () => new Promise((r) => setTimeout(r)), segundos = 24) {
  if (feito) return; feito = true;
  const sim = new RaceSim({ track, laps: 2, difficulty: 'medio', players: [{ teamIndex: 0 }, { teamIndex: 1 }], seed: 4 }), rec = new Recorder(sim, { hz: 30 }), L = track.length, V = sim.vehicles, C = sim.control;
  const poe = (i, s, d, speed) => { V[i].place({ s: track.wrap(s), d, speed }); C.relocate(i, track.wrap(s)); C.data[i].vs = speed; };
  for (const l of [sim.info, sim.drivers, sim.env, sim.inputs, sim.stops, C.data]) l.forEach(decimais); // vale para todos os objetos iguais criados depois
  let t0 = performance.now(); const passo = async (n, f) => { for (let k = 0; k < n; k++) { if (f) f(k); sim.update(DT); sim.drainEvents(); rec.capture(DT); if (performance.now() - t0 > FATIA) { await respira(); t0 = performance.now(); } } };
  sim.update(0); await passo(20); sim.startLights(); sim.hold = 0; sim.lightT = 4; await passo(70); // grelha, luzes e partida
  const partes = 6, n = Math.round((segundos * 60) / partes);
  for (let q = 0; q < partes; q++) {
    const s = q * 0.17 * L; // cada parte recomeça noutro sítio, com um pelotão, um carro na relva e outro a caminho do muro
    for (let i = 0; i < V.length; i++) if (!sim.stops[i].on) poe(i, s + 120 - i * 14, i % 2 ? 2.5 : -2.5, 45);
    if (q === 1) { sim.danos?.puncture(4, 1); sim.danos?.hit(5, 0.5, V[5].x, V[5].z); } if (q === 2) sim.danos?.wreck(6);
    if (q === 3) { if (!sim.stops[2].on) poe(2, L - 520, 0, 60); sim.cars[2].pit = 1; } if (q === 4) sim.resetCar(1);
    await passo(n, (k) => {
      const c = sim.cars[0], lado = q & 1 ? 1 : -1, alvo = lado * (q % 3 === 0 ? 14 : 8);
      sim.setInput(0, { throttle: k % 90 < 70 ? 1 : 0, brake: k % 90 > 80 ? 0.8 : 0, steer: Math.max(-1, Math.min(1, (alvo - c.d) * 0.08 - Math.sin(c.heading - track.headingAt(c.s)) * 1.2)), boost: k % 120 < 30 });
      const e = sim.cars[1]; sim.setInput(1, { throttle: 1, brake: 0, steer: Math.max(-1, Math.min(1, track.at(track.curvature, e.s + 10) * e.speed * e.speed * 0.03 - e.d * 0.05 - Math.sin(e.heading - track.headingAt(e.s)) * 1.2)), boost: false });
    });
  }
}
