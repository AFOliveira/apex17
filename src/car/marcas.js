// Pinturas com os nomes e as cores das equipas verdadeiras (só texto e cores, sem copiar logótipos). Ligadas por MARCAS_REAIS em core/config.js.
// Para vender o jogo é preciso licença das marcas: basta pôr MARCAS_REAIS a false para voltar às equipas inventadas.
function marca({ cor, barriga, fio, tinta, nome, curto, num, fonte, h = 0.17, cNum = tinta, asa, asa2, tAsa = tinta, tras = asa2, tTras = tAsa, desenho, topo }) {
  return {
    base(p) {
      p.fill(p.grad(0, 1.0, 0, 0, ...cor)); desenho?.(p);
      p.poly([[3.2, 0], [3.2, 0.1], [0.8, 0.16], [-1.0, 0.22], [-2.6, 0.4], [-2.6, 0]], barriga); p.line([[3.2, 0.112], [0.8, 0.172], [-1.0, 0.232], [-2.6, 0.416]], 0.022, fio);
    },
    side(p, t) {
      p.text(nome, -0.27, 0.392, h, { font: fonte, color: tinta, fit: 0.98 }); p.text(String(t?.number ?? num), -0.52, 0.775, 0.19, { font: 'kanit-900i', color: cNum });
      p.text(nome, 1.06, 0.43, 0.075, { font: fonte, color: tinta, fit: 0.52 }); p.rect(-2.56, 0.7, -2.04, 0.87, tras); p.text(nome, -2.3, 0.785, 0.07, { font: fonte, color: tTras, fit: 0.42 });
    },
    top(p, t) {
      topo?.(p); p.text(String(t?.number ?? num), 2.14, 0, 0.14, { font: 'kanit-900i', color: cNum, fit: 0.2 });
      for (const s of [1, -1]) { p.rect(2.4, s * 0.2, 2.575, s * 1.05, asa); p.rect(2.575, s * 0.2, 2.8, s * 1.05, asa2); p.text(nome, 2.49, s * 0.57, 0.07, { font: fonte, color: tAsa, fit: 0.5 }); p.text(nome, -0.12, s * 0.47, 0.06, { font: fonte, color: tinta, fit: 0.3 }); }
      p.rect(-2.6, -0.55, -2.05, 0.55, tras);
    },
    rear(p) { p.fill(tras); p.text(nome, 0, 0.916, 0.068, { font: fonte, color: tTras, fit: 0.66 }); },
    plate(p) { p.fill(asa).rect(2.2, 0, 3.2, 0.08, barriga).rect(2.2, 0.08, 3.2, 0.095, fio); p.text(curto, 2.565, 0.222, 0.062, { font: 'kanit-900i', color: tAsa, fit: 0.26 }); },
  };
}
const cauda = (c, z = -1.2) => (p) => p.poly([[z, 1.2], [z - 0.75, 0], [-2.7, 0], [-2.7, 1.2]], c); // traseira noutra cor, cortada na diagonal
const faixa = (c, w = 0.05) => (p) => p.rect(-2.6, -w, 3.2, w, c); // risca ao centro, vista de cima

