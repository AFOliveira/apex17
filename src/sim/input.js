// Teclado para um ou dois jogadores no mesmo computador, com suavização do volante e dos pedais.
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const toward = (x, t, r) => (x < t ? Math.min(t, x + r) : Math.max(t, x - r));
const ACTIONS = ['camera', 'look', 'reset', 'pit'];

export class KeyboardInput {
  /** KEYS = [{ up, down, left, right, boost, camera, look, reset }] por event.code. Com 1 jogador, os dois conjuntos conduzem o mesmo carro. */
  constructor(KEYS, { players = 1, target = typeof window !== 'undefined' ? window : null } = {}) {
    this.players = players; this.enabled = true; this.down = new Set(); this.novas = new Set(); this.soltas = new Set(); this.cbs = []; this.target = target;
    this.sets = Array.from({ length: players }, (_, p) => (players === 1 ? KEYS : [KEYS[p]])); // conjuntos de teclas de cada jogador
    this.map = new Map(); // code -> { player, action }
    this.sets.forEach((sets, player) => sets.forEach((k) => { for (const [action, code] of Object.entries(k)) this.map.set(code, { player, action }); }));
    this.inputs = Array.from({ length: players }, () => ({ throttle: 0, brake: 0, steer: 0, boost: false }));
    if (target) { target.addEventListener('keydown', this.#onDown); target.addEventListener('keyup', this.#onUp); target.addEventListener('blur', this.#clear); target.document?.addEventListener('visibilitychange', this.#clear); }
  }
  // campos de texto ficam com todas as teclas; botões de menu visíveis ficam com Enter e Espaço
  #busy(e) { const t = e.target, n = t?.tagName || ''; return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n) || (/^(BUTTON|A)$/.test(n) && t.offsetParent && (e.code === 'Enter' || e.code === 'Space'))); }
  #onDown = (e) => {
    if (!this.enabled || e.ctrlKey || e.altKey || e.metaKey || this.#busy(e)) return; const k = this.map.get(e.code); if (!k) return; e.preventDefault?.();
    if (e.repeat || (this.down.has(e.code) && !this.soltas.delete(e.code))) return; this.down.add(e.code); if (ACTIONS.includes(k.action)) for (const f of this.cbs) f(k.player, k.action); else this.novas.add(e.code);
  };
  // toque premido e largado entre duas imagens: só se larga depois de update() o ver, senão perdia-se
  #onUp = (e) => { if (!this.down.has(e.code)) return; if (this.novas.has(e.code)) this.soltas.add(e.code); else this.down.delete(e.code); if (this.enabled) e.preventDefault?.(); };
  #clear = () => this.clear();
  /** Larga todas as teclas (perda de foco, pausa). */
  clear() { this.down.clear(); this.novas.clear(); this.soltas.clear(); }
  /** Liga/desliga a captura: desligado, setas e Enter voltam a funcionar nos menus. */
  setEnabled(on) { this.enabled = on; this.clear(); if (!on) for (const i of this.inputs) { i.throttle = i.brake = i.steer = 0; i.boost = false; } }

  /** Ação premida neste momento: 'camera' | 'look' | 'reset' (ou qualquer tecla do conjunto). */
  pressed(playerIndex, action) { const s = this.sets[playerIndex]; if (!s) return false; for (const k of s) if (this.down.has(k[action])) return true; return false; }
  /** cb(playerIndex, action) quando uma tecla de ação é premida. Devolve a função que cancela. */
  onPress(cb) { this.cbs.push(cb); return () => { this.cbs = this.cbs.filter((f) => f !== cb); }; }

  /** states = CarState por jogador (só se lê a velocidade). */
  update(dt, states) {
    for (let p = 0; p < this.players; p++) {
      const o = this.inputs[p], v = Math.abs(states?.[p]?.speed ?? 0), f = clamp((v - 10) / 75, 0, 1); // 0 devagar .. 1 a fundo
      const up = this.pressed(p, 'up') ? 1 : 0, dn = this.pressed(p, 'down') ? 1 : 0, dir = (this.pressed(p, 'left') ? 1 : 0) - (this.pressed(p, 'right') ? 1 : 0);
      o.gira = !!(up && dn && (o.gira ? v < 14 : dir && v < 6)); // os dois pedais e uma direção, devagar: pião
      o.throttle = toward(o.throttle, dn && !o.gira ? 0 : up, dt * (up && !dn ? 6 : 12)); o.brake = toward(o.brake, dn, dt * (dn ? 9 : 14)); // travão manda no acelerador
      const m = Math.abs(o.steer), perto = m < 0.3 ? 1 - m / 0.3 : 0; // junto ao centro o volante arranca mais depressa (10 a 20 ms menos de atraso) e volta mais depressa, para um toque curto não crescer muito
      const rise = lerp(5.2, 2.6, f) * (1 + lerp(0.8, 0.4, f) * perto), back = lerp(7.5, 5, f) * (1 + 1.5 * perto), counter = lerp(11, 8, f);
      o.steer = toward(o.steer, dir, dt * (dir === 0 ? back : dir * o.steer < 0 ? counter : rise)); o.boost = this.pressed(p, 'boost');
    }
    if (this.novas.size) { for (const c of this.soltas) this.down.delete(c); this.soltas.clear(); this.novas.clear(); }
    return this.inputs;
  }
  dispose() { const t = this.target; if (t) { t.removeEventListener('keydown', this.#onDown); t.removeEventListener('keyup', this.#onUp); t.removeEventListener('blur', this.#clear); t.document?.removeEventListener('visibilitychange', this.#clear); } this.clear(); this.cbs = []; }
}
