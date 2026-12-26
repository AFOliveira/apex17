// Câmaras: CameraRig (corrida, uma por jogador), IntroDirector (apresentação) e TvDirector (repetição e menus).
//
// Regra de ouro da suavidade: a posição do carro NUNCA é filtrada no mundo (a 330 km/h o atraso dependeria do dt e a imagem
// tremia). Só se filtram grandezas relativas ao carro (ângulo de atraso, distância, inclinação), com passos exatos em exp(-k dt).
import { cenario } from '../core/cenario.js';
import { PerspectiveCamera, Vector3, Quaternion, Matrix4, Euler } from 'three';
import { TEAMS } from '../core/config.js';
import { SURFACE } from '../core/track.js';
import { getZones, isReserved } from '../core/zones.js';
import { diz } from '../core/lingua.js';

const RAD = Math.PI / 180, REF = 16 / 9;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
const wrapAngle = (a) => { a %= 2 * Math.PI; return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a; };
const softMax = (a, b, k) => { const h = clamp(0.5 + (0.5 * (a - b)) / k, 0, 1); return b + (a - b) * h + k * h * (1 - h); }; // max(a, b) sem quina

/** fov vertical (graus) para 16:9 -> fov para outra proporção. Vistas largas fecham na vertical, vistas altas abrem. */
export function fitFov(fov, aspect, { wide = 0.74, tall = 0.52, max = 86 } = {}) {
  const t = Math.tan((fov * RAD) / 2) * Math.pow(REF / aspect, aspect > REF ? wide : tall), f = (2 * Math.atan(t)) / RAD;
  return f < max - 8 ? f : max - 8 * Math.exp(-(f - max + 8) / 8);
}

// Tremor: soma de senos incomensuráveis (contínuo no tempo, independente do dt)
const wob = (t, a, b, c) => 0.55 * Math.sin(t * 43.7 + a) + 0.3 * Math.sin(t * 67.3 + b) + 0.15 * Math.sin(t * 25.1 + c);
const drift = (t, a) => 0.6 * Math.sin(t * 0.73 + a) + 0.4 * Math.sin(t * 1.61 + a * 2.3);

export const CAMERA_MODES = ['perseguicao', 'longe', 'tcam', 'cockpit', 'bico'];
export const CAMERA_LABELS = { perseguicao: diz('Perseguição'), longe: diz('Perseguição afastada'), tcam: diz('Câmara do arco'), cockpit: 'Cockpit', bico: diz('Bico') };

const CHASE = {
  perseguicao: { dist: 5.4, far: 0.95, h: 1.65, hFar: 0.12, ahead: 9, aimH: 0.62, fov0: 58, fov1: 74, w: 10 },
  longe: { dist: 8.6, far: 1.5, h: 2.75, hFar: 0.25, ahead: 11, aimH: 0.7, fov0: 52, fov1: 66, w: 8 },
};
const MOUNT = { // posições de recurso (espaço do carro) quando o modelo ainda não tem âncoras
  tcam: { pos: new Vector3(0, 1.12, -0.42), up: 0.03, pitch: 0.09, fov0: 56, fov1: 66 },
  cockpit: { pos: new Vector3(0, 0.72, 0.28), up: 0.045, pitch: 0.02, fov0: 56, fov1: 64 },
  bico: { pos: new Vector3(0, 0.42, 2.55), up: 0.07, pitch: 0.012, fov0: 62, fov1: 78 },
};
const ANCHOR = { tcam: 'tcam', cockpit: 'eye', bico: 'nose' };

const _e = new Euler(0, 0, 0, 'YXZ'), _v = new Vector3(), _v2 = new Vector3(), _q = new Quaternion(), _m = new Matrix4(), _p = {}, _p2 = {}, _w = { x: 0, y: 0, z: 0 };

/** Posição de uma âncora em relação à raiz do carro (sem usar matrixWorld, que pode ser do frame anterior). */
function anchorLocal(visual, key, out) {
  const a = visual?.anchors?.[key], root = visual?.root; if (!a || !root) return false;
  out.copy(a.position); let p = a.parent, n = 0;
  while (p && p !== root && n++ < 12) { _m.compose(p.position, p.quaternion, p.scale); out.applyMatrix4(_m); p = p.parent; }
  return p === root;
}
/** Altura de referência do chão sem corretores: suave ao longo de s. */
const roadY = (T, s, d) => T.at(T.py, s) + d * T.at(T.bank, s);

