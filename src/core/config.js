// Constantes partilhadas por todos os módulos. Unidades SI. Cores em sRGB hex.
import { diz } from './lingua.js';
export const GAME = { title: 'APEX 17', subtitle: diz('Grande Prémio do Cabo'), cars: 10, laps: [3, 5, 10], fixedStep: 1 / 120 };

// Geometria do monolugar. Origem = chão, a meio da distância entre eixos. +Z = frente, +Y = cima, +X = ESQUERDA do piloto.
export const CAR = {
  length: 5.5, width: 2.0, height: 0.97, wheelbase: 3.6, zFront: 3.0, zRear: -2.5, // extremos do bico e da asa traseira
  halfW: 1.0, halfL: 2.75, centerZ: 0.25, // caixa de colisão (centro deslocado em z)
  wheels: [ // ordem fixa em todo o projeto: 0 = FL, 1 = FR, 2 = RL, 3 = RR
    { id: 'FL', x: 0.845, z: 1.8, r: 0.36, w: 0.305, front: true }, { id: 'FR', x: -0.845, z: 1.8, r: 0.36, w: 0.305, front: true },
    { id: 'RL', x: 0.795, z: -1.8, r: 0.36, w: 0.405, front: false }, { id: 'RR', x: -0.795, z: -1.8, r: 0.36, w: 0.405, front: false },
  ],
  maxSteer: 0.32, idleRpm: 4500, maxRpm: 12500, gears: 8,
  eye: { x: 0, y: 0.72, z: 0.28 }, // olhos do piloto
};

// 10 equipas originais (nomes, cores e números fictícios). finish: 'gloss' | 'metallic' | 'matte' | 'satin'
// stats: multiplicadores de física (≈1); bars: 0..100 para a interface
export const TEAMS = [
  { id: 'vulcano', name: 'Vulcano', full: 'Vulcano Corse', code: 'VUL', number: 27, primary: '#c40d1e', secondary: '#f4f1ea', accent: '#15161a', finish: 'gloss', driver: 'L. Castellani', stats: { power: 1.012, downforce: 1.0, drag: 1.0, grip: 0.998 }, bars: { vel: 96, acel: 93, curva: 90 } },
  { id: 'atlantico', name: 'Atlântico', full: 'Atlântico Racing', code: 'ATL', number: 7, primary: '#0a2756', secondary: '#12c9bd', accent: '#ffffff', finish: 'metallic', driver: 'T. Moreira', stats: { power: 1.0, downforce: 1.012, drag: 1.004, grip: 1.002 }, bars: { vel: 91, acel: 92, curva: 96 } },
  { id: 'falcao', name: 'Falcão Negro', full: 'Falcão Negro GP', code: 'FAL', number: 13, primary: '#0b0b0d', secondary: '#d6a63a', accent: '#f2e3b8', finish: 'satin', driver: 'R. Okafor', stats: { power: 1.006, downforce: 1.004, drag: 0.998, grip: 1.0 }, bars: { vel: 94, acel: 92, curva: 92 } },
  { id: 'relampago', name: 'Relâmpago', full: 'Relâmpago F1 Team', code: 'REL', number: 88, primary: '#ffc800', secondary: '#111214', accent: '#ff5a00', finish: 'gloss', driver: 'M. Duarte', stats: { power: 1.014, downforce: 0.992, drag: 0.992, grip: 0.998 }, bars: { vel: 98, acel: 95, curva: 86 } },
  { id: 'glaciar', name: 'Glaciar', full: 'Glaciar Motorsport', code: 'GLA', number: 4, primary: '#eef3f7', secondary: '#2ea8ff', accent: '#e4002b', finish: 'gloss', driver: 'E. Lindqvist', stats: { power: 0.998, downforce: 1.01, drag: 1.002, grip: 1.004 }, bars: { vel: 90, acel: 91, curva: 97 } },
  { id: 'esmeralda', name: 'Esmeralda', full: 'Esmeralda Engineering', code: 'ESM', number: 11, primary: '#00573d', secondary: '#c9f24b', accent: '#e9dcc0', finish: 'metallic', driver: 'H. Ashworth', stats: { power: 1.0, downforce: 1.006, drag: 1.0, grip: 1.0 }, bars: { vel: 92, acel: 90, curva: 94 } },
  { id: 'tangerina', name: 'Tangerina', full: 'Tangerina Motorsport', code: 'TAN', number: 31, primary: '#ff6200', secondary: '#22262c', accent: '#5fd0ff', finish: 'gloss', driver: 'J. van Rijn', stats: { power: 1.004, downforce: 1.002, drag: 0.998, grip: 1.002 }, bars: { vel: 94, acel: 93, curva: 93 } },
  { id: 'nebula', name: 'Nébula', full: 'Nébula Space Racing', code: 'NEB', number: 42, primary: '#3c1683', secondary: '#ff2fa8', accent: '#28e0ff', finish: 'metallic', driver: 'K. Nakamura', stats: { power: 1.008, downforce: 0.998, drag: 0.996, grip: 1.0 }, bars: { vel: 95, acel: 94, curva: 90 } },
  { id: 'cometa', name: 'Cometa', full: 'Cometa GP', code: 'COM', number: 19, primary: '#aeb6bd', secondary: '#101215', accent: '#c6ff00', finish: 'metallic', driver: 'F. Hartmann', stats: { power: 1.01, downforce: 1.0, drag: 0.999, grip: 0.999 }, bars: { vel: 95, acel: 94, curva: 91 } },
  { id: 'ventos', name: 'Rosa dos Ventos', full: 'Rosa dos Ventos GP', code: 'RDV', number: 55, primary: '#ff3f8e', secondary: '#ffffff', accent: '#14204a', finish: 'satin', driver: 'I. Vasconcelos', stats: { power: 1.002, downforce: 1.004, drag: 1.0, grip: 1.002 }, bars: { vel: 93, acel: 92, curva: 94 } },
];

