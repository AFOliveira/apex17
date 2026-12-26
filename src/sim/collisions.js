// Colisões carro-carro (caixas orientadas) e carro-muro (cantos em coordenadas de pista). Chamar depois de todos os step().
import { CAR } from '../core/config.js';
import { hipot } from '../core/track.js';
import { PHY } from './vehicle.js';

const HW = CAR.halfW, HL = CAR.halfL, CZ = CAR.centerZ, RAD = Math.hypot(HW, HL);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const LX = [HW, -HW, HW, -HW], LZ = [CZ + HL, CZ + HL, CZ - HL, CZ - HL]; // cantos: FL, FR, RL, RR
const SKIN = 0.03; // folga ao muro
const P = { s: 0, d: 0, i: 0 };
// tempos de espera entre eventos, por veículo; t = relógio do veículo
const memo = (v) => v.memo || (v.memo = { wall: 0, wallI: 0, t: 0, nx: undefined, nz: 0, pair: new Map() });

/** Resolve penetrações e impulsos. emit(evento) recebe 'wall' e 'collision'. */
export function resolveCollisions(vehicles, track, h, emit) {
  const n = vehicles.length;
  for (let i = 0; i < n; i++) { const m = memo(vehicles[i]); if (m.wall > 0) m.wall = Math.max(0, m.wall - h); if (m.wallI) { m.wallI *= Math.exp(-h / 0.3); if (m.wallI < 1e-30) m.wallI = 0; } }
  for (let it = 0; it < 3; it++) {
    let any = false;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = vehicles[i], b = vehicles[j]; if (a.ghost || b.ghost || (a.fantoche && b.fantoche)) continue; const dx = b.x - a.x, dz = b.z - a.z; if (dx * dx + dz * dz > 42) continue;
      if (carCar(a, b, h, it, emit)) any = true;
    }
    if (!any) break;
  }
  for (let i = 0; i < n; i++) if (!vehicles[i].floor && !vehicles[i].fantoche) carWall(vehicles[i], track, h, emit);
}

// ---------- carro contra carro ----------
const A = { cx: 0, cz: 0, s: 0, c: 0 }, B = { cx: 0, cz: 0, s: 0, c: 0 };
const box = (v, o) => { o.s = v.sinH; o.c = v.cosH; o.cx = v.x + o.s * CZ; o.cz = v.z + o.c * CZ; };
let hx = 0, hz = 0, hn = 0;
function inside(p, q) { // acumula os cantos de p que estão dentro de q
  for (let k = 0; k < 4; k++) {
    const l = k & 1 ? -HW : HW, f = k & 2 ? -HL : HL, x = p.cx + p.s * f + p.c * l, z = p.cz + p.c * f - p.s * l, dx = x - q.cx, dz = z - q.cz;
    if (Math.abs(dx * q.s + dz * q.c) <= HL + 0.02 && Math.abs(dx * q.c - dz * q.s) <= HW + 0.02) { hx += x; hz += z; hn++; }
  }
}
function carCar(a, b, h, it, emit) {
  box(a, A); box(b, B); const dx = B.cx - A.cx, dz = B.cz - A.cz; if (dx * dx + dz * dz > 4 * RAD * RAD) return false;
  const cs = Math.abs(A.s * B.s + A.c * B.c), sn = Math.abs(A.s * B.c - A.c * B.s); // projeções entre eixos
  let best = 1e9, nx = 0, nz = 0;
  for (let k = 0; k < 4; k++) { // eixos: frente e esquerda de cada carro
    const o = k < 2 ? A : B, fwd = !(k & 1), ax = fwd ? o.s : o.c, az = fwd ? o.c : -o.s, dist = dx * ax + dz * az;
    const own = fwd ? HL : HW, oth = fwd ? HL * cs + HW * sn : HL * sn + HW * cs, pen = own + oth - Math.abs(dist); if (pen <= 0) return false;
    if (pen < best - 1e-4) { best = pen; const sg = dist < 0 ? -1 : 1; nx = ax * sg; nz = az * sg; } // normal de a para b
  }
  hx = hz = hn = 0; inside(A, B); inside(B, A); const px = hn ? hx / hn : (A.cx + B.cx) / 2, pz = hn ? hz / hn : (A.cz + B.cz) / 2;
  const corr = Math.max(0, best - 0.01) * (it ? 0.5 : 0.8) * 0.5; a.move(-nx * corr, -nz * corr); b.move(nx * corr, nz * corr);

  // velocidade relativa no contacto
  const rax = px - a.x, raz = pz - a.z, rbx = px - b.x, rbz = pz - b.z;
  const vx = b.vx + b.yawRate * rbz - a.vx - a.yawRate * raz, vz = b.vz - b.yawRate * rbx - a.vz + a.yawRate * rax, vn = vx * nx + vz * nz;
  if (vn >= 0) return true;
  const hit = -vn, rot = clamp(0.06 + (hit - 1) * 0.05, 0.06, 0.75), im = 2 / PHY.mass, ca = raz * nx - rax * nz, cb = rbz * nx - rbx * nz;
  const jn = ((1 + (hit > 2 ? 0.18 : 0)) * hit) / (im + ((ca * ca + cb * cb) * rot) / PHY.inertia);
  const tx = -nz, tz = nx, vt = vx * tx + vz * tz, ta = raz * tx - rax * tz, tb = rbz * tx - rbx * tz, jt = clamp(-vt / (im + ((ta * ta + tb * tb) * rot) / PHY.inertia), -0.1 * jn, 0.1 * jn);
  const jx = nx * jn + tx * jt, jz = nz * jn + tz * jt; a.impulse(-jx, -jz, px, pz, rot); b.impulse(jx, jz, px, pz, rot);
  if (hit > 0.5) { const k = clamp(hit / 14, 0.04, 1); a.state.impact = Math.max(a.state.impact, k); b.state.impact = Math.max(b.state.impact, k); }
  if (hit > 0.8 && emit) {
    const m = memo(a), id = b.state.id, last = m.pair.get(id) ?? -1e9, t = m.t; // espera curta por par
    if (t - last > 0.3) { m.pair.set(id, t); emit({ type: 'collision', a: a.state.id, b: id, x: px, y: a.state.pos.y + 0.35, z: pz, intensity: clamp(hit / 14, 0.05, 1) }); }
  }
  return true;
}