export class CameraRig {
  constructor(track, aspect = REF) {
    this.track = track; this.camera = new PerspectiveCamera(58, aspect, 0.25, 9000); this.camera.rotation.order = 'YXZ';
    this.mode = 'perseguicao'; this.cut = true; // cut: true no frame em que a vista muda de repente (para limpar o motion blur)
    this.time = 0; this.trauma = 0; this.looking = false; this.ready = false; this.s = 0; this.tremor = 1; // 0 desliga o tremor
    this.f = { yaw: 0, yawV: 0, head: 0, beta: 0, sp: 0, boost: 0, acc: 0, roll: 0, yo: 0, shake: 0, rough: 0, mix: 0, hx: 0, hxv: 0, hz: 0, hzv: 0, hy: 0, hyv: 0, look: 0, pitch: 0, rollC: 0, push: 0 };
    this.last = new Vector3();
  }
  get isCockpit() { return this.mode === 'cockpit' && !this.looking; }
  get label() { return CAMERA_LABELS[this.mode]; }
  setAspect(a) { this.camera.aspect = a; }
  /** Passa à câmara seguinte e devolve o nome para mostrar (o identificador fica em this.mode). */
  nextMode() { this.setMode(CAMERA_MODES[(CAMERA_MODES.indexOf(this.mode) + 1) % CAMERA_MODES.length]); return this.label; }
  setMode(m) { if (CAMERA_MODES.includes(m) && m !== this.mode) { const smooth = CHASE[m] && CHASE[this.mode]; this.mode = m; if (!smooth) this.cut = true; if (!smooth && CHASE[m]) this.f.mix = m === 'longe' ? 1 : 0; } return this.mode; }
  /** Abanão extra (0..1), por exemplo num choque. */
  shake(k) { this.trauma = Math.min(1, Math.max(this.trauma, k)); }

  reset(state) {
    const f = this.f; for (const k in f) f[k] = 0; this.trauma = 0; this.cut = true; this.ready = !!state; if (!state) return;
    const p = this.track.project(state.pos.x, state.pos.z, -1, _p); this.s = p.s;
    f.yaw = f.head = state.heading; f.sp = clamp(state.speed / 92, 0, 1.06); f.yo = state.pos.y - roadY(this.track, p.s, p.d); f.mix = this.mode === 'longe' ? 1 : 0;
    _e.setFromQuaternion(state.quat, 'YXZ'); f.pitch = _e.x; f.rollC = _e.z; this.last.copy(state.pos);
  }

