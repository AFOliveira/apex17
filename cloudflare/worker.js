// Salas para correr com amigos. Cada sala é um Durable Object que só guarda quem lá está e passa mensagens de uns para os outros: a corrida é calculada
// nos aparelhos de quem joga. Não há contas nem conversa; os nomes escritos desaparecem quando a sala fica vazia.
//   GET /sala/K7QF2M (WebSocket)   entra na sala; se ainda não existir, abre-se
// Do aparelho para a sala: 'ola' (entrar), 'carros', 'def' e 'comeca' (só o líder), 'pronto', 'pista', 'sair', 'adeus', 'hora'. Da sala: 'sala' (o estado todo), 'hora', 'erro'.
// Mensagens de texto começadas por '!' e as binárias passam direitas aos outros, com o número de quem as mandou à frente.
import { DurableObject } from 'cloudflare:workers';
import { conta } from './conta.js';
import { tempos } from './tempos.js';
import { VIDEO } from './video/tamanho.js'; // bytes de video.mp4, escrito por publicar.sh: cá dentro o ficheiro chega sem Content-Length

const PROTOCOLO = 1; // o mesmo de src/rede/sala.js (o Worker só pode exportar classes e funções)
const CARROS = 10, LIGACOES = 14, VOLTA = 30e3, VOLTA_CORRIDA = 180e3, ESPERA = 45e3, CALADO = 3500, LIMPA = 120e3; // ms: tempo para voltar à sala, para voltar à corrida, para acabar de carregar, sem dar sinal em corrida, e até apagar uma sala vazia
const CODIGO = /^\/sala\/([A-HJ-NP-Z2-9]{6})$/, CASA = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;

export default {
  async fetch(pedido, env, ctx) {
    const u = new URL(pedido.url), m = CODIGO.exec(u.pathname); if (u.pathname === '/video.mp4') return video(pedido, env, ctx); if (u.pathname === '/conta') return conta(pedido, env); if (u.pathname === '/tempos') return tempos(pedido, env);
    if (!m) return new Response('Não encontrado', { status: 404 });
    if (pedido.headers.get('Upgrade') !== 'websocket') return new Response('Isto é uma sala de jogo: abre o link do convite.', { status: 426 });
    const origem = pedido.headers.get('Origin') || ''; if (origem !== u.origin && !CASA.test(origem)) return new Response('Origem recusada', { status: 403 });
    return env.SALAS.get(env.SALAS.idFromName(m[1])).fetch(pedido);
  },
};

// O vídeo aos bocados (Range): os ficheiros estáticos respondem sempre com ele inteiro, e assim o iPhone não o toca e ninguém consegue saltar para o meio.
async function video(pedido, env, ctx) {
  const r = await env.ASSETS.fetch(new Request(pedido.url, { headers: { Accept: '*/*' } })); if (r.status !== 200) return r;
  const h = new Headers(r.headers), total = VIDEO; h.set('Accept-Ranges', 'bytes'); h.set('Cache-Control', 'public, max-age=3600');
  const m = /^bytes=(\d*)-(\d*)$/.exec(pedido.headers.get('Range') || ''); if (pedido.method === 'HEAD') return new Response(null, { headers: h });
  if (!m || (!m[1] && !m[2]) ) return new Response(r.body, { headers: h });
  const de = m[1] ? +m[1] : Math.max(0, total - +m[2]), ate = m[1] && m[2] ? Math.min(+m[2], total - 1) : total - 1;
  if (de > ate) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
  h.set('Content-Range', `bytes ${de}-${ate}/${total}`); h.delete('Content-Length');
  const { readable, writable } = new FixedLengthStream(ate - de + 1), leitor = r.body.getReader(), escreve = writable.getWriter();
  ctx.waitUntil((async () => {
    try { for (let i = 0; i <= ate;) { const { done, value } = await leitor.read(); if (done) break; const a = Math.max(0, de - i), b = Math.min(value.length, ate + 1 - i); i += value.length; if (b > a) await escreve.write(value.subarray(a, b)); } await escreve.close(); } catch { /* quem estava a ver saltou ou saiu */ }
    leitor.cancel().catch(() => {});
  })());
  return new Response(readable, { status: 206, headers: h });
}

const inteiro = (x, a, b, d) => (Number.isInteger(x) && x >= a && x <= b ? x : d), palavra = (x, re, d) => (typeof x === 'string' && re.test(x) ? x : d);
const nome = (x) => String(x ?? '').normalize('NFC').replace(/[\p{C}<>]/gu, '').trim().slice(0, 12);
const pilotos = (l) => (Array.isArray(l) ? l : []).slice(0, 2).map((p) => ({ nome: nome(p?.nome), eq: inteiro(p?.eq, 0, CARROS - 1, 0), pi: inteiro(p?.pi, 0, 1, 0) }));
const definicoes = (d, a) => ({ circuito: palavra(d?.circuito, /^[a-z0-9_-]{1,24}$/i, a.circuito), sky: palavra(d?.sky, /^[a-z]{1,12}$/, a.sky), laps: inteiro(d?.laps, 1, 20, a.laps), difficulty: palavra(d?.difficulty, /^[a-z]{1,12}$/, a.difficulty), regras: palavra(d?.regras, /^(fia|livre)$/, a.regras) });
const VAZIA = () => ({ num: 0, partidas: 0, lider: 0, mestre: 0, def: { circuito: 'cabo', sky: 'tarde', laps: 3, difficulty: 'facil', regras: 'fia' }, membros: [], partida: null, limite: 0 });

