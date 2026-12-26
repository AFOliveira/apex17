// Comandos de telemóvel: volante com o polegar esquerdo (ou a inclinar o aparelho), pedais com o direito e botões.
// Aqui só há contas e dedos; o desenho está em src/ui/comandos.js. Corre em Node com eventos falsos (tools/test_toque.mjs).
import { KeyboardInput } from './input.js';
import { diz } from '../core/lingua.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const toward = (x, t, r) => (x < t ? Math.min(t, x + r) : Math.max(t, x - r));

/** Afinação, medida com o condutor simulado de tools/test_toque.mjs. Distâncias em px CSS (cerca de 0,16 mm num telemóvel). */
export const AFINA = {
  curso: 88, //          arrasto do polegar que dá o volante todo (14 mm)
  cursoMin: 24, //       o mesmo, quando o dedo pousou quase na borda do ecrã
  folga: 1.2, //         passado este múltiplo do curso, o centro vem atrás do dedo: ao inverter, o carro responde logo
  curva: [0.15, 0.55], // quanto o meio do volante é mais suave do que as pontas, parado e a fundo
  ritmo: [12, 7], //     volantes por segundo, parado e a fundo: um dedo que salta não vira o carro de repente
  volta: [11, 7.5], //   o mesmo, ao largar
  grande: 22, morto: 1, curvaInc: [0, 0.15], // inclinar: graus para o volante todo, graus sem efeito ao meio, suavidade
};

/** Onde fica cada comando num ecrã de w x h px CSS. Usado pelo desenho e para saber em que está cada dedo. */
export function disposicao(w, h, { seguro = {}, help = 'nao', acelera = 'pedal', volante = 'polegar' } = {}) {
  const { t = 0, r = 0, b = 0, l = 0 } = seguro, k = clamp(Math.min(w / 844, h / 390), 0.86, 1.3), dir = w - Math.max(14, r), baixo = h - Math.max(16, b), R = (id, x, y, lw, lh) => ({ id, x: Math.round(x), y: Math.round(y), w: Math.round(lw), h: Math.round(lh) });
  const soW = help === 'w', auto = acelera === 'sozinho', tudo = soW && !auto, g = 8, pedais = [];
  if (tudo) { const lw = 176 * k, lh = Math.min(150 * k, h * 0.36); pedais.push(R('gas', dir - lw, baixo - lh, lw, lh), R('boost', dir - lw, baixo - lh - g - 46 * k, lw, 46 * k)); }
  else {
    const lg = 112 * k, hg = Math.min(130 * k, h * 0.345), hb = Math.min(52 * k, h * 0.145), lt = (auto ? (soW ? 176 : 150) : 94) * k, ht = auto ? hg : hg * 0.86;
    if (auto) pedais.push(R('trava', dir - lt, baixo - ht, lt, ht), R('boost', dir - lt, baixo - ht - g - hb, lt, hb));
    else pedais.push(R('gas', dir - lg, baixo - hg, lg, hg), R('trava', dir - lg - g - lt, baixo - ht, lt, ht), R('boost', dir - lg, baixo - hg - g - hb, lg, hb));
  }
  const cima = Math.max(8, t), topo = pedais.reduce((m, p) => Math.min(m, p.y), h), lb = clamp((topo - g - cima - 2 * 6) / 3, 44, 54 * k), colDir = w - Math.max(10, r), botoes = ['pausa', 'camera', 'pit'].map((id, i) => R(id, colDir - lb, cima + i * (lb + 6), lb, lb));
  const p0 = pedais[0], esqP = Math.min(...pedais.map((p) => p.x)), boost = pedais.at(-1), alto = baixo - (auto || tudo ? 0 : p0.h * 0.86 + g); // por cima do travão: olhar para trás ou, quando faz falta, voltar à pista
  if (auto || tudo) { const y = p0.y + p0.h - 46; botoes.push(R('look', esqP - g - 50, y, 50, 46), R('reset', esqP - g - 112, y - 54, 112, 46)); }
  else botoes.push(R('look', boost.x - g - 50, alto - 46, 50, 46), R('reset', boost.x - g - 122, alto - 46, 122, 46));
  const vx = l + w * 0.18, meia = 78 * k; return { w, h, k, pedais, botoes, volante: soW ? null : { x: Math.round(Math.max(l + meia + 8, vx)), y: Math.round(baixo - 74 * k), larg: Math.round(meia * 2), inclinar: volante === 'inclinar', ate: w * 0.5, desde: h * 0.2 }, tudoGas: tudo };
}
const longe = (z, x, y) => Math.hypot(Math.max(z.x - x, 0, x - z.x - z.w), Math.max(z.y - y, 0, y - z.y - z.h)); // px até ao retângulo, 0 lá dentro