  update(dt, state, carVisual = null, { lookBack = false } = {}) {
    const f = this.f, T = this.track, cam = this.camera, pos = state.pos; this.cut = false;
    const jump = Math.hypot(pos.x - this.last.x, pos.z - this.last.z);
    if (!this.ready || jump > state.speed * dt * 2.5 + 6) this.reset(state);
    if (lookBack !== this.looking) { this.looking = lookBack; this.cut = true; }
    this.last.copy(pos); this.time += dt;
    const p = T.project(pos.x, pos.z, this.s, _p), s = p.s, d = p.d; this.s = s;
    const t = this.time, v = state.speed;

    // ---- filtros relativos ao carro ----
    const c0 = CHASE.perseguicao, c1 = CHASE.longe, mix = f.mix = damp(f.mix, this.mode === 'longe' ? 1 : 0, 5, dt), m = mix * mix * (3 - 2 * mix);
    const betaT = v > 6 && state.forwardSpeed > 2 ? clamp(Math.atan2(state.lateralSpeed, state.forwardSpeed), -0.6, 0.6) * 0.5 : 0;
    const dHead = wrapAngle(state.heading - f.head), w = lerp(c0.w, c1.w, m), n = Math.min(48, Math.max(1, Math.ceil(dt * 240))), h = dt / n, eW = Math.exp(-w * h);
    if (dt > 0) for (let i = 0; i < n; i++) { // mola crítica com o alvo interpolado: o resultado não depende do ritmo de frames
      f.beta = damp(f.beta, betaT, 5, h);
      const target = f.head + (dHead * (i + 0.5)) / n + f.beta, x = f.yaw - target, c = (f.yawV + w * x) * h; f.yaw = target + (x + c) * eW; f.yawV = (f.yawV - w * c) * eW;
      // cabeça do piloto: massa-mola amortecida
      const gx = clamp(-state.accLat * 0.0105, -0.05, 0.05), gz = clamp(-state.accLong * 0.011, -0.03, 0.05);
      f.hxv += ((gx - f.hx) * 190 - f.hxv * 21) * h; f.hx += f.hxv * h; f.hzv += ((gz - f.hz) * 190 - f.hzv * 21) * h; f.hz += f.hzv * h;
    }
    f.head += dHead; const turns = Math.round(f.head / (2 * Math.PI)) * 2 * Math.PI; f.head -= turns; f.yaw -= turns;
    f.yaw = f.head + clamp(f.yaw - f.head, -0.62, 0.62);
    f.sp = damp(f.sp, clamp(v / 92, 0, 1.06), 3, dt); f.boost = damp(f.boost, state.boosting ? 1 : 0, 3.5, dt); f.acc = damp(f.acc, clamp(state.accLong, -5, 2.2), 3.2, dt);
    f.roll = damp(f.roll, clamp(state.accLat, -5, 5) * 0.0068, 4, dt); f.yo = damp(f.yo, pos.y - roadY(T, s, d), 7, dt);

    // ---- tremor ----
    let kerb = 0, soft = 0; for (let i = 0; i < 4; i++) { const u = state.wheels[i].surface; if (u === SURFACE.KERB) kerb++; else if (u === SURFACE.GRASS || u === SURFACE.GRAVEL) soft++; }
    const vk = clamp(v / 45, 0, 1), want = f.sp * f.sp * f.sp * 0.16 + (kerb * 0.13 + soft * 0.15) * vk + state.bottoming * 0.22 + state.scrape * 0.3;
    f.shake = damp(f.shake, want, want > f.shake ? 16 : 6, dt); this.trauma = Math.max(this.trauma * Math.exp(-3.4 * dt), clamp(state.impact, 0, 1)); f.rough = damp(f.rough, this.trauma, 30, dt);
    const sh = (f.shake + f.rough * f.rough * 2.6) * this.tremor;

    const asp = cam.aspect;
    if (CHASE[this.mode]) {
      const spd = ss(0.04, 1.0, f.sp), dist = lerp(c0.dist, c1.dist, m) + lerp(c0.far, c1.far, m) * spd + clamp(f.acc * 0.16, -0.5, 0.35) + f.boost * 0.35 + (asp < 1.2 ? 0.5 : 0);
      const hgt = lerp(c0.h, c1.h, m) + lerp(c0.hFar, c1.hFar, m) * spd, ahead = lerp(c0.ahead, c1.ahead, m), sg = this.looking ? -1 : 1;
      const yaw = f.yaw, th = T.headingAt(s), rel = yaw - th, sy = Math.sin(yaw), cy = Math.cos(yaw);
      let x = pos.x - sy * dist * sg, z = pos.z - cy * dist * sg;
      // muros: empurra a câmara para dentro sem saltos
      const q = T.project(x, z, s, _p2), side = q.d > 0 ? 1 : -1, lim = T.at(side > 0 ? T.wallL : T.wallR, q.s) - 0.55, over = Math.abs(q.d) - lim;
      const push = state.pit < 2 && over > -0.6 ? softMax(over, 0, 0.6) : 0; /* nas boxes a câmara acompanha o carro para lá do muro */ if (push > 0) { const k = push * side; x -= T.lx[q.i] * k; z -= T.lz[q.i] * k; }
      const cs = Math.cos(rel), sn = Math.sin(rel), gy = roadY(T, s - dist * cs * sg, d - dist * sn * sg) + f.yo;
      const floor = T.groundHeight(x, z, q.s) + 0.55; let y = softMax(gy + hgt + (this.looking ? 0.35 : 0), floor, 0.25);
      const hh = f.head + (yaw - f.head) * 0.35, ax = pos.x + Math.sin(hh) * ahead * sg, az = pos.z + Math.cos(hh) * ahead * sg, r2 = hh - th;
      const ay = roadY(T, s + ahead * Math.cos(r2) * sg, d + ahead * Math.sin(r2) * sg) + f.yo + lerp(c0.aimH, c1.aimH, m) + (asp > REF ? 0.12 : asp < 1.2 ? 0.95 : 0);
      const dx = ax - x, dy = ay - y, dz = az - z, hd = Math.hypot(dx, dz);
      x += cy * wob(t, 0.3, 1.9, 4.2) * 0.02 * sh; z -= sy * wob(t, 0.3, 1.9, 4.2) * 0.02 * sh; y += wob(t, 2.7, 0.4, 5.1) * 0.026 * sh;
      cam.position.set(x, y, z);
      cam.rotation.set(Math.atan2(dy, hd) + wob(t, 1.1, 3.3, 0.2) * 0.0042 * sh, Math.atan2(dx, dz) + Math.PI + wob(t, 5.0, 2.2, 1.4) * 0.003 * sh, f.roll * sg + wob(t, 3.9, 0.8, 2.6) * 0.0045 * sh, 'YXZ');
      this.#lens(fitFov(lerp(c0.fov0, c1.fov0, m) + lerp(c0.fov1 - c0.fov0, c1.fov1 - c1.fov0, m) * spd + f.boost * 3, asp), 0.25);
      return;
    }
    // ---- câmaras montadas no carro: posição e guinada exatas, só cabeça/horizonte filtrados ----
    const M = MOUNT[this.mode], inside = this.mode === 'cockpit'; _e.setFromQuaternion(state.quat, 'YXZ');
    const kH = inside ? 9 : 26; f.pitch = damp(f.pitch, _e.x, kH, dt); f.rollC = damp(f.rollC, _e.z, kH, dt);
    if (this.looking) { _v.set(0, 1.16, -1.75); }
    else { if (!anchorLocal(carVisual, ANCHOR[this.mode], _v)) _v.copy(M.pos); _v.y += M.up; if (inside) { _v.x += f.hx; _v.z += f.hz; _v.y -= Math.abs(f.hz) * 0.25; } }
    _v.x += wob(t, 0.3, 1.9, 4.2) * (inside ? 0.0045 : 0.002) * sh; _v.y += wob(t, 2.7, 0.4, 5.1) * (inside ? 0.007 : 0.003) * sh;
    cam.position.copy(_v.applyQuaternion(state.quat)).add(pos);
    const kA = T.at(T.raceK, s + Math.max(14, v * 0.5)), lookT = inside ? clamp(kA * 13, -0.17, 0.17) + clamp(state.steer, -1, 1) * 0.035 : clamp(kA * 3, -0.04, 0.04); f.look = damp(f.look, lookT, 3.6, dt);
    const g = inside ? 0.0034 : 0.0022, pit = f.pitch + (this.looking ? 0 : M.pitch) + (inside ? f.hz * 0.35 : 0), sg = this.looking ? -1 : 1;
    cam.rotation.set(-pit * sg - (this.looking ? 0.07 : 0) + wob(t, 1.1, 3.3, 0.2) * g * sh, _e.y + (this.looking ? 0 : Math.PI + f.look) + wob(t, 5.0, 2.2, 1.4) * g * 0.6 * sh, -(f.rollC * sg) * (inside ? 0.8 : 1) + (inside ? f.hx * -0.35 : 0) + wob(t, 3.9, 0.8, 2.6) * g * sh, 'YXZ');
    this.#lens(fitFov(lerp(M.fov0, M.fov1, ss(0.1, 1, f.sp)) + f.boost * 2, asp, { max: 84 }), inside ? 0.1 : 0.12);
  }
  #lens(fov, near) { const c = this.camera; c.fov = fov; c.near = near; c.updateProjectionMatrix(); c.updateMatrixWorld(); }
}

