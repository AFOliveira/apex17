// Teste da física em Node: mede os alvos de desempenho, uma volta com piloto simples, saídas de pista, muros, pilha na T1,
// estabilidade numérica, continuidade da pose e custo de CPU. Uso: node tools/test_physics.mjs [--v]
import { getTrack, SURFACE } from '../src/core/track.js';
import { CAR, KEYS, TEAMS } from '../src/core/config.js';
import { createCarState } from '../src/core/carState.js';
import { Vehicle, PHY, cornerSpeed, brakeDecel, accel, maxLatAccel, steerFor } from '../src/sim/vehicle.js';
import { resolveCollisions } from '../src/sim/collisions.js';
import { KeyboardInput } from '../src/sim/input.js';

const T0 = performance.now(), H = 1 / 120, G = 9.81, KMH = 3.6, verbose = process.argv.includes('--v');
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const track = getTrack(), N = track.n, L = track.length;
const rows = []; let failed = 0;
const check = (name, value, ok, want = '') => { rows.push([ok ? 'ok   ' : 'FORA ', name, value, want]); if (!ok) failed++; };
const info = (name, value) => rows.push(['     ', name, value, '']);
const near = (x, a, b) => x >= a && x <= b;

// Plano infinito de uma só superfície, com a mesma API da pista
function plane(surface = SURFACE.ASPHALT) {
  const f = new Float32Array([0, 0]), w = new Float32Array([1e9, 1e9]);
  return { ds: 1, n: 2, length: 1e9, curvature: f, slope: f, bank: f, wallL: w, wallR: w, tx: f, tz: w, lx: w, lz: f, at: (a) => a[0], wrap: (s) => s, headingAt: () => 0, project: (x, z, h, o = {}) => { o.s = z; o.d = x; o.i = 0; return o; },
    corridorY: () => 0, groundHeight: () => 0, surfaceAt: () => surface, toWorld: (s, d, o = {}) => { o.x = d; o.y = 0; o.z = s; return o; } };
}
const make = (t, id = 0, stats) => new Vehicle(t, createCarState(id, id), stats);
const spin = (v) => Math.abs(Math.atan2(v.state.lateralSpeed, Math.max(0.1, v.state.forwardSpeed)));

// ---------- 1. reta e travagem em plano ----------
{
  const v = make(plane()); v.place({ s: 0 }); v.input.throttle = 1; let t = 0, t100 = 0, t200 = 0;
  while (t < 60 && !t200) { v.step(H); t += H; if (!t100 && v.state.speed * KMH >= 100) t100 = t; if (v.state.speed * KMH >= 200) t200 = t; }
  check('0-100 km/h', t100.toFixed(2) + ' s', near(t100, 2.4, 2.8), '2,6 s'); check('0-200 km/h', t200.toFixed(2) + ' s', near(t200, 4.9, 5.5), '~5,2 s');
  v.place({ s: 0, speed: 310 / KMH }); v.input.throttle = 0; v.input.brake = 1; let d = 0, on = false, pk = 0, eb = []; while (v.state.speed * KMH > 80) { const a = v.state.speed; v.step(H); if (v.state.speed * KMH <= 300) on = true; if (on) { d += v.state.speed * H; eb.push(brakeDecel(a) / ((a - v.state.speed) / H)); } pk = Math.min(pk, v.state.accLong); }
  check('travagem 300-80 km/h', d.toFixed(0) + ' m (pico ' + (-pk).toFixed(1) + ' g)', near(d, 108, 132), '~120 m');
  v.place({ s: 0, speed: 0 }); v.input.throttle = 1; v.input.brake = 0; t = 0; let ta = 0, tb = 0, te = 0; while (!tb && t < 40) { v.step(H); t += H; if (!ta && v.state.speed * KMH > 60) ta = t; if (v.state.speed * KMH > 280) tb = t; } for (let u = 60 / KMH; u < 280 / KMH; u += 0.1) te += 0.1 / accel(u);
  const mm = (x) => `${Math.min(...x).toFixed(2)}..${Math.max(...x).toFixed(2)}`, ra = te / (tb - ta); check('envelope brakeDecel / medido; 60-280 km/h previsto / medido', `${mm(eb.slice(10))};  ${te.toFixed(2)} / ${(tb - ta).toFixed(2)} s`, near(ra, 0.88, 1.05) && Math.max(...eb.slice(10)) < 1.08, 'coerentes');
}
// ---------- 2. lateral em regime ----------
function lateral(kmh, stats) {
  const v = make(plane(), 0, stats); v.place({ s: 0, speed: kmh / KMH }); let sum = 0, n = 0, slip = 0;
  for (let i = 0; i < 120 * 5; i++) { v.input.steer = Math.min(1, i / 60); v.input.throttle = clamp(0.35 + (kmh / KMH - v.state.speed) * 0.6, 0, 1); v.step(H); if (i > 360) { sum += (v.state.speed * v.yawRate) / G; n++; slip = Math.max(slip, spin(v)); } }
  return { g: sum / n, kmh: v.state.speed * KMH, slip };
}
{
  const a = lateral(90), b = lateral(260), c = lateral(180);
  check('lateral a 90 km/h', a.g.toFixed(2) + ' g', near(a.g, 2.0, 2.45) && Math.abs(a.kmh - 90) < 4, '~2,2 g'); check('lateral a 260 km/h', b.g.toFixed(2) + ' g', near(b.g, 4.4, 5.3) && Math.abs(b.kmh - 260) < 8, '~4,8 g');
  const e = [90, 180, 260].map((k, i) => maxLatAccel(k / KMH) / G / [a, c, b][i].g); info('envelope maxLatAccel / medido (90, 180, 260)', e.map((x) => x.toFixed(2)).join('  '));
  check('envelope da IA coerente', e.map((x) => ((x - 1) * 100).toFixed(0) + '%').join(' '), e.every((x) => near(x, 0.9, 1.02)), '-10..+2%');
}

