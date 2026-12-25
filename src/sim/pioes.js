// Piões: parado ou devagar, com acelerador e travão carregados ao mesmo tempo mais uma direção, o carro roda sobre si próprio
// à volta de um ponto um pouco à frente do centro, com as rodas de trás a queimar. Largar um dos pedais devolve o carro à física normal.
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const LEVA = 1.1, GIRO = 3.8, FOLGA = 4; // m do centro ao ponto fixo; rad/s (uma volta em 1,7 s); m livres até ao muro (a traseira varre 3,75)
const OM = 72, RPM_OM = 162, ENTRA = 6; // rad/s das rodas de trás; rpm por rad/s em 1.ª; m/s até onde se pode começar
const P = { s: 0, d: 0, i: 0 };

/** Cabe um pião à volta de (x, z) sem tocar nos muros? */
function cabe(v, x, z) { const t = v.track, p = t.project(x, z, v.s, P); return !v.floor && Math.abs(p.d) + FOLGA < t.at(p.d > 0 ? t.wallL : t.wallR, p.s); }

/** Um passo de pião (chamado por Vehicle.step). Devolve false quando o carro deve seguir a física normal. */
export function piao(v, h, thr, brk, steer) {
  if (thr < 0.6 || brk < 0.6 || v.touch > 0) { v.piao = 0; return false; }
  let s = Math.sin(v._h), c = Math.cos(v._h), x = v._x + s * LEVA, z = v._z + c * LEVA, px = v._vx + v._r * LEVA * c, pz = v._vz - v._r * LEVA * s; const p = Math.hypot(px, pz); // ponto fixo e a velocidade que ainda traz
  if (!v.piao && (Math.abs(steer) < 0.4 || Math.hypot(v._vx, v._vz) > ENTRA || !cabe(v, x + (px * p) / 20, z + (pz * p) / 20))) return false;
  if (Math.abs(steer) > 0.4) v.piao = Math.sign(steer); // depois de começar pode largar a direção, ou trocar de lado
  const om = OM * (1 + 0.04 * Math.sin(v.phase * 0.4)), f = Math.min(1, h / 0.05), k = p > 10 * h ? 1 - (10 * h) / p : 0;
  for (let i = 0; i < 4; i++) { const tras = i > 1; v.om[i] += ((tras ? om : 0) - v.om[i]) * Math.min(1, h / 0.1); v.spin[i] += v.om[i] * h; const q = tras ? clamp(v.om[i] / OM, 0, 1) : 0; v.sx[i] = 0.8 * q; v.sy[i] = tras ? 0.5 * v.piao : 0.1; v.sigY[i] = 0; v.rho[i] = tras ? 0.74 + 1.42 * q : 0.4; }
  v._r += clamp(v.piao * GIRO - v._r, -8 * h, 8 * h) * clamp(v.om[2] / OM, 0, 1); px *= k; pz *= k; x += px * h; z += pz * h; v._h += v._r * h;
  s = Math.sin(v._h); c = Math.cos(v._h); v._x = x - s * LEVA; v._z = z - c * LEVA; v._vx = px - v._r * LEVA * c; v._vz = pz + v._r * LEVA * s;
  v.ax += (LEVA * v._r * v._r - v.ax) * f; v.ay -= v.ay * f; v.delta += clamp(v.piao * 0.3 - v.delta, -3 * h, 3 * h);
  v.rev = false; v.revT = 0; v.gear = 1; v.shiftT = 0; v.sinceShift = 0; v.rpm += (Math.max(4500, v.om[2] * RPM_OM) - v.rpm) * Math.min(1, h / 0.03); v.state.drsOpen = 0; v.state.boosting = false;
  return true;
}

const VOLTA = 2 * Math.PI, ALVO = 290, DURA = 3.4; // m depois da meta onde o vencedor pára (a reta é direita até 345 em todos os circuitos); s de piões
/** Festa do vencedor: trava no fim da reta da meta, faz piões e sai virado para a frente. F = { t, g, lado }. Escreve nos pedais por cima do piloto; devolve true no fim. */
export function festa(F, v, r, h) {
  const p = v.input, u = v.state.speed; F.t += h; if (F.t > 14) return true;
  if (!F.g) { if (r > ALVO - 0.02 * u * u) { p.throttle = 0; p.brake = 1; p.boost = false; } if (u < 5 && F.t > 0.5) F.g = h; return false; }
  F.g += h; const falta = (((v.track.headingAt(v.s) - v._h) * F.lado) % VOLTA + VOLTA) % VOLTA; // ângulo que falta para ficar direito
  if ((F.g > 0.3 && !v.piao) || (F.g > DURA && (falta < 0.9 || F.g > DURA + 2.5))) return true; // sem espaço, desiste
  p.throttle = p.brake = 1; p.steer = F.lado; p.boost = false; v.pioes = 1; return false;
}