/** Aponta a câmara de `from` para `to` (ambos {x,y,z}), com inclinação opcional. */
function aim(cam, x, y, z, tx, ty, tz, roll = 0) { const dx = tx - x, dy = ty - y, dz = tz - z; cam.position.set(x, y, z); cam.rotation.set(Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz) + Math.PI, roll, 'YXZ'); }
const lens = (cam, fov, near = 0.3) => { cam.fov = fov; cam.near = near; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); };

// ------------------------------------------------------------------------------------------------------------------
// Apresentação antes da partida (9,8 s): farol e mar, reta vista do ar, bancada, grelha rente ao chão, atrás do jogador.
export class IntroDirector {
  constructor(track, aspect = REF) {
    this.track = track; this.camera = new PerspectiveCamera(45, aspect, 0.3, 9000); this.camera.rotation.order = 'YXZ'; this.t = 0; this.cut = true; this.caption = ''; this.shot = -1;
    this.duration = 0; this.shots = [getZones(track).points[0] ? [2.5, this.#lighthouse, track.id === 'cabo' ? 'Cabo do Farol' : track.spec.local] : [2.5, this.#curva, track.spec.local], [2.4, this.#aerial, track.name], [1.5, this.#stand, diz('Bancada principal')], [1.5, this.#noses, diz('Grelha de partida')], [1.9, this.#arrive, '']];
    for (const q of this.shots) this.duration += q[0];
    const L = getZones(track).points[0]; if (L) this.L = { x: L.x, z: L.z, y: track.groundHeight(L.x, L.z) };
  }
  reset() { this.t = 0; this.shot = -1; }
  skip() { this.t = this.duration; }
  update(dt, cars) {
    this.t += dt; let t = Math.min(this.t, this.duration - 1e-4), i = 0; while (t >= this.shots[i][0]) t -= this.shots[i++][0];
    this.cut = i !== this.shot; this.shot = i; this.caption = this.shots[i][2]; this.shots[i][1].call(this, clamp(t / this.shots[i][0], 0, 1), cars);
    return this.t >= this.duration;
  }
  #curva(u) { // sem farol: voo baixo sobre a primeira curva
    const T = this.track, c = T.corners[0], e = u * 0.6 + ease(u) * 0.4, a = T.toWorld(c.sApex + lerp(-150, -40, e), c.dir * -lerp(70, 34, e), _w, 0), x = a.x, z = a.z, y = Math.max(a.y, T.groundHeight(x, z)) + lerp(46, 26, e), b = T.toWorld(c.sApex + lerp(10, 40, e), 0, _w, 1); aim(this.camera, x, y, z, b.x, b.y, b.z, 0); lens(this.camera, fitFov(46, this.camera.aspect), 0.12);
  }
  #lighthouse(u) { // drone do lado de terra, com o sol pelas costas: farol em primeiro plano e o mar até ao horizonte
    const L = this.L, T = this.track, e = u * 0.8 + ease(u) * 0.2, an = lerp(3.62, 3.16, e) + (T.paisagem.mar?.ang ?? 0), R = lerp(128, 104, e), x = L.x + Math.cos(an) * R, z = L.z + Math.sin(an) * R, y = softMax(L.y + lerp(26, 37, e), T.groundHeight(x, z) + 17, 4); // acima da crista que tapa o mar
    aim(this.camera, x, y, z, L.x + 12, L.y + lerp(25, 22, e), L.z + lerp(27, 16, e), lerp(-0.03, 0, e)); lens(this.camera, fitFov(lerp(40, 44, e), this.camera.aspect), 1);
  }
  #aerial(u) { // helicóptero a descer sobre a reta, com o mar ao fundo
    const T = this.track, e = u * 0.6 + ease(u) * 0.4, a = T.toWorld(lerp(-560, -235, e), lerp(34, 7, e), _w, 0), x = a.x, z = a.z, y = a.y + lerp(66, 25, e), b = T.toWorld(lerp(-200, 170, e), lerp(4, 0, e), _w, 2);
    aim(this.camera, x, y, z, b.x, b.y, b.z, lerp(0.05, 0, e)); lens(this.camera, fitFov(lerp(40, 50, e), this.camera.aspect), 1);
  }
  #stand(u) { // rente ao público
    const T = this.track, a = T.toWorld(lerp(112, 70, u), -3.2, _w, lerp(1.5, 2.6, u)), x = a.x, y = a.y, z = a.z, b = T.toWorld(lerp(66, 36, u), 27, _w, lerp(7, 8.5, u));
    aim(this.camera, x, y, z, b.x, b.y, b.z, -0.02); lens(this.camera, fitFov(46, this.camera.aspect));
  }
  #noses(u) { // entre as duas filas, a olhar para os bicos
    const T = this.track, e = u * 0.8 + ease(u) * 0.2, a = T.toWorld(lerp(7, -25, e), lerp(-0.7, 0.35, e), _w, lerp(0.42, 0.75, e)), x = a.x, y = a.y, z = a.z, b = T.toWorld(lerp(-16, -62, e), lerp(1.7, -0.5, e), _w, 0.55);
    aim(this.camera, x, y, z, b.x, b.y, b.z, lerp(0.035, 0, e)); lens(this.camera, fitFov(lerp(44, 52, e), this.camera.aspect), 0.12);
  }
  #arrive(u, cars) { // por trás da grelha, rente ao asfalto, até à posição da câmara de perseguição
    const T = this.track, e = 1 - Math.pow(1 - u, 2.6); let n = 0, s = 0, d = 0;
    if (cars) for (const c of cars) if (c.isPlayer) { const p = T.project(c.pos.x, c.pos.z, -1, _p); s += T.deltaS(p.s, 0); d += p.d; n++; }
    if (!n) { const g = T.gridSlot(6); n = 1; s = T.deltaS(g.s, 0); d = g.d; } s /= n; d /= n;
    const back = n > 1 ? 10.5 : 5.4, up = n > 1 ? 2.3 : 1.65, a = T.toWorld(s - lerp(back + 27, back, e), lerp(d * 0.1, d, ss(0.7, 1, e)), _w, 0), x = a.x, z = a.z, y = a.y + lerp(0.38, up, ss(0.25, 1, e)), b = T.toWorld(s + 9, d, _w, 0.62);
    aim(this.camera, x, y, z, b.x, b.y, b.z, lerp(-0.03, 0, e)); lens(this.camera, fitFov(lerp(48, 58, e), this.camera.aspect), 0.25);
  }
}

