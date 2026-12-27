// Trabalho pesado aos bocados: entre uns e outros o browser desenha o menu e atende os toques. Sem dependências: corre também em Node.
const FATIA = 12; // ms seguidos sem devolver a vez
const canal = typeof MessageChannel !== 'undefined' && typeof document !== 'undefined' ? new MessageChannel() : null, fila = []; if (canal) canal.port1.onmessage = () => fila.shift()?.();
/** Devolve a vez ao browser. Por mensagem e não por setTimeout, que ao fim de umas quantas vezes espera sempre 4 ms. */
export const cede = () => new Promise((ok) => { if (canal) { fila.push(ok); canal.port2.postMessage(0); } else setTimeout(ok); });
let desde = 0;
/** Só devolve a vez se já passou o tempo de uma fatia. */
export const respira = () => { const t = performance.now(); if (t - desde > 200) desde = t; return t - desde > FATIA ? cede().then(() => { desde = performance.now(); }) : undefined; };
/** Corre um gerador até ao fim, devolvendo a vez entre passos quando já gastou uma fatia. Devolve o que o gerador devolver. */
export async function aosPoucos(g) { let t = performance.now(); for (;;) { const p = g.next(); if (p.done) return p.value; if (performance.now() - t > FATIA) { await cede(); t = performance.now(); } } }