// Nomes e cores das equipas verdadeiras, para jogar em casa. Para vender é preciso licença das marcas: com false voltam as equipas inventadas de cima.
export const MARCAS_REAIS = import.meta.env?.VITE_MARCAS !== 'inventadas'; // VITE_MARCAS=inventadas na compilação volta às equipas do projeto
if (MARCAS_REAIS) {
  const R = {
    vulcano: { name: 'Ferrari', full: 'Scuderia Ferrari', code: 'FER', number: 16, primary: '#d40a0a', secondary: '#ffffff', accent: '#ffe100', finish: 'gloss' },
    atlantico: { name: 'Red Bull', full: 'Red Bull Racing', code: 'RBR', number: 1, primary: '#121c49', secondary: '#e4102b', accent: '#ffc906', finish: 'satin' },
    falcao: { name: 'Cadillac', full: 'Cadillac F1 Team', code: 'CAD', number: 11, primary: '#0d0e10', secondary: '#c9ccd0', accent: '#c8a24a', finish: 'gloss' },
    relampago: { name: 'Audi', full: 'Audi F1 Team', code: 'AUD', number: 5, primary: '#b9bdc1', secondary: '#f0042f', accent: '#101214', finish: 'metallic' },
    glaciar: { name: 'Racing Bulls', full: 'Racing Bulls F1', code: 'VRB', number: 6, primary: '#f3f5f9', secondary: '#1534cc', accent: '#e4002b', finish: 'gloss' },
    esmeralda: { name: 'Aston Martin', full: 'Aston Martin F1', code: 'AMR', number: 14, primary: '#00594f', secondary: '#cedc00', accent: '#ffffff', finish: 'metallic' },
    tangerina: { name: 'McLaren', full: 'McLaren F1 Team', code: 'MCL', number: 4, primary: '#ff8000', secondary: '#17191c', accent: '#47c7fc', finish: 'gloss' },
    nebula: { name: 'Alpine', full: 'Alpine F1 Team', code: 'ALP', number: 10, primary: '#0078d0', secondary: '#ff87bc', accent: '#ffffff', finish: 'metallic' },
    cometa: { name: 'Mercedes', full: 'Mercedes F1 Team', code: 'MER', number: 63, primary: '#c2c9ce', secondary: '#00d7b9', accent: '#0b0c0e', finish: 'metallic' },
    ventos: { name: 'Williams', full: 'Williams Racing', code: 'WIL', number: 55, primary: '#0b3fd0', secondary: '#64c4ff', accent: '#ffffff', finish: 'gloss' },
  };
  for (const t of TEAMS) Object.assign(t, R[t.id]);
}