export const REAIS = {
  vulcano: marca({ nome: 'Ferrari', curto: 'FER', num: '16', fonte: 'playfair-900i', h: 0.2, cor: ['#ee1410', '#d40a0a', '#a30505'], barriga: '#141414', fio: '#ffe100', tinta: '#ffffff', asa: '#d40a0a', asa2: '#ffffff', tras: '#d40a0a', tAsa: '#ffffff', desenho: (p) => { p.poly([[-0.95, 1.2], [-1.15, 1.2], [-1.75, 0], [-1.55, 0]], '#ffffff'); }, topo: faixa('#ffffff', 0.04) }),
  atlantico: marca({ nome: 'Red Bull', curto: 'RBR', num: '1', fonte: 'montserrat-900', h: 0.17, cor: ['#1c2a63', '#121c49', '#0b1233'], barriga: '#070b20', fio: '#ffc906', tinta: '#ff2a3d', cNum: '#ffc906', asa: '#e4102b', asa2: '#121c49', tAsa: '#ffffff', tTras: '#ff2a3d', desenho: (p) => { p.poly([[3.2, 0], [3.2, 1], [2.45, 1], [2.05, 0]], '#ffc906'); p.poly([[2.05, 0], [2.45, 1], [2.33, 1], [1.93, 0]], '#e4102b'); } }),
  falcao: marca({ nome: 'Cadillac', curto: 'CAD', num: '11', fonte: 'cinzel-900', cor: ['#17181b', '#0d0e10', '#060607'], barriga: '#c9ccd0', fio: '#c8a24a', tinta: '#f1f2f4', asa: '#d4d7da', asa2: '#0d0e10', tAsa: '#0d0e10', tTras: '#f1f2f4', desenho: (p) => { for (let i = 0; i < 4; i++) p.poly([[-1.0 - i * 0.34, 1.2], [-1.14 - i * 0.34, 1.2], [-1.84 - i * 0.34, 0], [-1.7 - i * 0.34, 0]], '#c9ccd0'); }, topo: faixa('#c9ccd0', 0.05) }),
  relampago: marca({ nome: 'Audi', curto: 'AUD', num: '5', fonte: 'archivo-exp-900', h: 0.2, cor: ['#d5d8db', '#b9bdc1', '#94999e'], barriga: '#f0042f', fio: '#101214', tinta: '#101214', asa: '#f0042f', asa2: '#101214', tAsa: '#ffffff', desenho: cauda('#101214', -0.95) }),
  glaciar: marca({ nome: 'Racing Bulls', curto: 'VRB', num: '6', fonte: 'montserrat-900', h: 0.13, cor: ['#ffffff', '#f3f5f9', '#dbe2ec'], barriga: '#1534cc', fio: '#e4002b', tinta: '#1534cc', cNum: '#e4002b', asa: '#f3f5f9', asa2: '#1534cc', tTras: '#ffffff', desenho: (p) => { cauda('#1534cc', -1.25)(p); p.poly([[-1.1, 1.2], [-1.25, 1.2], [-2.0, 0], [-1.85, 0]], '#e4002b'); } }),
  esmeralda: marca({ nome: 'Aston Martin', curto: 'AMR', num: '14', fonte: 'montserrat-900', h: 0.13, cor: ['#04705f', '#00594f', '#003d36'], barriga: '#00231f', fio: '#cedc00', tinta: '#ffffff', cNum: '#cedc00', asa: '#cedc00', asa2: '#00594f', tAsa: '#00352f', tTras: '#ffffff' }),
  tangerina: marca({ nome: 'McLaren', curto: 'MCL', num: '4', fonte: 'michroma', h: 0.14, cor: ['#ff961f', '#ff8000', '#ec6a00'], barriga: '#17191c', fio: '#47c7fc', tinta: '#17191c', asa: '#ff8000', asa2: '#17191c', tTras: '#ff8000', desenho: (p) => { p.poly([[-0.35, 0], [-1.75, 0.75], [-2.7, 0.8], [-2.7, 0]], '#17191c'); } }),
  nebula: marca({ nome: 'Alpine', curto: 'ALP', num: '10', fonte: 'exo2-900i', h: 0.2, cor: ['#149bea', '#0078d0', '#0058a5'], barriga: '#071a35', fio: '#ff87bc', tinta: '#ffffff', asa: '#ff87bc', asa2: '#0078d0', tAsa: '#071a35', tras: '#ff87bc', desenho: cauda('#ff87bc', -1.2) }),
  cometa: marca({ nome: 'Mercedes', curto: 'MER', num: '63', fonte: 'archivo-exp-700', h: 0.15, cor: ['#d9dee2', '#c2c9ce', '#9aa2a8'], barriga: '#0b0c0e', fio: '#00d7b9', tinta: '#0b0c0e', cNum: '#00b89f', asa: '#c2c9ce', asa2: '#0b0c0e', tTras: '#00d7b9', desenho: (p) => { cauda('#0b0c0e', -0.95)(p); p.poly([[-0.88, 1.2], [-0.95, 1.2], [-1.7, 0], [-1.63, 0]], '#00d7b9'); } }),
  ventos: marca({ nome: 'Williams', curto: 'WIL', num: '55', fonte: 'exo2-900i', h: 0.18, cor: ['#1a5cf0', '#0b3fd0', '#062a96'], barriga: '#041e42', fio: '#64c4ff', tinta: '#ffffff', asa: '#0b3fd0', asa2: '#041e42', tTras: '#64c4ff', desenho: cauda('#041e42', -1.15) }),
};
export const ESTILO_REAL = {
  vulcano: { halo: '#141414', rim: '#17181b', ring: '#ffe100', suit: '#d40a0a', glove: '#141414', helmet: ['#ffffff', '#d40a0a', '#141414', 'faixa'] },
  atlantico: { halo: '#121c49', rim: '#141b28', ring: '#ffc906', suit: '#121c49', glove: '#e4102b', helmet: ['#ffc906', '#121c49', '#e4102b', 'faixa'] },
  falcao: { halo: '#0d0e10', rim: '#121213', ring: '#c9ccd0', suit: '#101012', glove: '#c9ccd0', helmet: ['#0d0e10', '#c9ccd0', '#c8a24a', 'faixa'] },
  relampago: { halo: '#101214', rim: '#151515', ring: '#f0042f', suit: '#101214', glove: '#f0042f', helmet: ['#c9ccd0', '#101214', '#f0042f', 'faixa'] },
  glaciar: { halo: '#1534cc', rim: '#1b2027', ring: '#e4002b', suit: '#f3f5f9', glove: '#1534cc', helmet: ['#f3f5f9', '#1534cc', '#e4002b', 'faixa'] },
  esmeralda: { halo: '#00352f', rim: '#101a16', ring: '#cedc00', suit: '#00594f', glove: '#cedc00', helmet: ['#cedc00', '#00594f', '#ffffff', 'faixa'] },
  tangerina: { halo: '#17191c', rim: '#1a1c20', ring: '#ff8000', suit: '#ff8000', glove: '#17191c', helmet: ['#ff8000', '#17191c', '#47c7fc', 'faixa'] },
  nebula: { halo: '#071a35', rim: '#101622', ring: '#ff87bc', suit: '#0078d0', glove: '#ff87bc', helmet: ['#ff87bc', '#0078d0', '#ffffff', 'faixa'] },
  cometa: { halo: '#0b0c0e', rim: '#16181b', ring: '#00d7b9', suit: '#101215', glove: '#00d7b9', helmet: ['#c2c9ce', '#0b0c0e', '#00d7b9', 'faixa'] },
  ventos: { halo: '#041e42', rim: '#1a1c28', ring: '#64c4ff', suit: '#0b3fd0', glove: '#64c4ff', helmet: ['#0b3fd0', '#041e42', '#64c4ff', 'faixa'] },
};
