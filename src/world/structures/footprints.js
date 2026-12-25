import { cenario } from '../../core/cenario.js';
// Marcos fora do corredor da pista: posições fixas. A vegetação importa FOOTPRINTS e não planta nada aqui dentro.
export const LIGHTHOUSE = { x: 905, z: -548 };            // enfiamento da reta da meta
export const WINDMILL = { x: -945, z: 424, r: 19 };       // à direita da bancada do gancho T13 ("Moinho"), vê-se de toda a reta
export const FARM = { x: -312, z: 392, r: 27, yaw: 1.35 }; // exterior da T11 ("Quinta")
// casas brancas em encosta: acima da T4 (vistas da reta do mar) e a sul da T12
export const HOUSES = [
  [925, 425, 0.3, 0], [951, 409, 0.9, 1], [901, 404, -0.2, 2], [936, 453, 0.5, 1], [895, 441, 0.1, 0], [967, 440, 1.3, 2], [917, 380, 0.7, 1],
  [-500, 828, 2.9, 0], [-527, 838, 2.6, 1], [-475, 820, 3.3, 2], [-489, 853, 2.8, 1], [-546, 812, 3.0, 2],
].map(([x, z, yaw, type]) => ({ x, z, yaw, type }));
/** Marcos desta pista: farol, moinho, quinta e casas (null se não houver). */
export function marcosDe(track) { const c = cenario(track); return { farol: c.farol, moinho: c.moinho, quinta: c.quinta, casas: c.casas || HOUSES }; }
export function footprintsDe(track) { const m = marcosDe(track); return [m.farol && { x: m.farol.x, z: m.farol.z, r: 26 }, m.moinho && { x: m.moinho.x, z: m.moinho.z, r: m.moinho.r }, m.quinta && { x: m.quinta.x, z: m.quinta.z, r: m.quinta.r }, ...m.casas.map((h) => ({ x: h.x, z: h.z, r: 10 }))].filter(Boolean); }
export const FOOTPRINTS = [
  { x: LIGHTHOUSE.x, z: LIGHTHOUSE.z, r: 26 }, { x: WINDMILL.x, z: WINDMILL.z, r: WINDMILL.r }, { x: FARM.x, z: FARM.z, r: FARM.r },
  ...HOUSES.map((h) => ({ x: h.x, z: h.z, r: 10 })),
];