// Pilotos de cada equipa: [nome completo, apelido, número, código]. O carro leva o número do piloto escolhido.
const DUPLAS = MARCAS_REAIS ? {
  vulcano: [['Charles Leclerc', 'Leclerc', 16, 'LEC'], ['Lewis Hamilton', 'Hamilton', 44, 'HAM']],
  atlantico: [['Max Verstappen', 'Verstappen', 3, 'VER'], ['Isack Hadjar', 'Hadjar', 6, 'HAD']],
  falcao: [['Sergio Pérez', 'Pérez', 11, 'PER'], ['Valtteri Bottas', 'Bottas', 77, 'BOT']],
  relampago: [['Nico Hülkenberg', 'Hülkenberg', 27, 'HUL'], ['Gabriel Bortoleto', 'Bortoleto', 5, 'BOR']],
  glaciar: [['Liam Lawson', 'Lawson', 30, 'LAW'], ['Arvid Lindblad', 'Lindblad', 41, 'LIN']],
  esmeralda: [['Fernando Alonso', 'Alonso', 14, 'ALO'], ['Lance Stroll', 'Stroll', 18, 'STR']],
  tangerina: [['Lando Norris', 'Norris', 1, 'NOR'], ['Oscar Piastri', 'Piastri', 81, 'PIA']],
  nebula: [['Pierre Gasly', 'Gasly', 10, 'GAS'], ['Franco Colapinto', 'Colapinto', 43, 'COL']],
  cometa: [['George Russell', 'Russell', 63, 'RUS'], ['Kimi Antonelli', 'Antonelli', 12, 'ANT']],
  ventos: [['Carlos Sainz', 'Sainz', 55, 'SAI'], ['Alex Albon', 'Albon', 23, 'ALB']],
} : {};
for (const t of TEAMS) t.drivers = (DUPLAS[t.id] || [[t.driver, t.driver.split(' ').at(-1), t.number, t.code]]).map(([full, short, number, code]) => ({ full, short, number, code }));
/** Piloto escolhido (0 ou 1) numa equipa: dá o nome, o número e o código do carro. */
export function setDriver(team, k = 0) { const t = TEAMS[team], p = t.drivers[k] || t.drivers[0]; t.pilot = t.drivers.indexOf(p); t.driver = p.short; t.number = p.number; if (MARCAS_REAIS) t.sigla = p.code; return p; }
TEAMS.forEach((_, i) => setDriver(i, 0));

// Teclas por event.code. Nunca usar Ctrl/Alt/Meta (Ctrl+W fecha o separador). Mudanças automáticas.
export const KEYS = [
  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', boost: 'Space', camera: 'KeyC', look: 'KeyQ', reset: 'KeyR', pit: 'KeyE' },
  { up: 'KeyI', down: 'KeyK', left: 'KeyJ', right: 'KeyL', boost: 'Enter', camera: 'Period', look: 'Comma', reset: 'Backspace', pit: 'KeyO' },
];

// Céus (Poly Haven, CC0). sunDir = direção PARA o sol, já com a rotação aplicada (rotY roda o HDRI, em rad).
export const SKY_PRESETS = {
  tarde: { label: diz('Tarde de sol'), hdri: 'assets/hdri/kloofendal_48d_partly_cloudy_puresky_2k.hdr', id: 'kloofendal_48d_partly_cloudy_puresky', worldAzimuthDeg: 128 },
  sunset: { label: diz('Pôr do sol'), hdri: 'assets/hdri/table_mountain_2_puresky_2k.hdr', id: 'table_mountain_2_puresky', worldAzimuthDeg: 163 },
  noite: { label: diz('Noite'), id: 'noite', worldAzimuthDeg: 128 }, // céu calculado em world/nature/noite.js; a luz principal faz de holofotes
};

export const DIFFICULTY = { nenhum: { label: diz('Nenhum'), pace: 0.93, sozinho: true }, facil: { label: diz('Fácil'), pace: 0.86 }, medio: { label: diz('Médio'), pace: 0.93 }, dificil: { label: diz('Difícil'), pace: 0.985 } };