// ------------------------------------------------------------------------------------------------------------------
// Realização de TV. Câmaras fixas colocadas uma vez a partir da pista; planos escolhidos por um baralho sem repetições seguidas.
const DECK = ['tv', 'tv', 'onboard', 'tv', 'heli', 'tv', 'rasante', 'tv', 'onboard', 'tv', 'rasante', 'tv', 'heli'];
const FENCE = 4.05; // topo da vedação (a ponta inclina-se para a pista)
const placed = new WeakMap(); // a colocação só depende da pista: calcula-se uma vez
/** Postos de comissários e pernas de pórticos (mesmas posições do módulo de estruturas): nada de câmaras encostadas a eles. */
function obstacles(T) {
  const o = [...cenario(T).postos]; for (const c of T.corners) o.push([c.sStart - 75, -c.dir], [c.sEnd + 95, c.dir]);
  for (const q of getZones(T).spans) o.push([q.s, 1], [q.s, -1]); return o;
}
const ZH = { grandstand: 17, pit: 13, screen: 13 };
const ONBOARD = [ // planos montados no carro (espaço do carro): posição, guinada, inclinação, fov
  { id: 'arco', p: new Vector3(0, 1.14, -0.42), yaw: 0, pitch: 0.1, fov: 58 }, { id: 'roda', p: new Vector3(1.0, 1.02, -2.25), yaw: 0.03, pitch: 0.15, fov: 52 },
  { id: 'atras', p: new Vector3(0, 1.2, -1.5), yaw: Math.PI, pitch: 0.06, fov: 52 }, { id: 'bico', p: new Vector3(0, 0.44, 2.6), yaw: 0, pitch: 0.02, fov: 66 }, { id: 'piloto', p: new Vector3(0.05, 0.78, 2.1), yaw: Math.PI, pitch: 0.03, fov: 40 },
];