// ---------- piloto simples: segue raceD ----------
const RACE = { D: track.raceD, K: track.raceK };
function curvatureOf(D) { // curvatura assinada de uma linha d(s)
  const X = new Float64Array(N), Z = new Float64Array(N), k = new Float64Array(N), o = new Float32Array(N); for (let i = 0; i < N; i++) { X[i] = track.px[i] + track.lx[i] * D[i]; Z[i] = track.pz[i] + track.lz[i] * D[i]; }
  for (let i = 0; i < N; i++) { const a = (i + N - 5) % N, b = (i + 5) % N; k[i] = wrapA(Math.atan2(X[b] - X[i], Z[b] - Z[i]) - Math.atan2(X[i] - X[a], Z[i] - Z[a])) / (0.5 * (Math.hypot(X[i] - X[a], Z[i] - Z[a]) + Math.hypot(X[b] - X[i], Z[b] - Z[i]))); }
  for (let i = 0; i < N; i++) { let a = 0, w = 0; for (let j = -9; j <= 9; j++) { const g = Math.exp((-j * j) / 32); a += g * k[(i + j + N) % N]; w += g; } o[i] = a / w; } return o;
}
function profile(stats, k = 0.97, line = RACE) {
  const v = new Float64Array(N), vc = new Float64Array(N), dl = new Float64Array(N);
  for (let i = 0; i < N; i++) { const c = line.K[i]; vc[i] = v[i] = cornerSpeed(Math.abs(c), -Math.sign(c) * track.bank[i], stats) * k; dl[i] = track.ds * (1 - track.curvature[i] * line.D[i]); }
  for (let q = 2 * N - 1; q >= 0; q--) { const i = q % N, j = (i + 1) % N, use = Math.min(1, (v[j] / vc[j]) ** 2); v[i] = Math.min(v[i], Math.sqrt(v[j] ** 2 + 2 * (brakeDecel(v[j], stats) * 0.9 * Math.sqrt(1 - use * use) + G * track.slope[i]) * dl[i])); }
  return v;
}
class Pilot {
  constructor(v, k, line = RACE) { this.v = v; this.line = line; this.prof = profile(v.stats, k, line); this.off = 0; }
  drive() {
    const v = this.v, st = v.state, sp = Math.max(st.speed, 0.1), s = v.s, D = this.line.D, a = Math.max(4, sp * 0.09);
    const dd = (track.at(D, s + 3) - track.at(D, s - 3)) / 6, course = sp > 3 ? Math.atan2(v.vx, v.vz) : v.heading, psi = wrapA(course - track.headingAt(s) - Math.atan(dd)), e = v.d - (track.at(D, s) + this.off), Ld = 5 + sp * 0.2;
    const k = track.at(this.line.K, s + a) - clamp(e, -4, 4) / (Ld * Ld) - (1.7 * psi) / Ld; v.input.steer = clamp(steerFor(k, Math.max(sp, 7), v.stats), -1, 1);
    const vt = track.at(this.prof, s + sp * 0.05), vn = track.at(this.prof, s + sp * 0.05 + 8), need = (sp * sp - vn * vn) / 16;
    if (sp > vt + 0.2 || need > 6) { v.input.throttle = 0; v.input.brake = clamp(need / brakeDecel(sp, v.stats) + (sp - vt) * 0.18, 0, 1); } else { v.input.brake = 0; v.input.throttle = clamp((vt - sp) * 0.5 + 0.35, 0, 1); }
  }
}
const inDrs = (s) => track.drsZones.some((z) => (z.sStart < z.sEnd ? s >= z.sStart && s <= z.sEnd : s >= z.sStart || s <= z.sEnd));
function lap(stats, { env = {}, drs = false, boost = false, k = 0.97, probe, line = RACE } = {}) {
  const v = make(track, 0, stats), p = new Pilot(v, k, line); v.place({ s: L - 1500, d: track.at(track.raceD, L - 1500), speed: 70 }); let t = 0, t1 = 0, crossed = 0, maxE = 0, vm = 0, off = 0, slide = 0; const mins = new Array(17).fill(1e9), E = { ...env };
  while (t < 260) {
    p.drive(); const s0 = v.s; E.drsAllowed = drs && inDrs(s0); v.input.boost = boost && v.state.battery > 0.05 && v.state.speed > 40 && v.input.throttle > 0.9; v.step(H, E); resolveCollisions([v], track, H, null); t += H; probe?.(v);
    if (crossed) { maxE = Math.max(maxE, Math.abs(v.d - track.at(line.D, v.s))); vm = Math.max(vm, v.state.speed); slide = Math.max(slide, spin(v)); const c = track.cornerAt(v.s); if (c) mins[c - 1] = Math.min(mins[c - 1], v.state.speed * KMH); if (!v.state.onTrack) off++; }
    if (s0 > L - 50 && v.s < 50) { if (crossed) return { t: t - t1, vm: vm * KMH, maxE, off, slide, mins }; crossed = 1; t1 = t; }
  }
  return { t: NaN, vm: vm * KMH, maxE, off, slide, mins, stop: v.s };
}
let race;
{
  // continuidade da pose: 60 imagens/s com dt irregular, durante uma volta inteira
  let acc = 0, py = 0, dy = 0, pth = 0, dth = 0, jy = 0, jth = 0, wheel = 0, frames = 0, jump = 0, px = 0, pz = 0; const rnd = (() => { let a = 7; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })(); let next = 1 / 60;
  const probe = (v) => {
    acc += H; if (acc < next) return; const al = clamp(1 - (acc - next) / H, 0, 1), st = v.state, dt = next; acc -= next; next = 1 / 60 + (rnd() - 0.5) * 0.004; v.saveRender(al); frames++;
    const q = st.quat, X = CAR.wheels; for (let i = 0; i < 4; i++) { const x = X[i].x, z = X[i].z, yy = 2 * (q.x * q.y + q.w * q.z) * x + 2 * (q.y * q.z - q.w * q.x) * z; const q2 = st.wheels[i], gy = track.groundHeight(q2.pos.x, q2.pos.z, v.s); wheel = Math.max(wheel, q2.surface === SURFACE.ASPHALT ? Math.max(Math.abs(st.pos.y + yy + q2.compression - gy), Math.abs(q2.pos.y - gy)) : 0); }
    const vy = (st.pos.y - py) / dt, vt = (st.pitch - pth) / dt; if (frames > 60) { jy = Math.max(jy, Math.abs(vy - dy) * dt); jth = Math.max(jth, Math.abs(vt - dth) * dt); jump = Math.max(jump, Math.abs(Math.hypot(st.pos.x - px, st.pos.z - pz) - st.speed * dt)); } dy = vy; dth = vt;
    py = st.pos.y; pth = st.pitch; px = st.pos.x; pz = st.pos.z;
  };
  const a = (race = lap(undefined, { probe })), b = lap(undefined, { drs: true, boost: true }), c = lap(undefined, { drs: true, env: { slipstream: 1 } });
  check('volta do piloto simples em raceD', a.t.toFixed(2) + ' s', a.t > 0 && a.off === 0, 'completa, dentro da pista'); info('   com DRS nas 3 zonas e bateria', b.t.toFixed(2) + ' s, ' + b.vm.toFixed(0) + ' km/h');
  const L2 = await import('../src/sim/lines.data.js').then((m) => m.LINES, () => null); // linha de tempo mínimo do módulo de corrida, se existir
  if (L2) { const q = L2.d[0], D = new Float32Array(N), M = q.length; for (let i = 0; i < N; i++) { const u = (i / N) * M, j = Math.floor(u); D[i] = (q[j] + (q[(j + 1) % M] - q[j]) * (u - j)) / 100; } const line = { D, K: curvatureOf(D) }, e = lap(undefined, { line, k: 0.985 }), f = lap(undefined, { line, k: 0.985, drs: true, boost: true }); check('volta em ritmo ideal (linha de tempo mínimo)', `${e.t.toFixed(2)} s; com DRS e bateria ${f.t.toFixed(2)} s (desvio ${f.maxE.toFixed(1)} m, fora ${(f.off * H).toFixed(1)} s)`, near(e.t, 82, 92) && e.off === 0, '82-92 s');
    let md = 0, sd = 0, at = 0; for (let i = 0; i < N; i++) { const q3 = Math.abs(D[i] - track.raceD[i]); sd += q3; if (q3 > md) { md = q3; at = i; } } info('   distância entre raceD e essa linha', `média ${(sd / N).toFixed(1)} m, máx. ${md.toFixed(1)} m (s = ${at})`);
    const tt = TEAMS.map((q3) => lap(q3.stats, { line, k: 0.985 }).t); info('   diferença entre a melhor e a pior equipa', `${(Math.max(...tt) - Math.min(...tt)).toFixed(2)} s`); }
  else info('volta em ritmo ideal', 'src/sim/lines.data.js não existe: não medida');
  check('ponta na reta da meta, sem DRS', a.vm.toFixed(0) + ' km/h', near(a.vm, 316, 328), '~322 km/h'); check('ponta com DRS + aspiração', c.vm.toFixed(0) + ' km/h', near(c.vm, 335, 349), '~342 km/h');
  check('desvio máximo à linha ideal', a.maxE.toFixed(2) + ' m, deriva máx. ' + (a.slide * 57.3).toFixed(1) + '°', a.maxE < 2.2 && a.off === 0, '< 2,2 m'); info('velocidade mínima por curva (km/h)', a.mins.map((x, i) => `T${i + 1}:${x.toFixed(0)}`).join(' '));
  check('pose: salto por imagem (altura / arfagem / avanço)', `${(jy * 1000).toFixed(1)} mm / ${(jth * 57.3).toFixed(3)}° / ${(jump * 1000).toFixed(0)} mm`, jy < 0.004 && jth * 57.3 < 0.1 && jump < 0.05, '< 4 mm / 0,1° / 50 mm'); check('rodas assentes no chão (erro máx. contra groundHeight)', (wheel * 1000).toFixed(2) + ' mm', wheel < 0.003, '< 3 mm');
}
// ---------- 3. saída de pista e regresso ----------
for (const [name, surf] of [['relva', SURFACE.GRASS], ['gravilha', SURFACE.GRAVEL]]) {
  let s0 = -1; for (let i = 0; i < N && s0 < 0; i++) { let ok = true; for (let j = 0; j < 60; j++) if (track.runL[(i + j) % N] !== surf || track.wallL[(i + j) % N] < track.halfWidth[i] + 7) ok = false; if (ok) s0 = i * track.ds; }
  const d0 = track.at(track.halfWidth, s0) + 5, v = make(track); v.place({ s: s0, d: d0 }); const p = new Pilot(v, 0.9); let t = 0, back = 0; while (t < 25 && !back) { p.drive(); v.input.brake = 0; v.input.throttle = 1; v.step(H); resolveCollisions([v], track, H, null); t += H; if (Math.abs(v.d) < track.at(track.halfWidth, v.s) - 1) back = t; }
  check(`parado na ${name}: volta à pista`, back ? back.toFixed(1) + ' s' : 'nunca', back > 0 && back < 9, '< 9 s');
  const w = make(plane(surf)); w.place({ s: 0, speed: 60 }); let q = 0; while (w.state.speed > 30 && q < 30) { w.step(H); q += H; } info(`${name}: 216-108 km/h em roda livre`, q.toFixed(1) + ' s'); w.input.throttle = 1; let m = 0; for (let i = 0; i < 1200; i++) { w.step(H); m = Math.max(m, w.state.speed); } info(`${name}: velocidade sustentada a fundo`, (w.state.speed * KMH).toFixed(0) + ' km/h');
}
{ // sai largo da pista a 230 km/h com o volante trancado e regressa sozinho
  const v = make(track), p = new Pilot(v, 0.9); v.place({ s: 300, d: 0, speed: 64 }); let t = 0, out = 0, back = 0, wall = 0; while (t < 30 && !back) { if (!out) { v.input.steer = 0.35; v.input.throttle = 0.5; } else p.drive(); v.step(H); resolveCollisions([v], track, H, (e) => { if (e.type === 'wall') wall++; }); t += H; const w = track.at(track.halfWidth, v.s); if (Math.abs(v.d) > w + 2.5) out = 1; if (out && Math.abs(v.d) < w - 1.5) back = t; }
  check('sai da pista a 230 km/h e regressa', out && back ? `${back.toFixed(1)} s, toques no muro: ${wall}` : 'nunca', !!(out && back), 'regressa');
}
// ---------- 4. muro ----------
const corners = (v) => { let m = -1e9; const s = Math.sin(v.heading), c = Math.cos(v.heading); for (const [x, z] of [[CAR.halfW, CAR.centerZ + CAR.halfL], [-CAR.halfW, CAR.centerZ + CAR.halfL], [CAR.halfW, CAR.centerZ - CAR.halfL], [-CAR.halfW, CAR.centerZ - CAR.halfL]]) { const p = track.project(v.x + s * z + c * x, v.z + c * z - s * x, v.s, {}); m = Math.max(m, Math.abs(p.d) - track.at(p.d > 0 ? track.wallL : track.wallR, p.s)); } return m; };
for (const [deg, side] of [[12, 1], [30, -1], [60, 1], [90, -1]]) {
  const v = make(track); v.place({ s: 100, d: 0, speed: 300 / KMH }); const a = (deg / 57.2958) * side, h = v.heading + a; v._h = h; v._vx = Math.sin(h) * 300 / KMH; v._vz = Math.cos(h) * 300 / KMH; v._r = 0; const p = new Pilot(v, 0.9); let t = 0, pen = -1e9, hit = 0, after = 0, free = 0, big = 0; const ev = [];
  while (t < 20 && !free) { if (!hit) { v.input.throttle = 1; v.input.steer = 0; } else p.drive(); if (hit) { v.input.throttle = Math.max(v.input.throttle, 0.5); if (v.state.speed < 25) v.input.brake = 0; } v.step(H); resolveCollisions([v], track, H, (e) => ev.push(e)); t += H; pen = Math.max(pen, corners(v)); if (ev.length && !hit) { hit = t; big = ev[0].intensity; } if (hit && t > hit + 0.3 && !after) after = v.state.speed * KMH; if (hit && t > hit + 1 && v.state.speed > 30 && Math.abs(v.d) < 7) free = t - hit; }
  check(`muro a 300 km/h, ${deg}°`, `penetração ${(Math.max(0, pen) * 100).toFixed(1)} cm, fica com ${after.toFixed(0)} km/h, retoma em ${free ? free.toFixed(1) + ' s' : 'nunca'}, intensidade ${big.toFixed(2)}`, pen < 0.05 && free > 0, '< 5 cm e solta-se');
}
// ---------- 5. dez carros amontoados na T1 ----------
{
  const cars = []; for (let i = 0; i < 10; i++) { const v = make(track, i, TEAMS[i].stats); const s = track.corners[0].sStart - 60 - 7 * i; v.place({ s, d: (i % 2 ? -1.4 : 1.4), speed: 55 }); cars.push(v); } const pil = cars.map((v) => new Pilot(v, 1.12)); let nan = 0, pen = 0, ov = 0, wallE = 0, colE = 0, fast = 0, still = 0;
  for (let i = 0; i < 120 * 25; i++) { cars.forEach((v, k) => { pil[k].drive(); if (i < 240) v.input.throttle = 1, v.input.brake = 0; v.step(H); }); resolveCollisions(cars, track, H, (e) => { if (e.type === 'wall') wallE++; else colE++; }); for (const v of cars) { if (!Number.isFinite(v.x + v.z + v.heading + v.vx + v.vz + v.yawRate)) nan++; pen = Math.max(pen, corners(v)); fast = Math.max(fast, Math.abs(v.yawRate)); }
    if (i % 12 === 0) for (let a = 0; a < 10; a++) for (let b = a + 1; b < 10; b++) ov = Math.max(ov, overlap(cars[a], cars[b])); }
  for (const v of cars) if (v.state.speed < 5) still++;
  check('10 carros na T1: sem NaN nem atravessar o muro', `NaN ${nan}, muro ${(Math.max(0, pen) * 100).toFixed(1)} cm, sobreposição máx. ${(ov * 100).toFixed(0)} cm, parados no fim ${still}`, nan === 0 && pen < 0.08 && ov < 0.45 && still <= 1, ''); info('   eventos em 25 s', `${colE} toques, ${wallE} no muro, guinada máx. ${fast.toFixed(1)} rad/s`);
}
function overlap(a, b) {
  const f = (v) => { const s = Math.sin(v.heading), c = Math.cos(v.heading); return { s, c, x: v.x + s * CAR.centerZ, z: v.z + c * CAR.centerZ }; }, A = f(a), B = f(b), dx = B.x - A.x, dz = B.z - A.z, cs = Math.abs(A.s * B.s + A.c * B.c), sn = Math.abs(A.s * B.c - A.c * B.s), W = CAR.halfW, Q = CAR.halfL;
  return Math.max(0, Math.min(Q + Q * cs + W * sn - Math.abs(dx * A.s + dz * A.c), W + Q * sn + W * cs - Math.abs(dx * A.c - dz * A.s), Q + Q * cs + W * sn - Math.abs(dx * B.s + dz * B.c), W + Q * sn + W * cs - Math.abs(dx * B.c - dz * B.s)));
}
// ---------- 6. teclado: carregar em teclas ao acaso não faz piões em asfalto ----------
class FakeTarget { constructor() { this.m = {}; } addEventListener(n, f) { (this.m[n] ||= []).push(f); } removeEventListener(n, f) { this.m[n] = (this.m[n] || []).filter((g) => g !== f); } fire(n, code) { let p = false; for (const f of this.m[n] || []) f({ code, preventDefault() { p = true; } }); return p; } }
{
  const tg = new FakeTarget(), kb = new KeyboardInput(KEYS, { players: 2, target: tg }); let got = ''; kb.onPress((p, a) => (got += p + a + ' ')); const pd = tg.fire('keydown', KEYS[0].up) && tg.fire('keydown', KEYS[1].left) && !tg.fire('keydown', 'F9'); tg.fire('keydown', KEYS[0].camera); tg.fire('keydown', KEYS[1].look); for (let i = 0; i < 60; i++) kb.update(1 / 60, [{ speed: 0 }, { speed: 0 }]);
  const two = kb.inputs[0].throttle === 1 && kb.inputs[0].steer === 0 && kb.inputs[1].steer === 1 && kb.inputs[1].throttle === 0 && got === '0camera 1look ' && kb.pressed(1, 'look'); tg.fire('blur'); kb.update(1, []); const clear = kb.inputs[0].throttle === 0 && kb.inputs[1].steer === 0;
  const one = new KeyboardInput(KEYS, { players: 1, target: tg }); tg.fire('keydown', KEYS[1].up); tg.fire('keydown', KEYS[0].right); one.update(1, []); check('teclado: 2 jogadores, ações, blur, 1 jogador com os dois conjuntos', String(two && clear && pd && one.inputs[0].throttle === 1 && one.inputs[0].steer === -1), two && clear && pd && one.inputs[0].throttle === 1 && one.inputs[0].steer === -1); kb.dispose(); one.dispose();

