// Sala em uso: abre-a ou entra na do convite, guarda o código no endereço (para voltar ao mesmo sítio ao recarregar) e parte o link.
import { Sala, leCodigo, linkDaSala, novoCodigo } from './sala.js';
import { TEAMS } from '../core/config.js';
import { diz } from '../core/lingua.js';

/** Quem não escreveu o nome fica com o do piloto do carro que lhe calhou. */
export const nomeDe = (p) => p.nome || (TEAMS[p.eq].drivers[p.pi] || TEAMS[p.eq].drivers[0]).short;
const lembra = (v) => { try { if (v === undefined) return sessionStorage.getItem('apex17.sala') || ''; if (v) sessionStorage.setItem('apex17.sala', v); else sessionStorage.removeItem('apex17.sala'); } catch { /* sem armazenamento */ } return ''; };

export const ERROS = { cheia: [diz('Esta sala já está cheia'), diz('Cabem 10 carros em cada corrida.')], versao: [diz('O jogo foi atualizado'), diz('Volta a carregar a página para entrar.')], noutro: [diz('Abriste esta sala noutro separador'), diz('Continua por lá, ou entra outra vez aqui.')], rede: [diz('Sem ligação à sala'), diz('A tentar outra vez. Vê se tens internet.')] };
export class Amigos {
  constructor(movel) { this.movel = movel; this.sala = null; this.erro = ''; this.feita = 0; this.codigo = leCodigo(new URLSearchParams(location.search).get('sala')); const [c, n] = lembra().split(':');
    this.regressa = this.codigo && c === this.codigo ? +n || 1 : 0; this.convidado = !!this.codigo && !this.regressa; addEventListener('popstate', () => this.#endereco(this.codigo)); } // regressa: quantas pessoas estavam neste separador quando a página foi recarregada
  /** pilotos: [{ nome, eq, pi }]. Se já lá está, só muda os carros. */
  entra(pilotos, def) {
    this.regressa = 0;     if (this.sala && !this.sala.fechada) { this.sala.carros(pilotos); lembra(`${this.codigo}:${pilotos.length}`); return this.sala; } this.sala?.fecha(); this.erro = ''; if (!this.codigo) this.codigo = novoCodigo(); this.#endereco(this.codigo); lembra(`${this.codigo}:${pilotos.length}`);
    this.sala = new Sala({ codigo: this.codigo, pilotos, def, movel: this.movel }); this.sala.ouve({ erro: (c) => { this.erro = c; }, ligacao: (on) => { if (on) this.erro = ''; }, muda: (e) => this.aoMudar?.(e) }); return this.sala;
  }
  sai() { this.sala?.fecha(); this.sala = null; this.codigo = ''; this.erro = ''; this.convidado = false; this.feita = this.regressa = 0; lembra(''); this.#endereco(''); }
  #endereco(c) { const u = new URL(location.href); if (c) u.searchParams.set('sala', c); else u.searchParams.delete('sala'); try { history.replaceState(history.state, '', u); } catch { /* demasiadas mudanças seguidas */ } }
  get link() { return this.codigo ? linkDaSala(this.codigo) : ''; }
  /** Partilha pelo telemóvel ou copia o link. Devolve 'partilhado', 'copiado' ou '' (a pessoa desistiu ou o browser não deixou). */
  async convida() {
    const url = this.link; if (this.movel && navigator.share) { try { await navigator.share({ title: 'APEX 17', text: diz('Vem correr comigo no APEX 17'), url }); return 'partilhado'; } catch (e) { if (e.name === 'AbortError') return ''; } }
    try { await navigator.clipboard.writeText(url); return 'copiado'; } catch { /* sem licença: pelo método antigo */ }
    const t = document.createElement('textarea'); t.value = url; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); let foi = false; try { foi = document.execCommand('copy'); } catch { /* também não */ } t.remove(); return foi ? 'copiado' : '';
  }
  /** A partida que a sala abriu e em que ainda não entrei, ou null. */
  get chamada() { const p = this.sala?.estado?.partida; return p && p.n !== this.feita && p.lista.some((q) => q.m === this.sala.eu) ? p : null; }
}