export class TvDirector {
  constructor(track, aspect = REF, seed = 17) {
    this.track = track; this.camera = new PerspectiveCamera(30, aspect, 0.3, 9000); this.camera.rotation.order = 'YXZ'; this.caption = ''; this.cut = true;
    this.seed = seed; this.deck = 0; this.nOn = 0; this.time = 0; this.shot = { type: '', cam: null, car: -1, t: 0, dur: 0, x: 0, y: 0, z: 0, fov: 30, s: 0, a: 0, side: 1, ox: 0, oz: 0, pass: -1, on: 0, yaw: 0 };
    this.used = []; this.cams = placed.get(track) || []; if (!this.cams.length) { this.#place(); placed.set(track, this.cams); }
  }
  #rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return (this.seed >>> 8) / 16777216; }
  reset() { this.shot.type = ''; }
  /** Força o próximo plano: 'tv' | 'onboard' | 'heli' | 'rasante' (opcional). */
  next(type = null) { this.force = type; this.shot.type = ''; }

  // ---------- colocação ----------
  #blocked(x, y, z, tx, ty, tz) {
    const T = this.track, zs = getZones(T);
    for (let k = 1; k < 16; k++) {
      const u = k / 16, px = x + (tx - x) * u, py = y + (ty - y) * u, pz = z + (tz - z) * u, p = T.project(px, pz, -1, _p), a = Math.abs(p.d), sd = p.d > 0 ? 1 : -1, g = T.groundHeight(px, pz, p.s);
      const wall = T.at(sd > 0 ? T.wallL : T.wallR, p.s); if (py < g + (Math.abs(a - wall) < 0.8 ? 1.25 : 0.12)) return true;
      if (a > wall + 0.3 && py < g + FENCE) return true; // vedação atrás do muro
      if (a > wall + 7 && py < g + 7 && u > 0.12) return true; // pode haver árvores para lá do muro
      for (const q of zs) if (q.side === sd && a > q.d0 && a < q.d1 && T.wrap(p.s - q.s0) <= q.len && py < g + ZH[q.kind]) return true;
    }
    return false;
  }
  /** Câmaras baixas: encostadas ao topo do muro, à frente da rede. Altas (h > 5): grua acima da rede. */
  #add(s, side, h) {
    const T = this.track, gap = h > 5 ? 1.8 : 0.14; s = T.wrap(s); const w = T.at(side > 0 ? T.wallL : T.wallR, s); for (const q of this.obs) if (q[1] === side && Math.abs(T.deltaS(s, q[0])) < 9) return false; if (h > 5 && h - (h - 0.7) * (gap + 0.2) / (gap + w - Math.abs(T.at(T.raceD, s)) - 1) < FENCE) return false;
    const a = T.toWorld(s, side * (T.at(side > 0 ? T.wallL : T.wallR, s) + gap)); if (isReserved(a.x, a.z, Math.min(0.5, gap * 0.5), T)) return false;
    const c = { x: a.x, y: T.groundHeight(a.x, a.z, s) + h, z: a.z, s, side, h, back: 0, fwd: 0, n: this.cams.length };
    const see = (q) => { const b = T.toWorld(s + q, T.at(T.raceD, s + q), _w, 0.7); return Math.hypot(b.x - c.x, b.z - c.z) < 340 && !this.#blocked(c.x, c.y, c.z, b.x, b.y, b.z); };
    if (!see(0)) return false; let q = 0; while (q < 330 && see(-(q + 15))) q += 15; c.back = q; q = 0; while (q < 210 && see(q + 15)) q += 15; c.fwd = q;
    if (c.back + c.fwd < 105 || c.back < 60) return false; this.cams.push(c); return true;
  }
  #place() {
    const T = this.track, LOW = [1.7, 2.3, 1.55, 2.0], HIGH = [7.5, 6.2, 10, 8.5, 12]; let nl = 0, nh = 0; this.obs = obstacles(T);
    T.corners.forEach((c, i) => { // exterior: uma rente ao muro e uma grua, à saída, no ápice ou à entrada
      const out = -c.dir, len = T.wrap(c.sEnd - c.sStart), spots = [[len * 0.62, out], [len * 0.3, out], [len + 30, out], [-25, out], [len + 60, out], [-60, out], [len * 0.5, -out]]; if (i % 2) spots.unshift([len + 18, out]);
      for (const [ds, sd] of spots) if (this.#add(c.sStart + ds, sd, LOW[nl % 4])) { nl++; break; }
      for (const [ds, sd] of [...spots].reverse()) if (this.#add(c.sStart + ds, sd, HIGH[nh % 5])) { nh++; break; }
    });
    T.straights.forEach((st, i) => { const m = Math.floor(st.length / 230); for (let k = 1; k <= m; k++) { const s = st.sStart + (st.length * k) / (m + 1), sd = (i + k) % 2 ? 1 : -1, hi = (i + k) % 3 === 0; for (const [ds, q] of [[0, sd], [0, -sd], [35, sd], [35, -sd], [-35, sd], [-35, -sd]]) if (this.#add(s + ds, q, hi ? HIGH[nh % 5] : LOW[nl % 4])) { hi ? nh++ : nl++; break; } } });
    this.cams.sort((a, b) => a.s - b.s); this.cams.forEach((c, i) => { c.n = i; });
  }

  // ---------- escolha ----------
  #pickCar(cars, focus) {
    if (focus !== undefined && focus !== null && focus >= 0) { for (const c of cars) if (c.id === focus) return c; }
    let best = cars[0], bs = -1e9;
    for (const c of cars) {
      let near = 1e9; for (const o of cars) if (o !== c) near = Math.min(near, Math.abs(o.progress - c.progress), Math.hypot(o.pos.x - c.pos.x, o.pos.z - c.pos.z));
      let slip = 0; for (let i = 0; i < 4; i++) slip = Math.max(slip, c.wheels[i].slip);
      const q = 2.2 * Math.exp(-near / 14) + c.impact * 3 + slip * 0.7 + (c.isPlayer ? 0.7 : 0) + (11 - c.position) * 0.07 - (c.finished || c.retired ? 1.2 : 0) - (c.id === this.shot.car ? 0.5 : 0) + this.#rnd() * 0.35;
      if (q > bs) { bs = q; best = c; }
    }
    return best;
  }
  #start(cars, focus) {
    const S = this.shot, T = this.track, c = this.#pickCar(cars, focus), prev = S.car; S.car = c.id; S.t = 0; S.pass = -1; S.on = 0; S.side = this.#rnd() < 0.5 ? 1 : -1; S.a = this.#rnd() * 6.28; this.cut = true;
    const p = T.project(c.pos.x, c.pos.z, -1, _p); S.s = p.s; const v = Math.max(c.speed, 4);
    let type = this.force || DECK[this.deck++ % DECK.length]; this.force = null;
    if (v < 12 && type !== 'tv') type = 'heli';
    if (type === 'rasante') { // encostada ao asfalto, do lado oposto à trajetória, 1,7 s à frente do carro
      const s = p.s + clamp(v * 1.7, 45, 150), rd = T.at(T.raceD, s), sd = rd > 0 ? -1 : 1, i = T.index(s), d = sd * (T.halfWidth[i] + Math.max(sd > 0 ? T.kerbL[i] : T.kerbR[i], 0.2) + 0.45), a = T.toWorld(s, d, _w, 0.34);
      S.x = a.x; S.y = a.y; S.z = a.z; S.cam = null; S.dur = 6; S.camS = T.wrap(s);
    } else if (type === 'tv') {
      let best = null, bs = -1e9;
      for (const k of this.cams) { const q = T.deltaS(k.s, p.s); if (q > k.back || q < -k.fwd * 0.3) continue; const time = (q + Math.min(k.fwd, 70)) / v; if (time < 2.4 && v > 12) continue;
        const sc = -Math.abs(time - 5.2) * 0.35 + this.#rnd() * 0.8 - (this.used.includes(k.n) ? 1.5 : 0); if (sc > bs) { bs = sc; best = k; } }
      if (best) { S.cam = best; S.x = best.x; S.y = best.y; S.z = best.z; S.camS = best.s; S.dur = 9; this.used.push(best.n); if (this.used.length > 6) this.used.shift(); } else type = this.#rnd() < 0.55 ? 'heli' : 'onboard';
    }
    if (type === 'onboard') { S.on = this.nOn++ % ONBOARD.length; if (ONBOARD[S.on].id === 'atras' && !(c.gapBehind > 0 && c.gapBehind < 1.6)) S.on = 0; S.dur = 4.2 + this.#rnd() * 1.6; }
    if (type === 'heli') S.dur = 5 + this.#rnd() * 2;
    S.type = type; S.yaw = c.heading; S.px = c.heading; S.fov = 0; this.name = c.name || TEAMS[c.teamIndex]?.driver || ''; if (prev !== c.id) this.dead = 0;
  }
  #place_name(s) {
    const T = this.track, k = T.cornerAt(s); if (k) return diz`Curva ${k}, ${T.corners[k - 1].name}`; if (Math.abs(T.deltaS(s, 0)) < 560) return diz('Reta da meta');
    let b = T.corners[0], bd = 1e9; for (const c of T.corners) { const q = T.wrap(c.sStart - s); if (q < bd) { bd = q; b = c; } } return diz`Reta para a curva ${b.number}, ${b.name}`;
  }

  update(dt, cars, focusId, visuals = null) {
    if (!cars || !cars.length) return; const S = this.shot, T = this.track, cam = this.camera; this.cut = false; this.time += dt; S.t += dt;
    let c = null; for (const q of cars) if (q.id === S.car) c = q;
    const locked = focusId !== undefined && focusId !== null && focusId >= 0;
    if (!S.type || !c || (locked && S.car !== focusId)) { this.#start(cars, focusId); c = null; }
    else {
      const p = T.project(c.pos.x, c.pos.z, S.s, _p); let end = S.t > S.dur;
      if (S.type === 'tv' || S.type === 'rasante') { const past = T.deltaS(p.s, S.camS), lim = S.type === 'tv' ? Math.min(S.cam.fwd, Math.max(28, c.speed * 1.25)) : Math.max(14, c.speed * 0.7); if (past > lim || past < -345) end = true; if (c.speed < 5 && S.t < S.dur) end = false; }
      if (Math.hypot(c.pos.x - S.lx, c.pos.z - S.lz) > c.speed * dt * 3 + 12) { end = true; S.t = 99; } // salto na repetição: corta já
      if (end && S.t > 2.4) { this.#start(cars, focusId); c = null; }
    }
    if (!c) for (const q of cars) if (q.id === S.car) c = q;
    const p = T.project(c.pos.x, c.pos.z, S.s, _p); S.s = p.s; S.lx = c.pos.x; S.lz = c.pos.z; const place = this.#place_name(p.s); if (place !== this.placeName || this.name !== this.capName) { this.placeName = place; this.capName = this.name; this.caption = this.name ? `${this.name} · ${place}` : place; }
    const asp = cam.aspect, t = this.time, pos = c.pos;

    if (S.type === 'tv' || S.type === 'rasante') {
      // o operador segue um ponto preso ao carro; a imperfeição é uma deriva lenta (em metros junto ao carro), nunca ruído por frame
      const low = S.type === 'rasante', sp = Math.max(c.speed, 0.1), late = 0.075 * Math.exp(-S.t * 1.1), amp = low ? 0.14 : 0.3;
      const ax = pos.x + c.vel.x * late + drift(t, 1.2) * amp, ay = pos.y + 0.5 + drift(t, 4.4) * amp * 0.35, az = pos.z + c.vel.z * late + drift(t, 2.9) * amp;
      const look = low ? 0.12 : 0.4, dist = Math.hypot(pos.x + c.vel.x * look - S.x, pos.y - S.y, pos.z + c.vel.z * look - S.z), now = Math.hypot(pos.x - S.x, pos.y - S.y, pos.z - S.z), D = Math.max(low ? 4 : 9, Math.max(dist, now * 0.8));
      const frame = low ? 6.2 : lerp(4.6, 8.5, ss(30, 240, D)), want = clamp((2 * Math.atan(frame / 2 / D)) / RAD, 1.9, low ? 58 : 44), lw = Math.log(want);
      S.fov = S.fov ? damp(S.fov, lw, sp > 20 ? 2.4 : 1.2, dt) : lw + 0.12;
      aim(cam, S.x, S.y, S.z, ax, ay, az); const f = Math.exp(S.fov); cam.rotation.z = drift(t, 7.7) * 0.004; lens(cam, fitFov(f, asp, { wide: 0.5, tall: 0.6 }), low ? 0.12 : 0.5); return;
    }
    if (S.type === 'heli') { // preso ao carro com órbita lenta: posição relativa sempre suave
      const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n, dH = wrapAngle(c.heading - S.px); for (let i = 0; i < n; i++) S.yaw = damp(S.yaw, S.px + (dH * (i + 0.5)) / n, 0.8, h); S.px += dH;
      const a = S.yaw + Math.PI + S.side * (0.55 + S.t * 0.085), R = 46 + drift(t, S.a) * 3, x = pos.x + Math.sin(a) * R, z = pos.z + Math.cos(a) * R, y = softMax(pos.y + 33 + drift(t, S.a + 2) * 2, T.groundHeight(x, z) + 16, 4);
      const k = 5 + c.speed * 0.045; aim(cam, x, y, z, pos.x + Math.sin(S.yaw) * k + drift(t, 0.4) * 0.5, pos.y + 0.4, pos.z + Math.cos(S.yaw) * k + drift(t, 3.1) * 0.5, S.side * 0.03); lens(cam, fitFov(23 + ease(S.t / S.dur) * -5, asp, { wide: 0.5, tall: 0.6 }), 1); return;
    }
    const O = ONBOARD[S.on]; _v.copy(O.p); if (O.id === 'arco' && visuals) anchorLocal(visuals[c.id], 'tcam', _v); if (O.id === 'bico' && visuals) anchorLocal(visuals[c.id], 'nose', _v);
    const sh = 0.25 + ss(20, 90, c.speed) * 0.35 + c.impact; _v.y += wob(t, 2.7, 0.4, 5.1) * 0.003 * sh; if (O.id === 'roda') _v.x *= S.side;
    cam.position.copy(_v.applyQuaternion(c.quat)).add(pos); _e.setFromQuaternion(c.quat, 'YXZ'); const back = Math.abs(O.yaw) > 1 ? -1 : 1;
    cam.rotation.set(-_e.x * back - O.pitch + wob(t, 1.1, 3.3, 0.2) * 0.002 * sh, _e.y + Math.PI + O.yaw * (O.id === 'roda' ? S.side : 1), -_e.z * back + wob(t, 3.9, 0.8, 2.6) * 0.0018 * sh, 'YXZ'); lens(cam, fitFov(O.fov, asp), 0.1);
  }
}