  let worst = 0, wAt = '', ends = 0; let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), kt = new FakeTarget(), k1 = new KeyboardInput(KEYS, { players: 1, target: kt }), names = ['up', 'down', 'left', 'right', 'boost'].map((n) => KEYS[0][n]);
  for (let run = 0; run < 60; run++) { const v = make(plane()); v.place({ s: 0, speed: 8 + run * 1.35 }); k1.clear(); const held = {}; for (let i = 0; i < 120 * 12; i++) { if (i % 24 === 0) for (const n of names) if (rnd() < 0.35) { held[n] = !held[n]; kt.fire(held[n] ? 'keydown' : 'keyup', n); } k1.update(H, [v.state]); Object.assign(v.input, k1.inputs[0]); v.step(H); if (v.state.speed > 8 && v.state.gear > 0) { const b = spin(v); if (b > worst) { worst = b; wAt = (v.state.speed * KMH).toFixed(0) + ' km/h'; } if (b > 1.2) ends++; } } for (const n of names) if (held[n]) kt.fire('keyup', n); }
  check('teclas ao acaso, 60 x 12 s em asfalto', `deriva máx. ${(worst * 57.3).toFixed(0)}° (${wAt}), piões ${ends}`, worst < 0.45, '< 26°');
  // curva lenta, acelerador a fundo cedo: a traseira deve mexer um pouco
  const v = make(plane()); v.place({ s: 0, speed: 24 }); v.input.steer = 1; for (let i = 0; i < 90; i++) v.step(H); let b0 = spin(v), b1 = 0, sl = 0; v.input.throttle = 1; for (let i = 0; i < 180; i++) { v.step(H); b1 = Math.max(b1, spin(v)); sl = Math.max(sl, v.state.wheels[2].slip, v.state.wheels[3].slip); } check('a fundo à saída de curva lenta', `deriva ${(b0 * 57.3).toFixed(1)}° -> ${(b1 * 57.3).toFixed(1)}°, slip traseiro ${sl.toFixed(2)}`, near(b1 * 57.3, 4, 16), '4-16°, sem pião');
}
{ // volta só com teclas (ligado/desligado): 8 decisões por segundo, a prever 0,7 s à frente como uma pessoa
  const v = make(track), p = new Pilot(v, 0.88), tg = new FakeTarget(), kb = new KeyboardInput(KEYS, { players: 1, target: tg }), held = {}; const key = (c, on) => { if (!!held[c] !== on) { held[c] = on; tg.fire(on ? 'keydown' : 'keyup', c); } };
  v.place({ s: L - 1500, d: 0, speed: 60 }); let t = 0, t1 = 0, off = 0, maxE = 0, slide = 0, presses = 0, wall = 0, sw = 0, last = 0, hot = 0, bot = 0;
  for (let i = 0; t < 240; i++) {
    if (i % 15 === 0) {
      const sp = Math.max(1, v.state.speed), am = maxLatAccel(sp), dt = 1 / 40; let best = 1e9, dir = 0;
      for (const c of [0, 1, -1]) { let x = kb.inputs[0].steer, d = v.d, ss = v.s, psi = wrapA(Math.atan2(v.vx, v.vz) - track.headingAt(ss)), kk = v.yawRate / sp, cost = c === last ? 0 : 0.02; const f = clamp((sp - 10) / 75, 0, 1);
        for (let j = 0; j < 28; j++) { const g = j < 5 ? c : 0, r = (g === 0 ? 7.5 - 2.5 * f : g * x < 0 ? 11 - 3 * f : 5.2 - 2.6 * f) * dt; x = x < g ? Math.min(g, x + r) : Math.max(g, x - r); kk += (clamp((x * am) / sp / sp, -0.09, 0.09) - kk) * 0.35; psi += (kk - track.at(track.curvature, ss)) * sp * dt; d += Math.sin(psi) * sp * dt; ss += sp * dt; cost += (d - track.at(track.raceD, ss)) ** 2 * dt * (0.4 + j * dt); }
        if (cost < best) { best = cost; dir = c; } }
      const vt = track.at(p.prof, v.s + sp * 0.12); key(KEYS[0].up, sp < vt); key(KEYS[0].down, sp > vt + 1.2); if (dir && dir !== last) presses++; last = dir; key(KEYS[0].left, dir > 0); key(KEYS[0].right, dir < 0);
    }
    if (i % 2 === 0) kb.update(1 / 60, [v.state]); Object.assign(v.input, kb.inputs[0]); const s0 = v.s; v.step(H); resolveCollisions([v], track, H, () => wall++); t += H;
    if (t1) { maxE = Math.max(maxE, Math.abs(v.d - track.at(track.raceD, v.s))); slide = Math.max(slide, spin(v)); if (Math.abs(v.d) > track.at(track.halfWidth, v.s) + 1) off += H; hot = Math.max(hot, v.state.wheels[0].brakeTemp); if (v.state.bottoming > 0.05) bot += H; } if (s0 > L - 50 && v.s < 50) { if (t1) { sw = t - t1; break; } t1 = t; }
  }
  check('volta só com teclas (ritmo 0,88)', sw ? `${sw.toFixed(1)} s, desvio ${maxE.toFixed(1)} m, fora ${off.toFixed(1)} s, deriva ${(slide * 57.3).toFixed(0)}°, muros ${wall}, toques no volante ${presses}` : 'não acaba (s=' + v.s.toFixed(0) + ')', sw > 0 && off < 1 && wall === 0 && maxE < 3.5, 'dentro da pista'); info('   discos e fundo nessa volta', `pico ${hot.toFixed(2)}, faíscas ${bot.toFixed(1)} s`);
}
{ // toques leves e traseira a traseira; travar com duas rodas na relva; corretor; marcha-atrás
  const s0 = L - 450, side = () => { const a = make(track, 0), b = make(track, 1); a.place({ s: s0, d: 1.2, speed: 70 }); b.place({ s: s0 + 1.5, d: -1.2, speed: 70 }); return [a, b]; }; let [a, b] = side(), n = 0, yaw = 0; const px = Math.cos(a.heading), pz = -Math.sin(a.heading); a._vx -= px * 1.5; a._vz -= pz * 1.5; const run = (cars, T, f) => { for (let i = 0; i < T * 120; i++) { for (const v of cars) { v.input.throttle = 0.6; f?.(v, i); v.step(H); } resolveCollisions(cars, track, H, () => n++); for (const v of cars) yaw = Math.max(yaw, spin(v)); } };
  run([a, b], 1.5); const loss = 70 - Math.min(a.state.speed, b.state.speed), ang = Math.max(...[a, b].map((v) => Math.abs(wrapA(v.heading - track.headingAt(v.s))))) * 57.3; check('toque lateral leve a 250 km/h', `perde ${(loss * KMH).toFixed(1)} km/h, desvia ${ang.toFixed(1)}°, deriva ${(yaw * 57.3).toFixed(1)}°`, loss < 1.5 && ang < 4 && yaw < 0.08 && n > 0, 'quase nada');
  [a, b] = side(); b.place({ s: s0 + 12, d: 1.5, speed: 52 }); yaw = 0; run([a, b], 1.5); check('bate por trás com +65 km/h', `ficam a ${(a.state.speed * KMH).toFixed(0)} e ${(b.state.speed * KMH).toFixed(0)} km/h, deriva ${(yaw * 57.3).toFixed(0)}°`, b.state.speed >= a.state.speed - 1 && yaw < 0.5, 'sem pião');
  const c = make(track), sg = 400, hw = track.at(track.halfWidth, sg); c.place({ s: sg, d: hw - 0.2, speed: 70 }); yaw = 0; run([c], 3, (v) => { v.input.throttle = 0; v.input.brake = 1; }); check('travar a fundo com duas rodas na relva', `deriva ${(yaw * 57.3).toFixed(1)}°, fica a ${(c.state.speed * KMH).toFixed(0)} km/h`, yaw < 0.2, 'sem pião');
  const kc = track.corners[3], sk = kc.sApex, e = make(track); e.place({ s: sk, d: -track.at(track.halfWidth, sk) - 0.1, speed: 45 }); let y1 = 0, v1 = 0, j = 0, j2 = 0, kerb = 0; for (let i = 0; i < 120; i++) { e.input.throttle = 0.3; e.input.steer = steerFor(track.at(track.curvature, e.s), 45); e.step(H); if (e.state.wheels.some((w) => w.surface === SURFACE.KERB)) kerb++; if (i % 2) { e.saveRender(1); const y = e.state.pos.y, v = y - y1; if (i > 5) { j = Math.max(j, Math.abs(v - v1)); j2 += Math.abs(v - v1); } y1 = y; v1 = v; } } check('corretor a 160 km/h: vibração por imagem', `máx. ${(j * 1000).toFixed(1)} mm, média ${((j2 / 57) * 1000).toFixed(1)} mm (${kerb} passos no corretor)`, j < 0.012 && j2 / 57 > 0.0004 && kerb > 30, 'sente-se, < 12 mm');
  const r = make(plane()); r.place({ s: 0 }); r.input.brake = 1; for (let i = 0; i < 480; i++) r.step(H); const back = r.state.forwardSpeed, gear = r.state.gear; r.input.brake = 0; r.input.throttle = 1; for (let i = 0; i < 240; i++) r.step(H); check('marcha-atrás e volta para a frente', `${(back * KMH).toFixed(0)} km/h (mudança ${gear}) -> ${(r.state.forwardSpeed * KMH).toFixed(0)} km/h`, back < -3 && back > -10 && gear === -1 && r.state.forwardSpeed > 5);
}
{
  const cars = TEAMS.map((q, i) => { const v = make(track, i, q.stats); v.place({ s: 5950 + i * 9, d: i % 2 ? 2 : -2, speed: 60 }); return v; }); let seed = 5, nan = 0, pen = -9, fast = 0, stuck = 0; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), st = cars.map(() => 0);
  for (let i = 0; i < 120 * 90; i++) { cars.forEach((v, k) => { if (i % 40 === (k * 4) % 40) { const r = rnd(); v.input.steer = r < 0.35 ? 1 : r < 0.7 ? -1 : 0; v.input.throttle = rnd() < 0.85 ? 1 : 0; v.input.brake = rnd() < 0.12 ? 1 : 0; } v.step(H); }); resolveCollisions(cars, track, H, null); cars.forEach((v, k) => { if (!Number.isFinite(v.x + v.z + v.heading + v.vx + v.vz + v.yawRate + v.yb)) nan++; pen = Math.max(pen, corners(v)); fast = Math.max(fast, v.state.speed); st[k] = v.state.speed < 1.5 && v.input.throttle > 0.5 ? st[k] + H : 0; stuck = Math.max(stuck, st[k]); }); }
  check('abuso: 10 carros, teclas ao acaso, 90 s na pista', `NaN ${nan}, muro ${(Math.max(0, pen) * 100).toFixed(1)} cm, preso no máx. ${stuck.toFixed(1)} s, ponta ${(fast * KMH).toFixed(0)} km/h`, nan === 0 && pen < 0.1 && stuck < 3, 'sem atravessar nem ficar preso');
}
// ---------- 7. energia ----------
{
  let grow = 0, nan = 0; for (const [sp, st, yaw] of [[90, 1, 0], [40, -1, 5], [15, 1, -6], [3, 1, 2], [0.5, -1, 0]]) { const v = make(plane()); v.place({ s: 0, speed: sp }); v._r = yaw; v._vx += yaw * 2; let e0 = 1e18; for (let i = 0; i < 1200; i++) { v.input.steer = st * Math.sin(i / 40); v.step(H); let w = 0; for (const o of v.om) w += 0.5 * PHY.wheelI * o * o; const e = 0.5 * PHY.mass * (v.vx ** 2 + v.vz ** 2) + 0.5 * PHY.inertia * v.yawRate ** 2 + w; if (!Number.isFinite(e)) nan++; if (i > 2) grow = Math.max(grow, (e - e0) / Math.max(500, e0)); e0 = e; } }
  check('roda livre: a energia nunca cresce', `máx. +${(grow * 100).toFixed(3)}% por passo, NaN ${nan}`, grow < 0.002 && !nan, '< 0,2%'); const v = make(track); v.place({ s: 2100, d: 0 }); v.input.brake = 0.2; for (let i = 0; i < 30; i++) v.step(H); let x = v.x, z = v.z; for (let i = 0; i < 20; i++) v.step(H, { locked: true }); const g1 = Math.hypot(v.x - x, v.z - z); v.input.brake = 0; for (let i = 0; i < 60; i++) v.step(H); x = v.x; z = v.z; for (let i = 0; i < 600; i++) v.step(H); const g2 = Math.hypot(v.x - x, v.z - z); check('parado: na grelha / 5 s sem teclas numa subida', `${(g1 * 1000).toFixed(1)} mm / ${(g2 * 1000).toFixed(0)} mm`, g1 < 0.001 && g2 < 0.05, 'não descai');
}
// ---------- 8. CPU ----------
{
  const cars = TEAMS.map((q, i) => { const v = make(track, i, q.stats), g = track.gridSlot(i); v.place({ s: g.s, d: g.d }); return v; }), pil = cars.map((v) => new Pilot(v, 0.9)); let ms = 0; const run = (n) => { let a = 0; for (let i = 0; i < n; i++) { for (const p of pil) p.drive(); const t = performance.now(); for (const v of cars) v.step(H); resolveCollisions(cars, track, H, null); a += performance.now() - t; } return a / n; }; run(1200); ms = 1e9; for (let i = 0; i < 14; i++) ms = Math.min(ms, run(300)); check('CPU por passo com 10 carros', ms.toFixed(3) + ' ms (melhor de 14 séries)', ms < 0.15, '< 0,15 ms');
}
const w = Math.max(...rows.map((r) => r[1].length)); for (const r of rows) console.log(r[0] + r[1].padEnd(w + 2) + r[2] + (r[3] ? `   [alvo ${r[3]}]` : ''));
console.log(`${failed ? failed + ' fora do alvo' : 'tudo dentro dos alvos'} — ${((performance.now() - T0) / 1000).toFixed(1)} s`); process.exitCode = failed ? 1 : 0;
