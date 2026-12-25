// Estado de um carro: escrito pela simulação (src/sim), lido por visual, efeitos, câmaras, som e HUD. Ninguém mais o altera.
import { Vector3, Quaternion } from 'three';

/** Avarias visíveis (bits): furo em cada roda, asa da frente partida, carro destruído, roda arrancada. */
export const BROKEN = { FLAT: 1, WING: 16, WRECK: 32, WHEEL: 64 }; // FLAT << roda, WHEEL << roda
export const PIT = { NO: 0, ASKED: 1, IN: 2, STOP: 3, OUT: 4 };

export function createCarState(id, teamIndex, { name = '', isPlayer = false, playerIndex = -1 } = {}) {
  const wheel = () => ({
    pos: new Vector3(), //   ponto de contacto no mundo
    steer: 0, //             rad, + = esquerda (só frente)
    spin: 0, //              ângulo acumulado (rad), + = a rolar para a frente
    omega: 0, //             rad/s
    compression: 0, //       m, + = suspensão comprimida (roda sobe em relação ao chassis); repouso = 0
    load: 0, //              N
    slip: 0, //              0..1 derrapagem combinada (0 = aderente, 1 = pneu a patinar/bloqueado): fumo, marcas, chiar
    slipLong: 0, //          rácio de deslizamento longitudinal (-1 bloqueado .. + patina)
    slipLat: 0, //           ângulo de deriva (rad)
    surface: 0, //           SURFACE.*
    brakeTemp: 0, //         0..1 (disco incandescente a partir de ~0.55)
    contact: true,
  });
  return {
    id, teamIndex, name, isPlayer, playerIndex,
    // pose de render (interpolada a cada frame). Origem = chão, a meio entre eixos
    pos: new Vector3(), quat: new Quaternion(), heading: 0, pitch: 0, roll: 0, heave: 0,
    vel: new Vector3(), speed: 0, forwardSpeed: 0, lateralSpeed: 0, yawRate: 0, accLong: 0, accLat: 0, // m/s, rad/s, acelerações em g (+ = a acelerar / + = para a esquerda)
    steer: 0, steerAngle: 0, throttle: 0, brake: 0, // -1..1 (+ = esquerda), rad, 0..1, 0..1
    gear: 1, rpm: 4500, rpmNorm: 0, shifting: 0, // gear -1 = marcha-atrás, 0 = ponto morto; shifting 1→0 durante a passagem
    drsAvailable: false, drsOpen: 0, boosting: false, battery: 1, slipstream: 0, // 0..1
    wheels: [wheel(), wheel(), wheel(), wheel()], // FL, FR, RL, RR
    scrape: 0, bottoming: 0, impact: 0, // 0..1: raspar no muro, fundo a bater no asfalto (faíscas), último choque (decai)
    // corrida
    s: 0, d: 0, lap: 0, progress: 0, position: id + 1, onTrack: true, wrongWay: false, // lap 0 = antes de cruzar a meta; progress = metros totais
    lapTime: 0, lastLap: 0, bestLap: 0, sector: 0, sectors: [0, 0, 0], gapAhead: 0, gapBehind: 0, gapLeader: 0, // s
    finished: false, finishTime: 0, retired: false,
    flag: 0, // bandeira que o carro vê: FLAG.* de src/sim/bandeiras.js
    // estado mecânico. broken = soma de BROKEN.*; damage 0..1; wear = desgaste de cada pneu 0..1
    broken: 0, damage: 0, wear: [0, 0, 0, 0], wreckT: 0,
    pit: 0, pitT: 0, pitN: 0, pits: 0, pen: 0, penTotal: 0, strikes: 0, lastDel: false, // pen = segundos de penalização por cumprir; penTotal = todos; strikes = saídas de pista; lastDel = última volta anulada. pit = PIT.*; pitT = segundos que faltam na paragem; pitN = duração dela (0 = à espera na garagem); pits = paragens feitas
  };
}
