// Resolução dinâmica: mantém o tempo de GPU (ou, sem timer query, o tempo de frame) dentro do orçamento de 60 fps, sem oscilar.
// O orçamento aprende com os quadros perdidos, mas cada corte é uma experiência: se em JANELA segundos não se perderem menos quadros,
// a culpa não é da gráfica (processador, outro programa) e a resolução volta ao que era.
// Uma gráfica que perde velocidade de repente (calor) corrige-se em cerca de um quarto de segundo; um pico isolado não mexe em nada.
const JANELA = 2, CHAO = 4.5, FIXO = 0.35; // FIXO: parte do custo que não depende da resolução (vértices, sombras, ampliação)
const meio3 = (a, b, c) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
export class Escala {
  constructor(temGpu) { this.temGpu = temGpu; this.min = 0.6; this.max = 1; this.valor = 1; this.orcamento = this.TETO = 10.5; this.fixa = 0; this.reinicia(); }
  reinicia() { this.gpu = 0; this.a = this.b = 0; this.t = 0; this.calma = 0; this.n = 0; this.frame = 16.7; this.teto = this.max; this.espera = 4; this.aperto = 0; this.valor = Math.min(this.max, Math.max(this.min, this.valor)); this.perdidos = 0; this.vistos = 0; this.taxa = 0; this.tj = 0; this.limpas = 0; this.prova = null; this.perdao = 0; }
  /** Pode mudar a meio da corrida: se o máximo descer, a resolução desliza até lá em vez de saltar. */
  limites(min, max, teto = this.TETO) {
    if (min === this.min && max === this.max && teto === this.TETO) return; this.min = min; this.max = max; this.TETO = teto; this.orcamento = teto; this.teto = max; this.prova = null; this.perdao = 0; this.aperto = 0; if (this.valor < min) this.#muda(min);
  }
  /** Tempo de GPU de um frame completo (ms). A mediana de três deita fora os picos isolados (compilações, cache de sombras); as subidas contam depressa, as descidas devagar. */
  mede(ms) { const m = this.gpu ? meio3(ms, this.a || ms, this.b || ms) : ms; this.b = this.a; this.a = ms; this.gpu = this.gpu ? this.gpu + (m - this.gpu) * (m > this.gpu ? 0.3 : 0.12) : m; this.n++; }
  #janela() { // uma vez por JANELA: decide se o orçamento desce, sobe ou volta atrás
    const taxa = this.taxa = this.perdidos / Math.max(1, this.vistos); this.perdidos = this.vistos = this.tj = 0; this.perdao = Math.max(0, this.perdao - JANELA); this.limpas = taxa > 0.004 ? 0 : this.limpas + 1;
    if (this.prova) { if (taxa > this.prova.taxa * 0.7) { this.orcamento = this.prova.orcamento; this.perdao = 45; } this.prova = null; if (this.perdao) return; }
    if (taxa > 0.05 && !this.perdao && this.valor > this.min + 0.005 && this.gpu > CHAO) { this.prova = { taxa, orcamento: this.orcamento }; this.orcamento = Math.max(CHAO, Math.min(this.orcamento * 0.95, this.gpu * (taxa > 0.2 ? 0.72 : 0.84))); }
    else if (this.limpas >= 4 && this.orcamento < this.TETO) { this.orcamento = Math.min(this.TETO, this.orcamento * 1.04); this.limpas = 2; }
  }
  passo(dt) {
    if (this.fixa) return (this.valor = this.fixa);
    if (this.valor > this.max) this.valor = Math.max(this.max, this.valor - dt * 0.12);
    this.t += dt; this.calma += dt; if (dt > 0 && dt < 0.1) { this.vistos++; if (dt > 0.021) this.perdidos++; this.tj += dt; this.frame += (dt * 1000 - this.frame) * 0.06; }
    if (this.t < (this.temGpu && this.gpu > this.orcamento * 1.25 ? 0.12 : 0.4)) return this.valor; // muito acima do orçamento não se espera
    if (this.temGpu) {
      if (this.n < 6) return this.valor;
      if (this.tj > JANELA) this.#janela();
      const r = this.gpu / this.orcamento;
      if (r > 1.05) { this.#muda(this.valor * Math.max(0.68, Math.sqrt(Math.max(0.05, 1 / r - FIXO) / (1 - FIXO)))); this.calma = 0; } // de uma vez para onde as contas dizem que chega
      else if (r < 0.82 && this.calma > 1.6 && this.valor < this.max) this.#muda(this.valor * Math.min(1.035, Math.sqrt(0.92 / r))); // sobe devagar; a zona 0,82-1,05 não mexe
      this.aperto = this.gpu > this.TETO * 1.05 && this.valor <= this.min + 0.005 ? this.aperto + this.t : 0;
    } else {
      if (this.frame > 18.2) { if (this.calma < 3) { this.teto = this.valor * 0.98; this.espera = Math.min(60, this.espera * 2); } this.#muda(this.valor * 0.93); this.calma = 0; }
      else if (this.frame < 17.2 && this.calma > this.espera && this.valor < this.max) { this.#muda(this.valor * 1.03); this.calma = 0; }
      this.aperto = this.frame > 18.5 && this.valor <= this.min + 0.005 ? this.aperto + this.t : 0;
    }
    this.t = 0; return this.valor;
  }
  #muda(v) { const n = Math.min(Math.max(this.max, this.valor), Math.max(this.min, v)); if (this.gpu && n !== this.valor) this.gpu *= FIXO + (1 - FIXO) * (n * n) / (this.valor * this.valor); this.valor = n; this.n = 0; this.a = this.b = 0; }
}

/** Decide o modo quente: entra quando o tempo de gráfica (ou os quadros perdidos com a gráfica carregada) sobe e se mantém; sai só depois de muito tempo folgado,
    e cada recaída obriga a esperar o dobro. Os limiares contam com a frequência baixa: a mesma cena leva 2 a 4 vezes mais ms numa gráfica travada. */
const ENTRA = 11.5, SAI = 5.5, DEMORA = 6; // medido em corrida neste portátil: a 10 ms de gráfica ainda dá 60 imagens por segundo certas, por isso só baixa a nitidez acima disso
export class Calor {
  constructor(quente = false) { this.quente = quente; this.lento = 0; this.acima = 0; this.abaixo = 0; this.pausa = 60; this.corrida(); }
  /** Contas novas para cada corrida (o modo passa de uma para a outra). */
  corrida() { this.t = 0; this.pior = 0; }
  /** gpu em ms, taxa = fração de quadros perdidos na última janela. Devolve true quando o modo muda. */
  passo(dt, gpu, taxa = 0) {
    if (!(gpu > 0)) return false; this.t += dt; this.lento = this.lento ? this.lento + (gpu - this.lento) * Math.min(1, dt / 3) : gpu; if (this.t > 10 && this.lento > this.pior) this.pior = this.lento;
    if (!this.quente) { this.acima = this.lento > ENTRA || (taxa > 0.05 && this.lento > 7) ? this.acima + dt : Math.max(0, this.acima - dt); if (this.acima < DEMORA) return false; this.quente = true; this.acima = 0; this.abaixo = 0; return true; }
    this.abaixo = this.lento < SAI && taxa < 0.01 ? this.abaixo + dt : 0; if (this.abaixo < this.pausa) return false; this.quente = false; this.abaixo = 0; this.pausa = Math.min(960, this.pausa * 2); return true;
  }
}
