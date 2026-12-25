// Que aparelho é este? Lido uma vez, no arranque. ?movel=1 e ?movel=0 na morada forçam a resposta, para testes.
const nav = typeof navigator !== 'undefined' ? navigator : {}, jan = typeof window !== 'undefined' ? window : null;
const q = jan ? new URLSearchParams(jan.location.search).get('movel') : null, ua = nav.userAgent || '', dedos = nav.maxTouchPoints || 0;
const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && dedos > 1), android = /Android/.test(ua); // o iPad diz que é um Mac
const grosso = !!jan?.matchMedia?.('(pointer: coarse)').matches, lado = jan ? Math.min(jan.screen.width, jan.screen.height) : 1e4;
const movel = q === '1' || (q !== '0' && dedos > 0 && (ios || android || (grosso && lado < 1100)));

export const APARELHO = Object.freeze({
  movel, //                          telemóvel ou tablet: comandos no ecrã, nível de gráficos 'movel', ficheiros pequenos
  telefone: movel && lado < 600, //  ecrã pequeno: só um jogador
  ios, android,
  instalado: !!(jan?.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)').matches || nav.standalone),
});
