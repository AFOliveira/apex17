// Ligação a uma sala de amigos (cloudflare/worker.js): entra, volta a entrar sozinha se a rede cair, acerta o relógio com o da sala e entrega as mensagens dos outros.
import { EN } from '../core/lingua.js';
export const PROTOCOLO = 1;
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', PUBLICO = 'https://apex17.jogocarros.workers.dev'; // sem I, O, 0 e 1, que se confundem
const casa = typeof location !== 'undefined' && /^(127\.0\.0\.1|localhost)$/.test(location.hostname), q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
/** Onde estão as salas. O jogo de casa usa as da net, para o link servir a quem está noutro sítio. ?salas=http://… muda, para testes. */
export const SERVIDOR = (casa && (q.get('salas') || PUBLICO)) || (typeof location !== 'undefined' ? location.origin : PUBLICO);
export const novoCodigo = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => LETRAS[b % 32]).join('');
/** Código que vem no endereço ou escrito à mão (com espaços e minúsculas); '' se não servir. */
export const leCodigo = (t) => { const c = String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-HJ-NP-Z2-9]{6}$/.test(c) ? c : ''; };
export const linkDaSala = (codigo) => `${casa && !q.get('salas') ? PUBLICO : SERVIDOR}/${EN ? 'en' : ''}?sala=${codigo}`;
/** Bilhete secreto deste separador: é com ele que se volta ao mesmo lugar depois de a rede cair ou de recarregar a página. */
function ficha() { const novo = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join(''); try { let f = sessionStorage.getItem('apex17.ficha'); if (!f) sessionStorage.setItem('apex17.ficha', (f = novo())); return f; } catch { return novo(); } }

export class Sala {
  /** pilotos: [{ nome, eq, pi }]; def: opções da corrida, usadas se a sala for nova. Avisos: muda(estado), pacote(id, ArrayBuffer), evento(id, objeto), ligacao(bool), erro(cod). */
  constructor({ codigo, pilotos, def, movel = false, servidor = SERVIDOR, bilhete = ficha(), Tomada = globalThis.WebSocket }) {
    Object.assign(this, { codigo, pilotos, def, movel, bilhete, Tomada }); this.url = `${servidor.replace(/^http/, 'ws')}/sala/${codigo}`; this.estado = null; this.eu = 0; this.ligada = false; this.fechada = false; this.tentativas = 0; this.ouvintes = new Set();
    this.desvio = this.alvo = 0; this.certo = false; this.ult = performance.now(); this.amostras = []; this.atraso = 0; this.#liga(); this.acorda = () => { if (typeof document === 'undefined' || !document.hidden) { if (this.ligada) this.#horas(4); else if (!this.fechada) this.#ja(); } };
    if (typeof addEventListener !== 'undefined') { addEventListener('online', this.acorda); document.addEventListener('visibilitychange', this.acorda); }
  }
  ouve(o) { this.ouvintes.add(o); return () => this.ouvintes.delete(o); }
  #diz(k, ...a) { for (const o of [...this.ouvintes]) o[k]?.(...a); }

