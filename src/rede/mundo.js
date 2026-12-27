// Quadro mundial das melhores voltas: o que conta como volta de alguém e a conversa com o servidor (cloudflare/tempos.js).
import { SERVIDOR } from './sala.js';
import { store } from '../ui/util.js';

export const modoDe = (help) => (help === 'w' ? 'f' : 'v'); // no fácil é o computador que vira e trava: tem um quadro à parte
/** Número sorteado neste aparelho, para a mesma pessoa melhorar o seu tempo em vez de aparecer duas vezes. Só se cria quando alguém põe um tempo. */
function ficha() { let f = store.get('mundo-ficha', ''); if (!/^[0-9a-f]{24}$/.test(f)) store.set('mundo-ficha', (f = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join(''))); return f; }
async function fala(url, opcoes) { const r = await fetch(url, { ...opcoes, signal: AbortSignal.timeout(8000) }), o = await r.json(); if (!r.ok) throw new Error(o.erro || r.status); return o; }
/** { topo: [[letras, país, equipa, ms, aparelho]…], total, lugares } — lugares: em que lugar ficava cada um dos tempos (ms). */
export const quadro = (circuito, modo, tempos = []) => fala(`${SERVIDOR}/tempos?c=${circuito}&m=${modo}${tempos.length ? '&t=' + tempos.join() : ''}`);
/** O mesmo, mais meu: o melhor tempo desta pessoa (pode já lá ter um melhor). Falha com 'iniciais' se as letras não servirem. */
export const entra = ({ circuito, modo, tempo, equipa }, letras, movel) => fala(`${SERVIDOR}/tempos`, { method: 'POST', body: JSON.stringify({ c: circuito, m: modo, t: tempo, i: letras, e: equipa, a: movel ? 'telemovel' : 'pc', f: ficha() }) });

/** A melhor volta que conta, de cada pessoa neste ecrã. Não contam as anuladas, as feitas sem regras (cortava-se caminho) nem aquelas em que o computador guiou um bocado. */
export class Voltas {
  /** antes: as voltas da sessão anterior (a qualificação); se ainda não foram para o quadro, continuam a valer na corrida. */
  constructor(sim, { circuito, pessoas, regras }, antes = null) {
    this.sim = sim; this.circuito = circuito; this.regras = regras; this.suja = pessoas.map(() => false); const igual = antes?.circuito === circuito && antes.lista.length === pessoas.length;
    this.lista = pessoas.map((p, i) => { const l = { circuito, modo: modoDe(sim.helps[i]), nome: p.name, equipa: p.teamIndex, tempo: 0, letras: '' }, a = igual ? antes.lista[i] : null; if (a && a.tempo && !a.letras && a.modo === l.modo && a.nome === l.nome) { l.tempo = a.tempo; l.equipa = a.equipa; } return l; });
  }
  volta(e) { const l = this.lista[e.car]; if (!l) return; const t = Math.round(e.time * 1000); if (this.regras && !e.deleted && !this.suja[e.car] && t > 0 && (!l.tempo || t < l.tempo)) { l.tempo = t; l.letras = ''; l.equipa = this.sim.cars[e.car].teamIndex; } this.suja[e.car] = false; }
  /** A cada passo da corrida, depois de tratar os avisos. */
  passo() { for (let i = 0; i < this.lista.length; i++) if (this.lista[i].modo === 'v' && this.sim.drivers[i].active) this.suja[i] = true; }
}
