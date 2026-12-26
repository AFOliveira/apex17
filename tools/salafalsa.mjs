// Para testar corridas com amigos sem rede nem browser: o servidor verdadeiro (cloudflare/worker.js) dentro do Node, com relógio virtual e atraso à escolha.
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { return s === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true } : n(s, c); } });

// ---------- relógio virtual ----------
const real = { now: performance.now.bind(performance), imm: setImmediate }; let T = 1000, seq = 0; const fila = [];
const poe = (t, f) => { const o = { t, n: seq++, f, on: true }; let i = fila.length; fila.push(o); while (i > 0) { const p = (i - 1) >> 1; if (fila[p].t < o.t || (fila[p].t === o.t && fila[p].n < o.n)) break; fila[i] = fila[p]; fila[p] = o; i = p; } return o; };
const tira = () => { const o = fila[0], u = fila.pop(); if (fila.length) { let i = 0; fila[0] = u; for (;;) { let k = 2 * i + 1; if (k >= fila.length) break; if (k + 1 < fila.length && (fila[k + 1].t < fila[k].t || (fila[k + 1].t === fila[k].t && fila[k + 1].n < fila[k].n))) k++; if (fila[k].t > u.t || (fila[k].t === u.t && fila[k].n > u.n)) break; fila[i] = fila[k]; fila[k] = u; i = k; } } return o; };
performance.now = () => T; Date.now = () => 1.8e12 + T; globalThis.setTimeout = (f, ms = 0) => poe(T + Math.max(0, ms), f); globalThis.clearTimeout = (o) => { if (o) o.on = false; };
globalThis.setInterval = (f, ms) => { const o = { on: true }; const r = () => { if (!o.on) return; f(); poe(T + ms, r); }; poe(T + ms, r); return o; }; globalThis.clearInterval = globalThis.clearTimeout;
export const agora = () => T, realmente = () => real.now();
/** Anda com o relógio até t (ms). Entre acontecimentos deixa acabar as promessas. */
export async function ate(t) { while (fila.length && fila[0].t <= t) { const o = tira(); if (!o.on) continue; T = Math.max(T, o.t); o.f(); await null; await null; await null; await null; } T = t; await new Promise((r) => real.imm(r)); }

// ---------- servidor ----------
const { Sala, PROTOCOLO } = await import('../cloudflare/worker.js'); export { PROTOCOLO };
globalThis.Response = class { constructor(b, o = {}) { this.status = o.status || 200; this.webSocket = o.webSocket; } };
class Ponta { // lado do servidor de uma ligação
  constructor() { this.anexo = null; this.aberta = true; } serializeAttachment(a) { this.anexo = structuredClone(a); } deserializeAttachment() { return this.anexo; }
  send(m) { if (!this.aberta) throw new Error('fechada'); this.cliente.chega(m); } close(code = 1000) { if (!this.aberta) return; this.aberta = false; this.cliente.acaba(code); }
}
globalThis.WebSocketPair = class { constructor() { this[0] = {}; this[1] = new Ponta(); this[0].ponta = this[1]; } };
export function servidor() {
  const ctx = { ws: [], dados: new Map(), alarme: null, escritas: 0, getWebSockets() { return this.ws.filter((w) => w.aberta); }, acceptWebSocket(w) { this.ws.push(w); }, async blockConcurrencyWhile(f) { await f(); }, storage: { get: async (k) => structuredClone(ctx.dados.get(k)), put: async (k, v) => { ctx.escritas++; ctx.dados.set(k, structuredClone(v)); }, deleteAll: async () => ctx.dados.clear(), setAlarm: async (t) => { clearTimeout(ctx.alarme); ctx.alarme = setTimeout(() => S.o.alarm(), t - Date.now()); }, deleteAlarm: async () => clearTimeout(ctx.alarme) } };
  const S = { ctx, o: new Sala(ctx, {}), mensagens: 0, bytes: 0, /** Deitar fora a memória, como a Cloudflare faz quando ninguém fala. */ dorme() { S.o = new Sala(ctx, {}); } }; return S;
}
/** WebSocket de mentira. rede = { ida, treme, corta }: atraso num sentido (ms), variação, e se está sem rede (as mensagens esperam, como no TCP). */
export function tomada(S, rede) {
  return class { constructor() {
    this.readyState = 0; this.bufferedAmount = 0; this.fe = this.fr = 0; const at = () => rede.ida + Math.random() * rede.treme; this.rede = rede;
    setTimeout(async () => { if (rede.morta) return this.cai(1006); const r = await S.o.fetch(); if (r.status !== 101) return this.cai(1006); this.p = r.webSocket.ponta; this.p.cliente = this; this.readyState = 1; this.onopen?.(); }, at() * 3);
    this.at = at; }
  #anda(k, f) { const r = this.rede, t = Math.max(this[k], T + this.at(), r.voltaEm || 0); this[k] = t + 0.001; setTimeout(f, t - T); } // chegam por ordem
  send(m) { if (this.readyState !== 1) return; const c = typeof m === 'string' ? m : m.slice(0); S.mensagens++; S.bytes += c.length || c.byteLength; this.#anda('fe', () => { if (this.p?.aberta) S.o.webSocketMessage(this.p, c); }); }
  chega(m) { const c = typeof m === 'string' ? m : m.slice(0); this.#anda('fr', () => { if (this.readyState === 1) this.onmessage?.({ data: c }); }); }
  acaba(code) { this.#anda('fr', () => this.cai(code)); }
  cai(code) { if (this.readyState > 1) return; this.readyState = 3; setTimeout(() => this.onclose?.({ code }), rede.ida); const p = this.p; if (p?.aberta) setTimeout(() => { if (p.aberta) { p.aberta = false; S.o.webSocketClose(p); } }, Math.max(this.fe - T, 0) + rede.ida); }
  close() { this.cai(1000); } };
}
