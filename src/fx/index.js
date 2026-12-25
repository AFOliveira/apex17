// Efeitos de corrida: marcas no chão, fumo, poeira, faíscas, detritos, vórtices, sombra de contacto e confetes.
// Lê CarState[] e eventos da simulação; nunca escreve neles. Pools fixos, sem alocações por frame, no máximo 8 draw calls por vista.
import * as THREE from 'three';
import { CAR, TEAMS } from '../core/config.js';
import { SURFACE } from '../core/track.js';
import { por } from '../render/nivel.js';
import { BROKEN, PIT } from '../core/carState.js';
import { Smoke, Sparks, Debris, Marks, ContactShadows, Vortices } from './particles.js';
import { TvDirector } from './cameras.js';

export { CameraRig, IntroDirector, TvDirector, CAMERA_MODES, CAMERA_LABELS, fitFov } from './cameras.js';

const MAX = 12, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const POOL = { alta: { smoke: 2600, sparks: 1600, debris: 520, confetti: 900, marks: 5200 }, media: { smoke: 1700, sparks: 1000, debris: 340, confetti: 600, marks: 3800 }, baixa: { smoke: 900, sparks: 600, debris: 180, confetti: 350, marks: 2400 }, movel: { smoke: 420, sparks: 260, debris: 90, confetti: 180, marks: 1200 } };
const TINT = { smoke: [0.86, 0.87, 0.9], gravel: [0.60, 0.49, 0.345], grass: [0.43, 0.38, 0.245], dust: [0.6, 0.55, 0.47], heat: [0.5, 0.5, 0.52] };
const CONFETTI = ['#ffc800', '#ff3f8e', '#12c9bd', '#2ea8ff', '#ffffff', '#ff6200', '#c9f24b', '#c40d1e'].map(lin);