export class Sala extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.vivos = new Map(); // número do membro → { ws, visto, conta, desde }
    ctx.blockConcurrencyWhile(async () => {
      this.e = (await ctx.storage.get('e')) || VAZIA(); const ca = new Set();
      for (const ws of ctx.getWebSockets()) { const id = ws.deserializeAttachment()?.id; if (id) { this.vivos.set(id, { ws, visto: Date.now(), conta: 0, desde: Date.now() }); ca.add(id); } }
      for (const m of this.e.membros) if (m.ligado && !ca.has(m.id)) { m.ligado = m.pista = false; m.foi = Date.now(); }
    });
  }
  async fetch() {
    if (this.ctx.getWebSockets().length >= LIGACOES) return new Response('Sala cheia', { status: 503 });
    const [fora, dentro] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(dentro); return new Response(null, { status: 101, webSocket: fora });
  }

  // ---------- mensagens ----------
  async webSocketMessage(ws, msg) {
    const t = Date.now(), id = ws.deserializeAttachment()?.id, v = id && this.vivos.get(id), binario = typeof msg !== 'string';
    if (binario ? msg.byteLength > 2048 : msg.length > 8192) return ws.close(1009, 'mensagem grande demais');
    if (v) { v.visto = t; if (t - v.desde > 5000) { v.desde = t; v.conta = 0; } if (++v.conta > 500) return ws.close(1008, 'mensagens a mais'); }
    if (binario) { if (!v || v.ws !== ws || msg.byteLength < 2) return; new Uint8Array(msg)[0] = id; this.passa(id, msg); return this.calados(t); }
    if (msg[0] === '!') { if (v && v.ws === ws) this.passa(id, `!${id}|${msg.slice(1)}`); return; }
    let m; try { m = JSON.parse(msg); } catch { return; } if (!m || typeof m !== 'object') return;
    if (m.t === 'hora') return ws.send(JSON.stringify({ t: 'hora', c: m.c, s: Date.now() }));
    if (m.t === 'ola') return this.entra(ws, m);
    const eu = v && v.ws === ws && this.e.membros.find((x) => x.id === id); if (eu) return this.trata(eu, m, t);
  }
  passa(de, msg) { for (const [id, v] of this.vivos) if (id !== de) try { v.ws.send(msg); } catch { /* a fechar */ } }

  async entra(ws, m) {
    if (m.v !== PROTOCOLO) { ws.send(JSON.stringify({ t: 'erro', cod: 'versao' })); return ws.close(4001, 'versao'); }
    const e = this.e, ficha = palavra(m.ficha, /^[\w-]{16,40}$/, ''), quer = pilotos(m.pilotos); if (!ficha || !quer.length) return ws.close(4002, 'ola');
    let eu = e.membros.find((x) => x.ficha === ficha);
    if (!eu) {
      if (this.ocupados(null).length + quer.length > CARROS) { ws.send(JSON.stringify({ t: 'erro', cod: 'cheia' })); return ws.close(4003, 'cheia'); }
      do e.num = (e.num % 250) + 1; while (e.membros.some((x) => x.id === e.num)); eu = { id: e.num, ficha, pilotos: [], movel: !!m.movel, ligado: true, pronto: false, pista: false, foi: 0 }; e.membros.push(eu); if (e.membros.length === 1) e.def = definicoes(m.def, e.def);
    }
    const velho = this.vivos.get(eu.id); if (velho && velho.ws !== ws) { velho.ws.serializeAttachment({}); try { velho.ws.close(4004, 'noutro lado'); } catch { /* já fechada */ } }
    eu.ligado = true; eu.foi = 0; if (!this.naCorrida(eu)) this.veste(eu, quer); ws.serializeAttachment({ id: eu.id }); this.vivos.set(eu.id, { ws, visto: Date.now(), conta: 0, desde: Date.now() }); await this.muda();
  }

  async trata(eu, m, t) {
    const e = this.e, lider = eu.id === e.lider;
    if (m.t === 'carros') { const l = pilotos(m.pilotos); if (!l.length || this.naCorrida(eu) || this.ocupados(eu).length + l.length > CARROS) return this.muda(); this.veste(eu, l); }
    else if (m.t === 'def') { if (!lider) return; e.def = definicoes(m.def, e.def); }
    else if (m.t === 'comeca') {
      if (!lider) return; const cá = e.membros.filter((x) => x.ligado); for (const x of e.membros) x.pronto = x.pista = false;
      e.partida = { n: ++e.partidas, seed: 1 + Math.floor(Math.random() * 1e9), hold: 0.8 + Math.random() * 1.7, t0: 0, def: e.def, lista: cá.flatMap((x) => x.pilotos.map((p) => ({ ...p, m: x.id }))) }; e.limite = t + ESPERA * 2;
    }
    else if (m.t === 'pronto') { if (!e.partida || m.n !== e.partida.n || !this.naCorrida(eu)) return; if (!e.membros.some((x) => x.pronto)) e.limite = t + ESPERA; eu.pronto = eu.pista = true; }
    else if (m.t === 'pista') { if (!eu.pronto || eu.pista === !!m.on) return; eu.pista = !!m.on; }
    else if (m.t === 'sair') { eu.pronto = eu.pista = false; if (e.partida) e.partida.lista = e.partida.lista.map((p) => (p.m === eu.id ? { ...p, m: 0 } : p)); }
    else if (m.t === 'adeus') return this.tira(eu);
    else return;
    await this.muda();
  }

  // ---------- quem está ----------
  naCorrida(m) { return !!this.e.partida?.lista.some((p) => p.m === m.id); }
  ocupados(menos) { return this.e.membros.flatMap((x) => (x === menos ? [] : x.pilotos.map((p) => p.eq))); }
  /** Dá a cada piloto o carro que pediu ou, se já for de alguém, o seguinte que estiver livre. */
  veste(eu, l) { const o = new Set(this.ocupados(eu)); eu.pilotos = l.map((p) => { let eq = p.eq; while (o.has(eq)) eq = (eq + 1) % CARROS; o.add(eq); return { ...p, eq }; }); }
  async tira(eu) {
    const v = this.vivos.get(eu.id); this.vivos.delete(eu.id); if (v) { v.ws.serializeAttachment({}); try { v.ws.close(1000, 'adeus'); } catch { /* já fechada */ } }
    this.e.membros = this.e.membros.filter((x) => x !== eu); await this.muda();
  }
  /** Quem está em corrida e deixou de dar sinal (telemóvel sem rede) passa o carro ao computador até voltar. */
  async calados(t) {
    if (t - (this.vi || 0) < 1000) return; this.vi = t; let mudou = false;
    for (const m of this.e.membros) if (m.pista && t - (this.vivos.get(m.id)?.visto || 0) > CALADO) { m.pista = false; mudou = true; } if (mudou) await this.muda();
  }
  async webSocketClose(ws) { return this.caiu(ws); }
  async webSocketError(ws) { return this.caiu(ws); }
  async caiu(ws) {
    const id = ws.deserializeAttachment()?.id, v = this.vivos.get(id); if (!id || v?.ws !== ws) return; this.vivos.delete(id);
    const m = this.e.membros.find((x) => x.id === id); if (!m) return; m.ligado = m.pista = false; m.foi = Date.now(); await this.muda();
  }

  // ---------- estado ----------
  /** Acerta líder, mestre (quem simula os carros do computador), partida e prazos; guarda e avisa toda a gente. */
  async muda() {
    const e = this.e, t = Date.now(), p = e.partida; const chefe = e.membros.find((x) => x.id === e.lider); if (!chefe || (!chefe.ligado && t >= chefe.foi + VOLTA)) e.lider = (e.membros.find((x) => x.ligado) || e.membros[0])?.id || 0;
    if (p) {
      const corre = e.membros.filter((x) => p.lista.some((q) => q.m === x.id)), cá = corre.filter((x) => x.ligado);
      if (!corre.length) e.partida = null; else if (!p.t0 && cá.some((x) => x.pronto) && (cá.every((x) => x.pronto) || t >= e.limite)) p.t0 = t + 2500; else if (!p.t0 && t >= e.limite) e.partida = null;
      if (e.partida?.t0) e.limite = 0;
    }
    const pista = e.membros.filter((x) => x.pista); if (!pista.some((x) => x.id === e.mestre)) e.mestre = (pista.find((x) => !x.movel) || pista[0])?.id || 0;
    const r = this.retrato().slice(0, -1); for (const [id, v] of this.vivos) try { v.ws.send(`${r},"eu":${id}}`); } catch { /* a fechar */ }
    await this.ctx.storage.put('e', e); await this.agenda();
  }
  retrato() { const e = this.e; return JSON.stringify({ t: 'sala', lider: e.lider, mestre: e.mestre, def: e.def, partida: e.partida, membros: e.membros.map(({ ficha, foi, ...m }) => m) }); }
  prazo(m) { return m.foi + (this.naCorrida(m) ? VOLTA_CORRIDA : VOLTA); }
  async agenda() {
    const e = this.e, t = Date.now(), l = e.membros.filter((m) => !m.ligado).flatMap((m) => [m.foi + VOLTA, this.prazo(m)]).filter((x) => x > t); if (e.partida && !e.partida.t0) l.push(e.limite); if (!e.membros.length) l.push(t + LIMPA);
    if (l.length) await this.ctx.storage.setAlarm(Math.max(t + 200, Math.min(...l))); else await this.ctx.storage.deleteAlarm();
  }
  async alarm() {
    const e = this.e, t = Date.now(); if (!e.membros.length && !this.vivos.size) { this.e = VAZIA(); return this.ctx.storage.deleteAll(); }
    e.membros = e.membros.filter((m) => m.ligado || t < this.prazo(m)); await this.muda();
  }
}