  #liga() {
    const ws = (this.ws = new this.Tomada(this.url)); ws.binaryType = 'arraybuffer'; clearTimeout(this.prazo); this.prazo = setTimeout(() => { if (ws.readyState === 0) ws.close(); }, 8000);
    ws.onopen = () => { if (ws !== this.ws) return; this.envia({ t: 'ola', v: PROTOCOLO, ficha: this.bilhete, pilotos: this.pilotos, movel: this.movel, def: this.def }); this.amostras.length = 0; this.#horas(6); };
    ws.onmessage = (e) => { if (ws === this.ws) this.#recebe(e.data); };
    ws.onclose = (e) => { if (ws !== this.ws) return; const era = this.ligada; this.ligada = false; clearInterval(this.pulso); if (era) this.#diz('ligacao', false); if (this.fechada) return; const motivo = { 4001: 'versao', 4003: 'cheia', 4004: 'noutro' }[e.code]; if (motivo) { this.fechada = true; return this.#diz('erro', motivo); } this.volta = setTimeout(() => this.#liga(), Math.min(5000, 300 * 2 ** this.tentativas++)); if (this.tentativas === 4 && !this.estado) this.#diz('erro', 'rede'); };
  }
  #ja() { clearTimeout(this.volta); if (this.ws.readyState > 1) { this.tentativas = 0; this.#liga(); } }
  #recebe(d) {
    if (typeof d !== 'string') return this.#diz('pacote', new Uint8Array(d)[0], d);
    if (d[0] === '!') { const k = d.indexOf('|'); let e; try { e = JSON.parse(d.slice(k + 1)); } catch { return; } return this.#diz('evento', +d.slice(1, k), e); }
    const m = JSON.parse(d); if (m.t === 'hora') return this.#hora(m); if (m.t === 'erro') return; // a seguir a sala fecha a ligação com o mesmo motivo (onclose)
    if (m.t !== 'sala') return; this.estado = m; this.eu = m.eu; const eu = this.membro; if (eu) this.pilotos = eu.pilotos; if (!this.ligada) { this.ligada = true; this.tentativas = 0; clearInterval(this.pulso); this.pulso = setInterval(() => this.#horas(1), 5000); this.#diz('ligacao', true); } this.#diz('muda', m);
  }

  // ---------- relógio da sala ----------
  #horas(n) { for (let k = 0; k < n; k++) setTimeout(() => this.envia({ t: 'hora', c: performance.now() }), k * 120); }
  /** Das últimas respostas vale a mais rápida: é a que tem menos dúvida sobre quanto demorou cada lado. */
  #hora({ c, s }) { const t = performance.now(), ida = t - c; if (!(ida >= 0)) return; this.amostras.push({ ida, d: s + ida / 2 - t }); if (this.amostras.length > 8) this.amostras.shift(); const m = this.amostras.reduce((a, b) => (b.ida < a.ida ? b : a)); this.alvo = m.d; this.atraso = m.ida; }
  /** Hora da sala em ms, igual em todos os aparelhos. Pequenos acertos fazem-se devagar, para nada saltar. */
  agora() { const t = performance.now(), d = this.alvo - this.desvio, p = (t - this.ult) * 0.01; this.ult = t; if (!this.certo || Math.abs(d) > 150) { this.desvio = this.alvo; this.certo = this.amostras.length > 2; } else this.desvio += Math.max(-p, Math.min(p, d)); return t + this.desvio; }

  // ---------- falar ----------
  envia(o) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  evento(o) { if (this.ws.readyState === 1) this.ws.send('!' + JSON.stringify(o)); }
  /** Estado dos meus carros. Com a rede entupida deita-se fora: o seguinte já é mais novo. */
  pacote(b) { if (this.ws.readyState === 1 && this.ws.bufferedAmount < 6000) this.ws.send(b); }
  carros(l) { this.pilotos = l; this.envia({ t: 'carros', pilotos: l }); }
  definicoes(def) { this.envia({ t: 'def', def }); }
  comeca() { this.envia({ t: 'comeca' }); }

  get membro() { return this.estado?.membros.find((m) => m.id === this.eu); }
  get souLider() { return !!this.estado && this.estado.lider === this.eu; }
  de(id) { return this.estado?.membros.find((m) => m.id === id); }
  fecha() {
    if (this.fechada && this.ws.readyState > 1) return; this.envia({ t: 'adeus' }); this.fechada = true; clearTimeout(this.volta); clearTimeout(this.prazo); clearInterval(this.pulso); this.ouvintes.clear(); this.ws.close();
    if (typeof removeEventListener !== 'undefined') { removeEventListener('online', this.acorda); document.removeEventListener('visibilitychange', this.acorda); }
  }
}