// ---------- carro contra muro ----------
function carWall(v, track, h, emit) {
  const m = memo(v); m.t += h; release(v, m, track, h);
  { const w = Math.min(track.at(track.wallL, v.s), track.at(track.wallR, v.s)); if (Math.abs(v.d) + 6.2 < w) return; } // longe de tudo
  let touched = false, hard = 0, ex = 0, ez = 0, enx = 0, enz = 0;
  for (let it = 0; it < 2; it++) {
    let worst = 0, wx = 0, wz = 0, wnx = 0, wnz = 0, count = 0;
    const s = v.sinH, c = v.cosH;
    for (let k = 0; k < 4; k++) {
      const x = v.x + s * LZ[k] + c * LX[k], z = v.z + c * LZ[k] - s * LX[k]; track.project(x, z, v.s, P);
      const side = P.d > 0 ? 1 : -1, arr = side > 0 ? track.wallL : track.wallR, raw = Math.abs(P.d) - (track.at(arr, P.s) - SKIN); if (raw <= 0) continue;
      const i = P.i, q = Math.max(0.25, 1 - track.curvature[i] * P.d), dw = (track.at(arr, P.s + 1) - track.at(arr, P.s - 1)) / 2 / q, l = hipot(1, dw), tl = hipot(track.tx[i], track.tz[i]);
      const nx = ((track.tx[i] / tl) * dw - track.lx[i] * side) / l, nz = ((track.tz[i] / tl) * dw - track.lz[i] * side) / l, pen = raw / l; count++; // normal para dentro da pista
      contact(v, x, z, nx, nz, h);
      if (pen > worst) { worst = pen; wx = x; wz = z; wnx = nx; wnz = nz; }
      if (lastHit > hard) { hard = lastHit; ex = x; ez = z; enx = nx; enz = nz; }
    }
    if (!count) break; touched = true; v.move(wnx * worst, wnz * worst);
    if (!enx && !enz) { ex = wx; ez = wz; enx = wnx; enz = wnz; }
  }
  if (!touched) return;
  const st = v.state, sp = hipot(v.vx, v.vz); v.touch = 0.15;
  st.scrape = Math.max(st.scrape, clamp(0.15 + sp / 45, 0, 1) * clamp(sp / 3, 0, 1));
  if (hard > 0.6) st.impact = Math.max(st.impact, clamp(hard / 20, 0.03, 1));
  if (emit && hard > 1.2 && (m.wall <= 0 || hard > m.wallI * 2)) { m.wall = 0.25; m.wallI = hard; emit({ type: 'wall', car: st.id, x: ex, y: st.pos.y + 0.35, z: ez, nx: enx, nz: enz, intensity: clamp(hard / 20, 0.05, 1) }); }
  m.nx = enx; m.nz = enz;
}
/** Ajuda a soltar o nariz: a acelerar quase parado logo após tocar no muro, roda até ficar paralelo a ele, no sentido da corrida. */
function release(v, m, track, h) {
  const inp = v.input; if (v.touch <= 0 || m.nx === undefined || inp.throttle < 0.15 || inp.brake > 0.3 || hipot(v.vx, v.vz) > 5) return;
  const th = track.headingAt(v.s), sg = -m.nz * Math.sin(th) + m.nx * Math.cos(th) >= 0 ? 1 : -1, w = Math.atan2(-m.nz * sg, m.nx * sg), e = Math.atan2(Math.sin(w - v.heading), Math.cos(w - v.heading));
  if (Math.abs(e) > 0.1) v.turnFree(clamp(e * 2, -1, 1) * 1.7, h, m.nx, m.nz);
}
let lastHit = 0;
function contact(v, x, z, nx, nz) {
  const rx = x - v.x, rz = z - v.z, vx = v.vx + v.yawRate * rz, vz = v.vz - v.yawRate * rx, vn = vx * nx + vz * nz; lastHit = 0; if (vn >= 0) return;
  lastHit = -vn; const e = lastHit > 3 ? 0.12 : 0, rot = 0.55, cn = rz * nx - rx * nz, im = 1 / PHY.mass, jn = ((1 + e) * lastHit) / (im + (cn * cn * rot) / PHY.inertia);
  const fr = 0.14 + 0.5 * clamp((lastHit - 8) / 30, 0, 1); // raspar custa pouco, bater a sério custa muito
  const tx = -nz, tz = nx, vt = vx * tx + vz * tz, ct = rz * tx - rx * tz, jt = clamp(-vt / (im + (ct * ct * rot) / PHY.inertia), -fr * jn, fr * jn);
  v.impulse(nx * jn + tx * jt, nz * jn + tz * jt, x, z, rot);
}