// ---------- inclinar o telemóvel ----------
const GRAUS = 180 / Math.PI, RAD = Math.PI / 180;
/** Graus que o ecrã está rodado como um volante (+ = para a esquerda), a partir de DeviceOrientation e da rotação do ecrã. */
export function rodado(beta, gamma, ecra) {
  const b = beta * RAD, g = gamma * RAD, x = -Math.cos(b) * Math.sin(g), y = Math.sin(b), z = Math.cos(b) * Math.cos(g), c = Math.cos(ecra * RAD), s = Math.sin(ecra * RAD); // para cima, nos eixos do aparelho
  return Math.atan2(x * c - y * s, Math.hypot(x * s + y * c, 0.55 * z)) * GRAUS; // com o telemóvel quase deitado, inclinar de lado também conta
}
let licenca = ''; // resposta de quem joga em iOS: vale enquanto a página estiver aberta
const precisaLicenca = () => typeof globalThis.DeviceOrientationEvent?.requestPermission === 'function';
/** Pede o sensor. Em iOS tem de ser chamado dentro de um toque (por exemplo, ao escolher "Inclinar" no menu). Promise<boolean>. */
export async function pedeInclinar() {
  if (!globalThis.DeviceOrientationEvent) return false; if (!precisaLicenca() || licenca === 'granted') return true;
  try { licenca = await globalThis.DeviceOrientationEvent.requestPermission(); } catch { return false; /* fora de um toque: tenta-se no próximo */ } return licenca === 'granted';
}
class Inclinacao {
  constructor(janela, avisa) {
    this.j = janela; this.avisa = avisa; this.graus = 0; this.zero = 0; this.n = 0; this.sem = 0; this.novo = false; this.vivo = false; this.disse = false; this.ecra = null; this.calT = 0; this.suave = 0;
    janela?.addEventListener('deviceorientation', this.#le); if (precisaLicenca() && licenca !== 'granted') for (const n of ['touchend', 'click']) janela?.addEventListener(n, this.#pede, true);
  }
  #pede = async () => { if (licenca) return; await pedeInclinar(); if (licenca) this.#larga(); if (licenca === 'denied') this.#falha(diz('Sem licença para inclinar: usa o polegar')); };
  #larga() { for (const n of ['touchend', 'click']) this.j?.removeEventListener(n, this.#pede, true); }
  #falha(t) { this.vivo = false; if (!this.disse) { this.disse = true; this.avisa(t); } }
  #le = (e) => {
    if (e.beta == null || e.gamma == null) return; const a = this.j.orientation ?? this.j.screen?.orientation?.angle ?? 0; if (a !== this.ecra) { if (this.ecra !== null) this.calibra(); this.ecra = a; }
    this.graus = rodado(e.beta, e.gamma, a); this.novo = true;
  };
  /** A posição em que a pessoa segura agora passa a ser o meio. */
  calibra() { this.n = 0; this.calT = 0.4; }
  /** Volante -1..1, ou null sem sensor. parado = ainda na grelha: o meio vai acompanhando as mãos. */
  ler(dt, f, parado) {
    if (this.novo) { this.novo = false; this.vivo = true; } else if (!this.vivo && (this.sem += dt) > 1.5 && !(precisaLicenca() && !licenca)) this.#falha(diz('Sem sensor de inclinação: usa o polegar'));
    if (!this.vivo) return null; // com o telemóvel quieto o Chrome não manda nada: vale o último valor
    if (parado || this.calT > 0) { this.calT -= dt; this.n = Math.min(this.n + 1, 40); this.zero += (clamp(this.graus, -35, 35) - this.zero) / this.n; if (this.n === 1) this.suave = 0; }
    this.suave += (this.graus - this.zero - this.suave) * (1 - Math.exp(-dt / 0.025)); const g = this.suave, m = Math.max(0, Math.abs(g) - AFINA.morto) / (AFINA.grande - AFINA.morto); return Math.sign(g) * curva(Math.min(1, m), lerp(...AFINA.curvaInc, f));
  }
  dispose() { this.j?.removeEventListener('deviceorientation', this.#le); this.#larga(); }
}
const curva = (u, e) => u * (1 - e + e * u * u);

// ---------- dedos ----------
export class TouchInput {
  /**
   * desenho = Comandos (src/ui/comandos.js) ou null; alvo = quem recebe os toques; settings = definições do jogo (lidas ao vivo);
   * quali = na qualificação, as boxes só servem para ficar com o tempo já feito: o botão aparece quando há tempo;
   * pronto() = já se pode andar (depois dos semáforos): antes disso "acelera sozinho" espera, para não haver falsa partida.
   */
  constructor(KEYS, { settings = {}, desenho = null, alvo = desenho?.el ?? null, janela = typeof window !== 'undefined' ? window : null, pronto = () => true, quali = false, ecra = null, vibra = null } = {}) {
    this.players = 1; this.settings = settings; this.desenho = desenho; this.alvo = alvo; this.janela = janela; this.pronto = pronto; this.quali = quali; this.boxes = !quali; this.ecra = ecra; this.enabled = true; this.ativo = true;
    this.inputs = [{ throttle: 0, brake: 0, steer: 0, boost: false }]; this.teclas = new KeyboardInput(KEYS, { players: 1, target: janela }); this.cbs = []; this.dedos = new Map(); this.volante = null;
    this.vibra = vibra ?? ((ms) => { try { globalThis.navigator?.vibrate?.(ms); } catch { /* sem vibração */ } }); this.choque = 0; this.calma = 0; this.mal = 0; this.gasT = 9; this.inclina = null; this.chave = '';
    const a = alvo, j = janela; if (a) { a.addEventListener('pointerdown', this.#desce); a.addEventListener('pointermove', this.#mexe); for (const n of ['pointerup', 'pointercancel']) a.addEventListener(n, this.#sobe); for (const n of ['touchstart', 'touchmove', 'contextmenu', 'dblclick', 'selectstart']) a.addEventListener(n, this.#nada, { passive: false }); for (const n of ['touchend', 'touchcancel']) a.addEventListener(n, this.#ninguem, { passive: false }); }
    if (j) { for (const n of ['blur', 'pagehide']) j.addEventListener(n, this.#limpa); for (const n of ['resize', 'orientationchange']) j.addEventListener(n, this.#mudou); j.document?.addEventListener('visibilitychange', this.#limpa); j.document?.addEventListener('gesturestart', this.#nada, { passive: false }); }
    this.#dispoe();
  }

  // Lê as definições e o tamanho do ecrã; só refaz a disposição quando alguma coisa muda.
  #mudou = () => { this.chave = ''; this.janela?.setTimeout?.(() => { this.chave = ''; }, 400); }; // as margens do entalhe podem chegar depois
  #dispoe() {
    const s = this.settings, help = s.players?.[0]?.help || 'nao', [w, h, seguro] = this.ecra ? this.ecra() : [this.janela?.innerWidth || 844, this.janela?.innerHeight || 390, this.desenho?.seguro?.()], inc = s.volante === 'inclinar' && help !== 'w', semDedo = inc && !!this.inclina?.vivo, chave = `${w}|${h}|${help}|${s.volante}|${s.acelera}|${semDedo}|${JSON.stringify(seguro)}`;
    if (inc && !this.inclina) { this.inclina = new Inclinacao(this.janela, (t) => this.desenho?.aviso(t)); this.inclina.calibra(); } else if (!inc && this.inclina) { this.inclina.dispose(); this.inclina = null; }
    this.chave = chave; this.plano = disposicao(w, h, { seguro, help, acelera: s.acelera, volante: semDedo ? 'inclinar' : 'polegar' }); this.soTravao = !this.plano.pedais.some((p) => p.id === 'gas'); this.lido = [w, h, help, s.volante, s.acelera, semDedo];
    for (const d of this.dedos.values()) if (d.tipo === 'pedal') d.zona = this.#pedal(d.x, d.y, null, Infinity)?.id; this.desenho?.dispoe(this.plano);
  }
  #confere() {
    const s = this.settings, l = this.lido; if (!this.chave || l[2] !== (s.players?.[0]?.help || 'nao') || l[3] !== s.volante || l[4] !== s.acelera || l[5] !== (s.volante === 'inclinar' && !!this.inclina?.vivo)) this.#dispoe();
  }

  /** Pedal debaixo do dedo. O que já lá estava ganha por 10 px, para não saltar de um para o outro na fronteira. */
  #pedal(x, y, atual, max) { let m = null, dm = max; for (const p of this.plano.pedais) { const d = longe(p, x, y) - (p.id === atual ? 10 : 0); if (d <= dm && (d < dm || !m)) { m = p; dm = d; } } return m; }
  #botao(x, y) { let m = null, dm = 5; for (const b of this.plano.botoes) { if (b.id === 'reset' ? !this.precisa : b.id === 'look' ? this.precisa : b.id === 'pit' && !this.boxes) continue; const d = longe(b, x, y); if (d < dm) { m = b; dm = d; } } return m; }

  #desce = (e) => {
    if (!this.enabled || !this.ativo || e.button > 0) return; e.preventDefault?.(); const x = e.clientX, y = e.clientY, P = this.plano, d = { id: e.pointerId, x, y, x0: x, y0: y, tipo: 'nada', zona: '', novo: true, largado: false };
    const velho = this.dedos.get(d.id); if (velho) this.#tira(velho); const b = this.#botao(x, y); // o browser perdeu o fim do toque anterior
    if (b) { d.tipo = 'botao'; d.zona = b.id; if (b.id !== 'look') { this.vibra(8); for (const f of this.cbs) f(0, b.id); } }
    else if (P.tudoGas && y > P.h * 0.3) { d.tipo = 'pedal'; d.zona = this.#pedal(x, y, null, 6)?.id || 'gas'; d.preso = d.zona === 'gas'; }
    else { const p = this.#pedal(x, y, null, 30); if (p) { d.tipo = 'pedal'; d.zona = p.id; } else if (P.volante && !P.volante.inclinar && x < P.volante.ate && y > P.volante.desde) { d.tipo = 'volante'; this.volante ||= d; } }
    this.dedos.set(d.id, d); this.desenho?.toca?.(d);
  };
  #mexe = (e) => {
    const d = this.dedos.get(e.pointerId); if (!d || d.largado) return; d.x = e.clientX; d.y = e.clientY;
    if (d.tipo === 'pedal') d.zona = (d.preso ? this.#pedal(d.x, d.y, null, 0)?.id : this.#pedal(d.x, d.y, d.zona, Infinity)?.id) || d.zona;
  };
  #sobe = (e) => { const d = this.dedos.get(e.pointerId); if (!d) return; if (e.type !== 'pointercancel' && d.novo && d.tipo === 'pedal') d.largado = true; else this.#tira(d); }; // toque mais curto do que uma imagem: ainda conta uma vez
  #tira(d) { this.dedos.delete(d.id); if (this.volante !== d) return; this.volante = null; for (const o of this.dedos.values()) if (o.tipo === 'volante') { o.x0 = o.x; this.volante = o; break; } } // fica o outro dedo, a partir de onde está
  #ninguem = (e) => { this.#nada(e); if (e.touches && !e.touches.length) for (const d of [...this.dedos.values()]) if (!d.largado) { if (d.novo && d.tipo === 'pedal') d.largado = true; else this.#tira(d); } }; // já não há dedos no ecrã: nada pode ficar preso
  #nada = (e) => { if (e.cancelable !== false) e.preventDefault?.(); };
  #limpa = () => this.clear();

  /** Larga tudo: chamada, troca de aplicação, pausa. */
  clear() { this.dedos.clear(); this.volante = null; this.teclas.clear(); }
  setEnabled(on) { this.enabled = on; this.teclas.setEnabled(on); this.clear(); if (!on) this.#zera(); this.desenho?.mostra(on && this.ativo); }
  /** Chamado em cada imagem pelo ciclo do jogo: os comandos só existem enquanto se conduz. */
  ativa(on) { if (on === this.ativo && on === this.visto) return; this.ativo = this.visto = on; if (!on) { this.clear(); this.#zera(); } else this.inclina?.calibra(); this.desenho?.mostra(on && this.enabled); }
  #zera() { const o = this.inputs[0]; o.throttle = o.brake = o.steer = 0; o.boost = false; }
  #tem(zona) { for (const d of this.dedos.values()) if (d.zona === zona) return true; return false; }

  /** Ação premida neste momento, com o dedo ou com o teclado: 'look', 'up' (acelerar), 'down' (travar), 'boost'… */
  pressed(p, acao) { if (p) return false; return this.#tem({ up: 'gas', down: 'trava' }[acao] || acao) || this.teclas.pressed(0, acao); }
  onPress(cb) { this.cbs.push(cb); const larga = this.teclas.onPress(cb); return () => { this.cbs = this.cbs.filter((f) => f !== cb); larga(); }; }

  update(dt, states) {
    this.#confere(); const o = this.inputs[0], K = this.teclas, c = states?.[0], v = Math.abs(c?.speed ?? 0), f = clamp((v - 10) / 75, 0, 1), pronto = this.pronto();
    const boost = this.#tem('boost'), dn = this.#tem('trava') || K.pressed(0, 'down'), olha = this.#tem('look'); let up = this.#tem('gas') || boost || K.pressed(0, 'up'); const pedido = up; // o boost também acelera: um polegar chega para os dois
    if (olha && !this.soTravao && this.gasT < 0.6) up = true; this.gasT = pedido ? 0 : this.gasT + (olha && this.gasT < 0.6 ? 0 : dt); // olhar para trás com o polegar do acelerador não abranda o carro
    if (this.soTravao && pronto && !(c?.pit >= 2)) up = true;
    // volante: teclado, inclinação ou polegar
    const tec = (K.pressed(0, 'left') ? 1 : 0) - (K.pressed(0, 'right') ? 1 : 0), inc = this.inclina?.ler(dt, f, !pronto) ?? null, d = this.volante; let alvo = 0;
    if (inc !== null) alvo = inc;
    else if (d) {
      const A = AFINA, esq = clamp(d.x0 - 10, A.cursoMin, A.curso); let u = d.x0 - d.x; // + = esquerda
      if (u > esq * A.folga) { d.x0 = d.x + esq * A.folga; u = esq * A.folga; } else if (-u > A.curso * A.folga) { d.x0 = d.x - A.curso * A.folga; u = -A.curso * A.folga; }
      const n = clamp(u / (u > 0 ? esq : A.curso), -1, 1); alvo = Math.sign(n) * curva(Math.abs(n), lerp(...A.curva, f));
    }
    const dir = tec || (Math.abs(alvo) > 0.4 ? Math.sign(alvo) : 0); o.gira = !!(pedido && dn && (o.gira ? v < 14 : dir && v < 6)); // os dois pedais e o volante, devagar: pião
    o.steer = toward(o.steer, alvo, dt * lerp(...(d || inc !== null ? AFINA.ritmo : AFINA.volta), f)); K.update(dt, states); if (tec || (!d && inc === null && K.inputs[0].steer)) o.steer = K.inputs[0].steer; // com teclado ligado, vira como no computador
    o.throttle = toward(o.throttle, dn && !o.gira ? 0 : up ? 1 : 0, dt * (up && !dn ? 8 : 12)); o.brake = toward(o.brake, dn ? 1 : 0, dt * (dn ? 9 : 14)); o.boost = boost || K.pressed(0, 'boost');
    for (const q of [...this.dedos.values()]) { q.novo = false; if (q.largado) this.#tira(q); }
    this.#sente(dt, c, v, pronto && up); this.desenho?.pinta(this, c, inc !== null); return this.inputs;
  }
  /** Vibra nos toques a sério e decide se "voltar à pista" faz falta (parado na pista sem acelerar é porque quer). */
  #sente(dt, c, v, tenta) {
    if (!c) return; this.boxes = !this.quali || (c.bestLap > 0 && !c.finished); const i = c.impact || 0; this.calma -= dt; if (i > this.choque + 0.05 && this.calma <= 0) { this.vibra(Math.round(clamp(18 + i * 70, 20, 70))); this.calma = 0.35; } this.choque = i;
    const mal = !c.finished && !(c.pit >= 2) && !(c.wreckT > 0) && (c.wrongWay || !c.onTrack || (tenta && v < 2.5));
    this.mal = mal ? this.mal + dt : Math.max(0, this.mal - dt * 3); this.precisa = this.mal > (c.wrongWay ? 0.8 : v < 2.5 ? 2.2 : 1.6) || (this.precisa && this.mal > 0.2);
  }

  dispose() {
    const a = this.alvo, j = this.janela; if (a) { a.removeEventListener('pointerdown', this.#desce); a.removeEventListener('pointermove', this.#mexe); for (const n of ['pointerup', 'pointercancel']) a.removeEventListener(n, this.#sobe); for (const n of ['touchstart', 'touchmove', 'contextmenu', 'dblclick', 'selectstart']) a.removeEventListener(n, this.#nada); for (const n of ['touchend', 'touchcancel']) a.removeEventListener(n, this.#ninguem); }
    if (j) { for (const n of ['blur', 'pagehide']) j.removeEventListener(n, this.#limpa); for (const n of ['resize', 'orientationchange']) j.removeEventListener(n, this.#mudou); j.document?.removeEventListener('visibilitychange', this.#limpa); j.document?.removeEventListener('gesturestart', this.#nada); }
    this.inclina?.dispose(); this.inclina = null; this.teclas.dispose(); this.clear(); this.cbs = []; this.desenho?.dispose?.();
  }
}