export function createEffects({ scene, renderer, track, lighting, quality = 'alta' }) {
  const Q = por(POOL, quality), rateQ = por({ alta: 1, media: 0.75, baixa: 0.5, movel: 0.3 }, quality);
  // luz para os transparentes: mesma radiância que um difuso branco receberia na cena
  const sunK = lighting.sunIntensity / Math.PI, env = lighting.envIntensity, up = clamp(lighting.sunDir.y * 1.3 + 0.25, 0.3, 1);
  const light = {
    sunDir: lighting.sunDir, sun: lighting.sunColor.clone().multiplyScalar(sunK * 0.95), amb: lighting.hazeColor.clone().multiplyScalar(0.85 * env), ground: lighting.sunColor.clone().multiplyScalar(0.13 * sunK * up).add(lighting.hazeColor.clone().multiplyScalar(0.3 * env)),
    vapour: lighting.sunColor.clone().multiplyScalar(sunK * 0.55).add(lighting.hazeColor.clone().multiplyScalar(0.6 * env)),
  };
  const group = new THREE.Group(); group.name = 'efeitos'; scene.add(group);
  new TvDirector(track); // coloca já as câmaras de televisão deste circuito (20 a 50 ms): senão a conta era feita no fim da corrida
  const smoke = new Smoke(Q.smoke, light, quality === 'movel' ? 192 : 384), sparks = new Sparks(Q.sparks), debris = new Debris(Q.debris), confetti = new Debris(Q.confetti, { confetti: true }), marks = new Marks(Q.marks), shadows = new ContactShadows(MAX), vort = new Vortices(MAX * 2, light);
  group.add(shadows.mesh, marks.mesh, smoke.mesh, sparks.mesh, debris.mesh, confetti.mesh, vort.mesh);

  // gerador próprio (semente fixa): os efeitos nunca mexem no estado da simulação
  let seed = 9127; const rnd = () => { seed = (seed * 1664525 + 1013904223) | 0; return (seed >>> 0) / 4294967296; }, rs = () => rnd() * 2 - 1;
  let now = 0, party = 0, partyS = 0, partyD = 0;
  const wheel = () => ({ x: 0, y: 0, z: 0, ok: false, edge: new Float32Array(6), marking: 0, a: 0, acc: 0, dust: 0, mx: 0, mz: 0 });
  const mem = Array.from({ length: MAX }, () => ({ s: 0, ok: false, w: [wheel(), wheel(), wheel(), wheel()], impact: 0, evT: -9, sp: 0, sc: 0, heat: 0, trail: 0, tipK: 0, x: 0, y: 0, z: 0, wall: 0, wallT: -9 }));

  const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3(), _l = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _cur = new Float32Array(6), _p = {}, _tip = new THREE.Vector3();
  const camDist = (x, y, z, cams) => { if (!cams || !cams.length) return 20; let b = 1e9; for (let i = 0; i < cams.length; i++) { const c = cams[i].position; b = Math.min(b, (c.x - x) ** 2 + (c.y - y) ** 2 + (c.z - z) ** 2); } return Math.sqrt(b); };

  function burstSparks(x, y, z, vx, vy, vz, n, spread, bright, ground) {
    for (let i = 0; i < n; i++) { const k = 0.35 + rnd() * 0.65; sparks.spawn(now - rnd() * 0.016, x + rs() * 0.12, Math.max(y + rs() * 0.05, ground + 0.01), z + rs() * 0.12, vx * k + rs() * spread, vy + rnd() * spread * 0.75, vz * k + rs() * spread, 0.22 + rnd() * rnd() * 0.95, ground, 0.0025 + rnd() * rnd() * 0.0055, bright * (0.5 + rnd()), 0.7 + rnd() * 1.2); }
  }
  function carbon(x, y, z, vx, vy, vz, n, ground, team) {
    const col = lin(TEAMS[team]?.primary || '#333333');
    for (let i = 0; i < n; i++) { const paint = rnd() < 0.3, s = 0.018 + rnd() * rnd() * 0.11, c = paint ? col : [0.018, 0.019, 0.021]; debris.spawn(now, x + rs() * 0.3, y + rnd() * 0.35, z + rs() * 0.3, vx * (0.4 + rnd() * 0.55) + rs() * 5, vy + 1.5 + rnd() * 5.5, vz * (0.4 + rnd() * 0.55) + rs() * 5, 5 + rnd() * 5, s * (0.6 + rnd()), 0.004 + rnd() * 0.004, s * (0.8 + rnd() * 1.6), rnd(), c[0], c[1], c[2], ground, 0.9 + rnd() * 0.8, 14 + rnd() * 26, 0.3, paint ? 0.7 : 0.9); }
  }
  function puff(x, y, z, vx, vy, vz, n, tint, a, s0, s1, life, ground) { for (let i = 0; i < n; i++) smoke.spawn(now - rnd() * 0.03, x + rs() * 0.4, y + rnd() * 0.3, z + rs() * 0.4, vx * (0.2 + rnd() * 0.5) + rs() * 2.2, vy + rnd() * 1.6, vz * (0.2 + rnd() * 0.5) + rs() * 2.2, life * (0.7 + rnd() * 0.6), s0 * (0.7 + rnd() * 0.6), s1 * (0.7 + rnd() * 0.6), rnd(), tint[0], tint[1], tint[2], a * (0.6 + rnd() * 0.7), ground, 1.8, 0.25, 1); }

  const FOGO = [7.5, 2.1, 0.22], FUMO = [0.055, 0.055, 0.06], CINZA = [0.3, 0.3, 0.31];
  /** Placas grandes de carroçaria, na cor da equipa. */
  function paineis(x, y, z, vx, vz, n, ground, team, k = 1) { const T = TEAMS[team], cs = [lin(T?.primary || '#333'), lin(T?.secondary || '#888'), [0.02, 0.021, 0.024]]; for (let i = 0; i < n; i++) { const c = cs[(rnd() * 3) | 0], s = (0.1 + rnd() * 0.26) * k; debris.spawn(now, x + rs() * 0.5, y + rnd() * 0.4, z + rs() * 0.5, vx * (0.3 + rnd() * 0.6) + rs() * 6, 2.5 + rnd() * 6.5, vz * (0.3 + rnd() * 0.6) + rs() * 6, 9 + rnd() * 6, s, 0.008 + rnd() * 0.012, s * (0.5 + rnd()), rnd(), c[0], c[1], c[2], ground, 0.7 + rnd() * 0.6, 8 + rnd() * 16, 0.32, 0.6); } }
  /** Pedaços de borracha. */
  function borracha(x, y, z, vx, vz, n, ground) { for (let i = 0; i < n; i++) { const s = 0.03 + rnd() * 0.09; debris.spawn(now, x + rs() * 0.2, y + rnd() * 0.2, z + rs() * 0.2, vx * (0.3 + rnd() * 0.6) + rs() * 4.5, 1.5 + rnd() * 5, vz * (0.3 + rnd() * 0.6) + rs() * 4.5, 6 + rnd() * 5, s * 2, 0.012, s, rnd(), 0.012, 0.012, 0.013, ground, 1, 12 + rnd() * 20, 0.35, 0); } }
  /** Avarias à vista: roda a arrastar no aro, motor a fumar, carro a arder. */
  function avarias(c, M, dt, lod) {
    if (dt <= 0 || lod > 2) return; const v = c.speed, gy = c.pos.y, q = lod ? 0.5 : 1;
    for (let i = 0; i < 4; i++) { if (!(c.broken & ((BROKEN.FLAT | BROKEN.WHEEL) << i))) continue; const w = c.wheels[i].pos; if (v < 4) continue; const k = ss(4, 40, v) * rateQ * q; M.sc += dt * 170 * k; const n = Math.min(40, Math.floor(M.sc)); M.sc -= n;
      if (n) burstSparks(w.x, gy + 0.05, w.z, c.vel.x * 0.75, 0.5, c.vel.z * 0.75, n, 1.6, 12, gy); if (rnd() < dt * 9 * k) borracha(w.x, gy + 0.15, w.z, c.vel.x, c.vel.z, 1, gy); if (rnd() < dt * 26 * k) puff(w.x, gy + 0.15, w.z, c.vel.x, 0.2, c.vel.z, 1, CINZA, 0.22, 0.4, 2.2, 1.3, gy); }
    const ex = c.pos.x - _f.x * 1.3, ez = c.pos.z - _f.z * 1.3, ey = gy + 0.55;
    if (c.broken & BROKEN.WRECK) { M.fogo = (M.fogo || 0) + dt * (c.wreckT > 18 ? 34 : 9) * rateQ * q; /* a arder; depois só um resto de fumo */ const n = Math.floor(M.fogo); M.fogo -= n; for (let i = 0; i < n; i++) { smoke.spawn(now - rnd() * dt, ex + rs() * 0.55, ey + rnd() * 0.25, ez + rs() * 0.55, c.vel.x * 0.5 + rs() * 0.7, 1.4 + rnd() * 2.2, c.vel.z * 0.5 + rs() * 0.7, 0.35 + rnd() * 0.45, 0.35 + rnd() * 0.3, 0.9 + rnd() * 0.7, rnd(), FOGO[0], FOGO[1] * (0.6 + rnd() * 0.9), FOGO[2], 0.5, gy, 1.2, 1.4, 1); if (rnd() < 0.45) smoke.spawn(now, ex + rs() * 0.5, ey + 0.6, ez + rs() * 0.5, c.vel.x * 0.3 + rs(), 2.4 + rnd() * 1.8, c.vel.z * 0.3 + rs(), 2.4 + rnd() * 2, 0.8, 4.2 + rnd() * 2.4, rnd(), FUMO[0], FUMO[1], FUMO[2], 0.5, gy, 0.6, 1.1, 1); } }
    else if (c.damage > 0.45 && rnd() < dt * 22 * (c.damage - 0.3) * rateQ * q) puff(ex, ey, ez, c.vel.x, 0.8, c.vel.z, 1, CINZA, 0.3, 0.4, 2.8, 1.7, gy);
  }

  function onEvent(e, cars) {
    if (e.type === 'puncture' || e.type === 'wing' || e.type === 'wreck') {
      const c = byId(cars, e.car); if (!c) return; const g = track.groundHeight(e.x, e.z, c.s), vx = c.vel.x, vz = c.vel.z, y = Math.max(e.y, g + 0.15);
      if (e.type === 'puncture') { borracha(e.x, y, e.z, vx, vz, Math.round(26 * rateQ), g); puff(e.x, y, e.z, vx, 0.6, vz, Math.round(14 * rateQ), CINZA, 0.34, 0.5, 3, 1.2, g); burstSparks(e.x, y, e.z, vx * 0.7, 0.6, vz * 0.7, Math.round(40 * rateQ), 3, 12, g); }
      else if (e.type === 'wing') { paineis(e.x, y, e.z, vx * 0.7, vz * 0.7, 7, g, c.teamIndex); carbon(e.x, y, e.z, vx * 0.6, 0, vz * 0.6, Math.round(34 * rateQ), g, c.teamIndex); burstSparks(e.x, y, e.z, vx * 0.7, 0.8, vz * 0.7, Math.round(60 * rateQ), 4, 13, g); }
      else {
        paineis(e.x, y, e.z, vx * 0.6, vz * 0.6, Math.round(22 * rateQ), g, c.teamIndex, 1.25); carbon(e.x, y, e.z, vx * 0.6, 1, vz * 0.6, Math.round(80 * rateQ), g, c.teamIndex); borracha(e.x, y, e.z, vx, vz, 14, g); burstSparks(e.x, y, e.z, vx * 0.5, 2.5, vz * 0.5, Math.round(190 * rateQ), 9, 16, g);
        for (let i = 0, n = Math.round(46 * rateQ); i < n; i++) smoke.spawn(now - rnd() * 0.03, e.x + rs() * 0.8, y + rnd() * 0.6, e.z + rs() * 0.8, vx * 0.35 + rs() * 6, 1 + rnd() * 5.5, vz * 0.35 + rs() * 6, 0.3 + rnd() * 0.55, 0.6 + rnd() * 0.5, 2 + rnd() * 2.2, rnd(), FOGO[0] * (0.8 + rnd() * 0.6), FOGO[1] * (0.6 + rnd()), FOGO[2], 0.55, g, 2.6, 1.2, 1);
        puff(e.x, y + 0.5, e.z, vx * 0.6, 2.2, vz * 0.6, Math.round(24 * rateQ), FUMO, 0.55, 1, 6.5, 2.6, g);
      }
      mem[e.car % MAX].evT = now; return;
    }
    if (e.type === 'wall' || e.type === 'collision') {
      const id = e.type === 'wall' ? e.car : e.a, c = byId(cars, id); if (!c) return; const k = clamp(e.intensity ?? 0.5, 0, 1), g = track.groundHeight(e.x, e.z, c.s), y = Math.max(e.y ?? g + 0.35, g + 0.12), t = clamp((k - 0.12) / 0.88, 0, 1), nx = (e.nx || 0) * 3 * k, nz = (e.nz || 0) * 3 * k;
      mem[id % MAX].evT = now; if (e.b !== undefined && e.b >= 0) mem[e.b % MAX].evT = now; if (e.type === 'wall') { mem[id % MAX].wall = Math.sign(c.d) || 1; mem[id % MAX].wallT = now; }
      burstSparks(e.x, y, e.z, c.vel.x * 0.75 + nx, 0.6, c.vel.z * 0.75 + nz, Math.round(10 + t * 90 * rateQ), 2.5 + 4 * k, 13, g);
      if (k > 0.28) { carbon(e.x, y, e.z, c.vel.x * 0.7 + nx, 0, c.vel.z * 0.7 + nz, Math.round((k - 0.2) * 46 * rateQ), g, c.teamIndex); puff(e.x, y, e.z, c.vel.x * 0.5 + nx, 0.3, c.vel.z * 0.5 + nz, Math.round(4 + k * 9), TINT.dust, 0.26 * k, 0.4, 2.6, 1.3, g); }
    } else if (e.type === 'finish' && (e.position === 1 || e.position === undefined)) { const c = byId(cars, e.car); party = 7; partyS = 12; partyD = c ? c.d : 0; }
  }
  const byId = (cars, id) => { for (let i = 0; i < cars.length; i++) if (cars[i].id === id) return cars[i]; return null; };

  function wheels(c, M, dt, lod, dist) {
    const v = c.speed, dirx = v > 0.5 ? c.vel.x / v : _f.x, dirz = v > 0.5 ? c.vel.z / v : _f.z, vk = ss(0.5, 6, v);
    for (let i = 0; i < 4; i++) {
      const w = c.wheels[i], W = M.w[i], R = CAR.wheels[i], sf = w.surface, soft = sf === SURFACE.GRASS || sf === SURFACE.GRAVEL, x = w.pos.x, y = w.pos.y, z = w.pos.z;
      if (!W.ok) { W.x = x; W.y = y; W.z = z; W.ok = true; W.marking = 0; continue; }
      const dx = x - W.x, dz = z - W.z, step = Math.hypot(dx, dz); if (step > v * dt * 3 + 3) { W.x = x; W.y = y; W.z = z; W.marking = 0; continue; }
      const slip = w.contact === false ? 0 : clamp(w.slip, 0, 1), spinning = Math.abs(w.omega) * R.r > v + 3;

      // ---- marcas ----
      let a = 0, kind = 0; if (soft) { kind = sf === SURFACE.GRAVEL ? 2 : 1; a = w.contact === false ? 0 : vk * (0.55 + 0.4 * slip); } else a = ss(0.3, 0.95, slip) * 0.88 * (sf === SURFACE.KERB ? 0.6 : 1);
      if (a > 0.03 && lod < 3) {
        const min = soft ? 0.7 : 0.3; const mx = x - W.mx, mz = z - W.mz, ml = Math.hypot(mx, mz);
        if (!W.marking || W.marking !== kind + 1 || ml > min) {
          const l = W.marking ? ml || 1 : 1, tx = W.marking ? mx / l : dirx, tz = W.marking ? mz / l : dirz, cr = Math.abs(tx * _f.x + tz * _f.z), hw = (R.w * 0.46 * cr + 0.12 * Math.sqrt(Math.max(0, 1 - cr * cr))) * (soft ? 1.15 : 1); // largura do contacto visto na direção do movimento
          const lx = tz * hw, lz = -tx * hw, up = soft ? 0.03 : 0.012, box = c.pit > PIT.ASKED; _cur[0] = x + lx; _cur[2] = z + lz; _cur[3] = x - lx; _cur[5] = z - lz; _cur[1] = (box ? y : track.groundHeight(_cur[0], _cur[2], c.s)) + up; _cur[4] = (box ? y : track.groundHeight(_cur[3], _cur[5], c.s)) + up; // nas boxes o pavimento está acima do terreno
          if (W.marking === kind + 1) marks.add(now, W.edge, _cur, W.a, a, kind); W.edge.set(_cur); W.a = W.marking ? a : 0; W.marking = kind + 1; W.mx = x; W.mz = z;
        }
      } else if (W.marking) W.marking = 0;

      // ---- fumo e poeira: por metro percorrido (contínuo a qualquer velocidade), mais um mínimo por segundo quando patina parado ----
      if (lod < 3 && dt > 0) {
        const lk = lod === 0 ? 1 : lod === 1 ? 0.55 : 0.28, big = lod === 0 ? 1 : lod === 1 ? 1.25 : 1.7;
        if (!soft && slip > 0.42) {
          const k = ss(0.42, 1, slip), gust = 0.55 + 0.85 * Math.abs(Math.sin(now * 9.7 + i * 2.1) * Math.sin(now * 4.3 + i * 0.7 + c.id)), rate = (step * 1.15 + dt * (spinning || v > 8 ? 46 : 14) * (0.4 + 0.6 * k)) * lk * rateQ * (0.4 + 0.6 * k); W.acc += rate; const n = Math.floor(W.acc); W.acc -= n;
          for (let q = 0; q < n; q++) {
            const u = (q + rnd()) / n, bx = x - dx * u, by = y - (y - W.y) * u, bz = z - dz * u, kick = spinning ? -2.5 - 3 * rnd() : 0;
            smoke.spawn(now - dt * u, bx - _f.x * 0.22 + rs() * 0.1, by + 0.1 + rnd() * 0.12, bz - _f.z * 0.22 + rs() * 0.1, c.vel.x * (0.22 + rnd() * 0.2) + _f.x * kick + rs() * 0.9 + _l.x * (i % 2 ? -1 : 1) * rnd() * 1.4, 0.5 + rnd() * 1.1, c.vel.z * (0.22 + rnd() * 0.2) + _f.z * kick + rs() * 0.9 + _l.z * (i % 2 ? -1 : 1) * rnd() * 1.4,
              (1.2 + rnd() * 1.9) * (0.7 + 0.6 * k), (0.32 + rnd() * 0.4) * big, (1.7 + rnd() * rnd() * 4.6) * big * (0.75 + 0.45 * k) * (0.7 + 0.35 * gust), rnd(), TINT.smoke[0], TINT.smoke[1], TINT.smoke[2], gust * (0.09 + 0.22 * k) * (0.45 + rnd() * 0.95) * (0.7 + 0.45 * ss(8, 45, v)), by - 0.02, 2.4, 0.42, 1);
          }
        } else if (soft && v > 4) {
          const gr = sf === SURFACE.GRAVEL, k = ss(4, 38, v) * (0.55 + 0.45 * slip); W.dust += (step * (gr ? 0.95 : 0.45) + dt * 6) * lk * rateQ * (0.35 + 0.65 * k); const n = Math.floor(W.dust); W.dust -= n; const T = gr ? TINT.gravel : TINT.grass;
          for (let q = 0; q < n; q++) {
            const u = (q + rnd()) / n, bx = x - dx * u, by = y - (y - W.y) * u, bz = z - dz * u;
            smoke.spawn(now - dt * u, bx + rs() * 0.15, by + 0.12, bz + rs() * 0.15, c.vel.x * (0.25 + rnd() * 0.3) + rs() * 1.6, 0.8 + rnd() * 2.4 * k, c.vel.z * (0.25 + rnd() * 0.3) + rs() * 1.6, (gr ? 1.5 : 1) + rnd() * (gr ? 2.1 : 1.1), 0.75 * big, (gr ? 4.2 : 2.6) * (0.7 + rnd() * 0.6) * big, rnd(), T[0] * (0.92 + rnd() * 0.16), T[1] * (0.92 + rnd() * 0.16), T[2], (gr ? 0.5 : 0.24) * (0.45 + 0.55 * k), by - 0.02, 1.9, 0.16, 1);
            if (lod < 2) { const m = gr ? 2 : 1; for (let e = 0; e < m; e++) { const s = gr ? 0.008 + rnd() * rnd() * 0.022 : 0.012 + rnd() * 0.02, g = gr ? 0.34 + rnd() * 0.3 : 0, kk = 0.15 + rnd() * 0.75; debris.spawn(now - dt * u, bx, by + 0.05, bz, c.vel.x * kk + rs() * 2.6 * (1 + k), 1 + rnd() * 5 * k, c.vel.z * kk + rs() * 2.6 * (1 + k), 0.9 + rnd() * 1.6, gr ? s : s * 0.22, gr ? s * 0.7 : s * 2.4, gr ? s * 1.2 : s * 0.5, rnd(), gr ? g : 0.1 + rnd() * 0.1, gr ? g * 0.86 : 0.17 + rnd() * 0.12, gr ? g * 0.68 : 0.05, by - 0.01, 0.35, 10 + rnd() * 22, gr ? 0.38 : 0.1, 0); } }
          }
        }
      }
      W.x = x; W.y = y; W.z = z;
    }
  }

  function body(c, M, dt, lod) {
    const v = c.speed, gy = c.pos.y;
    // fundo a bater no asfalto: leque de faíscas de titânio que sai por baixo do difusor
    if (c.bottoming > 0.05 && v > 18 && lod < 3) {
      M.sp += dt * 900 * c.bottoming * rateQ * (lod ? 0.5 : 1); const n = Math.min(80, Math.floor(M.sp)); M.sp -= Math.floor(M.sp);
      for (let i = 0; i < n; i++) { const u = rnd() * dt, sd = rnd() < 0.5 ? 0.24 : -0.24, zz = -0.7 - rnd() * 0.9, k = 0.5 + rnd() * 0.42; sparks.spawn(now - u, c.pos.x + _l.x * (sd + rs() * 0.06) + _f.x * zz - c.vel.x * u, gy + 0.02, c.pos.z + _l.z * (sd + rs() * 0.06) + _f.z * zz - c.vel.z * u, c.vel.x * k + _l.x * rs() * 3.4, 0.3 + rnd() * rnd() * 5.2, c.vel.z * k + _l.z * rs() * 3.4, 0.25 + rnd() * rnd() * 1.0, gy, 0.0025 + rnd() * rnd() * 0.0055, 15 * (0.3 + 1.3 * rnd() * rnd() + 0.3 * rnd()), 0.9 + rnd()); }
    } else M.sp = 0;
    // raspar no muro
    if (c.scrape > 0.04 && lod < 3) {
      const sd = now - M.wallT < 1.5 ? M.wall : Math.sign(c.d) || 1; M.sc += dt * 600 * c.scrape * rateQ * ss(2, 20, v) * (lod ? 0.5 : 1); const n = Math.min(64, Math.floor(M.sc)); M.sc -= Math.floor(M.sc);
      for (let i = 0; i < n; i++) { const u = rnd() * dt, r = rnd(), zz = r < 0.4 ? 1.8 + rs() * 0.3 : r < 0.75 ? -1.8 + rs() * 0.3 : 2.75, k = 0.45 + rnd() * 0.45, out = -sd * (0.6 + rnd() * 3.6); sparks.spawn(now - u, c.pos.x + _l.x * sd * 1.0 + _f.x * zz - c.vel.x * u, gy + 0.12 + rnd() * 0.42, c.pos.z + _l.z * sd * 1.0 + _f.z * zz - c.vel.z * u, c.vel.x * k + _l.x * out, rnd() * 3.6 - 0.4, c.vel.z * k + _l.z * out, 0.25 + rnd() * rnd() * 0.9, gy, 0.0025 + rnd() * rnd() * 0.005, 13 * (0.3 + 1.3 * rnd() * rnd() + 0.3 * rnd()), 0.8 + rnd()); }
      if (rnd() < dt * 22 * c.scrape) puff(c.pos.x + _l.x * sd, gy + 0.3, c.pos.z + _l.z * sd, c.vel.x, 0, c.vel.z, 1, TINT.dust, 0.14, 0.35, 1.7, 0.9, gy);
    } else M.sc = 0;
    // choque sem evento (repetição): dispara na subida de impact
    if (c.impact > M.impact + 0.22 && now - M.evT > 0.25) { const fx = c.pos.x + _f.x * 2.4, fz = c.pos.z + _f.z * 2.4; burstSparks(fx, gy + 0.3, fz, c.vel.x * 0.7, 0.6, c.vel.z * 0.7, Math.round(70 * c.impact * rateQ), 4, 13, gy); if (c.impact > 0.35) { carbon(fx, gy + 0.3, fz, c.vel.x * 0.7, 0, c.vel.z * 0.7, Math.round(30 * c.impact * rateQ), gy, c.teamIndex); puff(fx, gy + 0.3, fz, c.vel.x, 0.3, c.vel.z, 7, TINT.dust, 0.2, 0.4, 2.4, 1.2, gy); } M.evT = now; }
    M.impact = c.impact;
    if (lod > 1 || dt <= 0) return;
    // poeira levantada pela sucção a alta velocidade; mais visível fora da trajetória limpa
    if (v > 50) {
      const off = Math.abs(c.d - track.at(track.raceD, c.s)), k = ss(50, 88, v) * (0.35 + 0.65 * ss(1.5, 5, off)); M.trail += dt * 26 * k * rateQ; const n = Math.floor(M.trail); M.trail -= n;
      for (let i = 0; i < n; i++) { const u = rnd() * dt, sx = rs() * 0.85; smoke.spawn(now - u, c.pos.x + _l.x * sx - _f.x * 2.9 - c.vel.x * u, gy + 0.12, c.pos.z + _l.z * sx - _f.z * 2.9 - c.vel.z * u, c.vel.x * (0.25 + rnd() * 0.2) + _l.x * sx * 2.2, 0.9 + rnd() * 1.6, c.vel.z * (0.25 + rnd() * 0.2) + _l.z * sx * 2.2, 0.7 + rnd() * 0.8, 0.5, 2.4 + rnd() * 1.2, rnd(), TINT.dust[0], TINT.dust[1], TINT.dust[2], 0.035 + 0.05 * k, gy - 0.02, 2.2, 0.1, 0.8); }
    }
    // calor do escape: véu quase invisível, mais forte com gás
    M.heat += dt * (6 + 16 * c.throttle) * rateQ * (lod ? 0.5 : 1); if (M.heat >= 1) { M.heat -= Math.floor(M.heat); const u = rnd() * dt; smoke.spawn(now - u, c.pos.x + _u.x * 0.55 - _f.x * 2.35 - c.vel.x * u, gy + 0.56, c.pos.z + _u.z * 0.55 - _f.z * 2.35 - c.vel.z * u, c.vel.x * 0.5 - _f.x * 6 + rs() * 0.3, 0.5, c.vel.z * 0.5 - _f.z * 6 + rs() * 0.3, 0.3 + rnd() * 0.25, 0.12, 0.6, rnd(), TINT.heat[0], TINT.heat[1], TINT.heat[2], 0.014 + 0.014 * c.throttle, gy - 1, 2, 0.7, 0.6); }
  }

  function tips(c, M, dt) { // vapor nas pontas da asa: precisa de velocidade e de apoio (curva rápida ou travagem no fim da reta)
    const v = c.speed, load = Math.max(Math.abs(c.accLat) / 4.2, clamp(-c.accLong, 0, 5) / 6.5), want = ss(52, 84, v) * (0.12 + 0.88 * ss(0.3, 0.85, load)) * (1 - 0.75 * (c.drsOpen || 0)); M.tipK += (want - M.tipK) * (1 - Math.exp(-5 * dt)); if (M.tipK < 0.03) return;
    for (let sd = -1; sd <= 1; sd += 2) { _tip.set(sd * 0.5, 0.92, -2.62).applyQuaternion(c.quat).add(c.pos); const k = M.tipK * (0.75 + 0.25 * clamp(c.accLat * -sd * 0.3 + 1, 0, 1)); vort.add(_tip.x, _tip.y, _tip.z, k * 0.34, c.vel.x, c.vel.y, c.vel.z, c.yawRate || 0, (c.id * 2 + (sd > 0 ? 1 : 0)) / 24, 0.06 + 0.09 * k); }
  }

  function shadow(c, n) { // plano pelos quatro pontos de contacto: acompanha inclinação e corretores
    const w = c.wheels, h = Math.abs(w[0].pos.x - c.pos.x) + Math.abs(w[0].pos.z - c.pos.z);
    if (h > 0.3 && h < 4) { _v.addVectors(w[0].pos, w[1].pos).sub(w[2].pos).sub(w[3].pos); _u.addVectors(w[0].pos, w[2].pos).sub(w[1].pos).sub(w[3].pos); } else { _v.copy(_f); _u.copy(_l); }
    _v.normalize(); _n.crossVectors(_v, _u).normalize(); _u.crossVectors(_n, _v); // esquerda, normal, frente formam base direta
    const e = _m.elements, px = c.pos.x + _v.x * 0.25, py = c.pos.y + _v.y * 0.25, pz = c.pos.z + _v.z * 0.25; e[0] = _u.x * 3.2; e[1] = _u.y * 3.2; e[2] = _u.z * 3.2; e[3] = 0; e[4] = _n.x; e[5] = _n.y; e[6] = _n.z; e[7] = 0; e[8] = _v.x * 7; e[9] = _v.y * 7; e[10] = _v.z * 7; e[11] = 0; e[12] = px; e[13] = py + 0.014; e[14] = pz; e[15] = 1;
    shadows.mesh.setMatrixAt(n, _m); shadows.fade.setX(n, 0.95);
  }

  function celebrate(dt) { // canhões de confetes de um lado e do outro da meta
    party -= dt; const n = Math.floor(Q.confetti * 0.17 * dt * (party > 4 ? 1.7 : 0.6) + rnd());
    for (let i = 0; i < n; i++) { const sd = rnd() < 0.5 ? 1 : -1, s = partyS + rs() * 26, p = track.toWorld(s, sd * (track.at(track.halfWidth, s) + 1.2), _p, 0), lx = track.at(track.lx, s) * -sd, lz = track.at(track.lz, s) * -sd, k = 3 + rnd() * 7, col = CONFETTI[Math.floor(rnd() * CONFETTI.length)], z = 0.034 + rnd() * 0.022; confetti.spawn(now - rnd() * dt, p.x, p.y + 1.2, p.z, lx * k * 1.5 + rs() * 2.5, 8 + rnd() * 8, lz * k * 1.5 + rs() * 2.5, 7 + rnd() * 5, z, z * 1.5, 1, rnd(), col[0], col[1], col[2], track.corridorY(s, 0), 1.15 + rnd() * 0.5, 4 + rnd() * 7, 0, 0.6); }
  }

  return {
    group, get stats() { return { fumo: smoke.ring.used, faiscas: sparks.ring.used, detritos: debris.ring.used, marcas: marks.ring.used, vortices: vort.count }; },
    /** cars: CarState[]; events: eventos drenados neste frame; cameras: câmaras das vistas (só para nível de detalhe). */
    update(dt, time, cars, events, cameras) {
      now += dt; vort.begin();
      if (events) for (let i = 0; i < events.length; i++) onEvent(events[i], cars);
      let n = 0;
      for (let i = 0; i < cars.length && i < MAX; i++) {
        const c = cars[i], M = mem[c.id % MAX]; _q.copy(c.quat); _f.set(0, 0, 1).applyQuaternion(_q); _l.set(1, 0, 0).applyQuaternion(_q); _u.set(0, 1, 0).applyQuaternion(_q);
        if (Math.hypot(c.pos.x - M.x, c.pos.z - M.z) > c.speed * dt * 3 + 4) { for (const w of M.w) w.ok = false; M.impact = c.impact; } M.x = c.pos.x; M.y = c.pos.y; M.z = c.pos.z;
        const D = camDist(c.pos.x, c.pos.y, c.pos.z, cameras), lod = D < 45 ? 0 : D < 130 ? 1 : D < 380 ? 2 : 3;
        wheels(c, M, dt, lod, D); body(c, M, dt, lod); if (c.broken || c.damage > 0.45) avarias(c, M, dt, lod); if (lod < 2) tips(c, M, dt); if (D < 420) shadow(c, n++);
      }
      shadows.mesh.count = n; shadows.mesh.visible = n > 0; shadows.mesh.instanceMatrix.needsUpdate = true; shadows.fade.needsUpdate = true;
      if (party > 0) celebrate(dt);
      smoke.uniforms.uT.value = sparks.uniforms.uT.value = debris.uT.value = confetti.uT.value = marks.uniforms.uT.value = vort.uniforms.uT.value = now; marks.uniforms.uHead.value = marks.ring.head;
      smoke.ring.flush(smoke.mesh, now); sparks.ring.flush(sparks.mesh, now); debris.ring.flush(debris.mesh, now); confetti.ring.flush(confetti.mesh, now); marks.ring.flush(marks.mesh, now); vort.end();
    },
    /** Dispara os confetes sem esperar pelo evento (menus, testes). */
    celebrate(s = 12) { party = 7; partyS = s; },
    /** Limpa tudo. As malhas ficam armadas (uma instância vazia) até ao update seguinte: o aquecimento desenha-as no ecrã de carregamento e a primeira faísca não paga nada. */
    reset() { for (const q of [smoke, sparks, debris, confetti, marks]) { q.ring.clear(); q.mesh.visible = true; q.mesh.geometry.instanceCount = 1; } for (const M of mem) { for (const w of M.w) { w.ok = false; w.marking = 0; w.acc = w.dust = 0; } M.impact = M.sp = M.sc = M.tipK = 0; M.evT = M.wallT = -9; } party = 0; vort.arma(); },
    dispose() { scene.remove(group); group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); smoke.uniforms.map.value.dispose(); shadows.map.dispose(); },
  };
}
