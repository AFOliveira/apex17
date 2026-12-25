// Traçado do circuito: polígono de 17 vértices. Cada vértice é UMA curva (r = raio em m), as arestas são as retas.
// Mundo: x = este, y = cima, z = sul (visto de cima com o norte em cima). Metros. Sentido dos ponteiros do relógio.
// run = tipo de escapatória no EXTERIOR da curva; out = largura extra dessa escapatória (m).
export const TRACK_NAME = 'Circuito do Cabo';
export const START = { x: -170, z: -520 }; // linha de meta (s = 0), a meio da reta principal, que aponta para este (mar + farol)

export const CORNERS = [
  { x: 640, z: -520, r: 33, y: 7, name: 'Farol', run: 'asphalt', out: 34 },
  { x: 575, z: -335, r: 44, y: 5, name: 'Gancho Velho', run: 'gravel', out: 16 },
  { x: 865, z: -205, r: 78, y: 4, name: 'Mirante do Mar', run: 'gravel', out: 24 },
  { x: 890, z: 185, r: 135, y: 13, name: 'Pinhal', run: 'gravel', out: 26 },
  { x: 700, z: 312, r: 115, y: 22, name: 'Esses', run: 'grass', out: 12 },
  { x: 600, z: 530, r: 92, y: 32, name: 'Alto da Serra', run: 'gravel', out: 20 },
  { x: 385, z: 548, r: 40, y: 35, name: 'Miradouro', run: 'gravel', out: 22 },
  { x: 318, z: 65, r: 50, y: 14, name: 'Mergulho', run: 'asphalt', out: 28 },
  { x: 62, z: 22, r: 72, y: 9, name: 'Ponte', run: 'gravel', out: 20 },
  { x: 32, z: 425, r: 28, y: 20, name: 'Cotovelo', run: 'asphalt', out: 24 },
  { x: -230, z: 395, r: 64, y: 24, name: 'Quinta', run: 'grass', out: 14 },
  { x: -325, z: 585, r: 84, y: 27, name: 'Vinha', run: 'gravel', out: 20 },
  { x: -880, z: 552, r: 23, y: 10, name: 'Moinho', run: 'asphalt', out: 30 },
  { x: -560, z: 322, r: 48, y: 15, name: 'Ribeira', run: 'gravel', out: 18 },
  { x: -1055, z: 45, r: 98, y: 8, name: 'Serra', run: 'gravel', out: 24 },
  { x: -985, z: -305, r: 150, y: 9, name: 'Vento Norte', run: 'grass', out: 14 },
  { x: -790, z: -520, r: 118, y: 8, name: 'Parabólica', run: 'gravel', out: 26, bank: 0.1 },
];

export const SEA_LEVEL = -3;
