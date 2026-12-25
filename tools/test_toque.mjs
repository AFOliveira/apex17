// Comandos de telemóvel em Node, com dedos falsos: contas do volante, pedais, inclinação e uma volta inteira conduzida só com toques.
//   node tools/test_toque.mjs [--pista cabo] [--afina curso=80,folga=1.3]
//   node tools/test_toque.mjs --varre curso=50,62,74,90 [--pista cabo,spa]   compara valores da afinação: três condutores, três sementes
import { getTrack } from '../src/core/track.js'; import { KEYS } from '../src/core/config.js'; import { RaceSim } from '../src/sim/index.js';
import { TouchInput, AFINA, disposicao, rodado } from '../src/sim/toque.js'; import { cornerSpeed, brakeDecel, steerFor } from '../src/sim/vehicle.js';
const A = process.argv.slice(2), opt = (n, d) => { const i = A.indexOf('--' + n); return i < 0 ? d : A[i + 1]; }, tem = (n) => A.includes('--' + n), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
for (const p of (opt('afina', '') || '').split(',').filter(Boolean)) { const [k, v] = p.split('='), n = v.split('/').map(Number); if (!(k in AFINA)) throw new Error(k); AFINA[k] = n.length > 1 ? n : n[0]; }
let falhas = 0; const ok = (n, c, x = '') => { if (!c) falhas++; console.log(c ? 'ok   ' : 'FALHA', n, x); }, DT = 1 / 60;

/** Um ecrã com dedos. */
function mesa(settings = {}, w = 844, h = 390, extra = {}) {
  const alvo = new EventTarget(), janela = new EventTarget(); janela.document = new EventTarget(); janela.orientation = 90; const vib = [];
  const t = new TouchInput(KEYS, { settings, alvo, janela, ecra: () => [w, h, {}], vibra: (ms) => vib.push(ms), ...extra });
  const manda = (o, n, x) => { const e = new Event(n, { cancelable: true }); for (const k in x) Object.defineProperty(e, k, { value: x[k] }); o.dispatchEvent(e); return e; }, z = (id) => { const q = [...t.plano.pedais, ...t.plano.botoes].find((p) => p.id === id); return [q.x + q.w / 2, q.y + q.h / 2]; };
  const S = { t, vib, z, alvo, janela, desce: (id, x, y) => manda(alvo, 'pointerdown', { pointerId: id, clientX: x, clientY: y, button: 0 }), mexe: (id, x, y) => manda(alvo, 'pointermove', { pointerId: id, clientX: x, clientY: y }), sobe: (id, n = 'pointerup') => manda(alvo, n, { pointerId: id }),
    anda: (s = 0.5, car) => { for (let i = 0; i < Math.max(1, Math.round(s / DT)); i++) t.update(DT, car ? [car] : [{ speed: 30, impact: 0, onTrack: true, pit: 0 }]); return t.inputs[0]; }, tecla: (n, code) => manda(janela, n, { code }), inclina: (beta, gamma) => manda(janela, 'deviceorientation', { beta, gamma, alpha: 0 }), manda };
  return S;
}

/** Telemóvel ao baixo, levantado tau graus e rodado a graus para a esquerda: o beta e o gamma que o browser daria. */
const volta = (a, tau, ecra) => {
    const R = Math.PI / 180, x = Math.sin(a * R) * Math.sin(tau * R), y = Math.cos(a * R) * Math.sin(tau * R), z = Math.cos(tau * R), c = Math.cos(ecra * R), s = Math.sin(ecra * R), ux = x * c + y * s, uy = y * c - x * s; return [Math.asin(clamp(uy, -1, 1)) / R, Math.atan2(-ux, z) / R]; };

// ---------- volante ----------
{
  const m = mesa(); ok('sem dedos, tudo a zero', m.anda().steer === 0 && m.t.inputs[0].throttle === 0);
  for (const [x, y] of [[110, 300], [200, 180], [330, 340]]) { m.desce(1, x, y); ok(`o centro fica onde pousa (${x}, ${y})`, m.anda().steer === 0); const v = []; for (const p of [0.25, 0.5, 0.75, 1]) { m.mexe(1, x - AFINA.curso * p, y + 30); v.push(m.anda().steer); } ok('arrastar para a esquerda vira à esquerda, sempre mais', v.every((s, i) => s > (v[i - 1] || 0)) && v[3] > 0.99, v.map((s) => s.toFixed(2)).join(' ')); m.mexe(1, x + AFINA.curso / 2, y); const r = m.anda().steer; ok('para a direita é igual ao contrário', Math.abs(r + v[1]) < 0.01, r.toFixed(2)); m.sobe(1); ok('largar volta ao centro', m.anda().steer === 0); }
  m.desce(1, 200, 300); m.mexe(1, 0, 300); m.anda(); m.mexe(1, AFINA.curso * 1.4, 300); ok('depois de arrastar muito, voltar atrás vira logo para o outro lado', m.anda().steer <= 0, m.t.inputs[0].steer.toFixed(2)); m.sobe(1); m.anda();
  m.desce(1, 24, 300); m.mexe(1, 1, 300); ok('dedo pousado junto à borda ainda dá quase tudo', m.anda().steer > 0.9, m.t.inputs[0].steer.toFixed(2)); m.sobe(1); m.anda();
  m.desce(1, 200, 300); m.mexe(1, 150, 300); m.anda(DT); ok('responde logo na primeira imagem', m.t.inputs[0].steer > 0.15, m.t.inputs[0].steer.toFixed(2)); m.sobe(1); m.anda();
  m.desce(1, 150, 300); m.mexe(1, 100, 300); m.desce(2, 300, 300); const a = m.anda().steer; m.mexe(2, 350, 300); ok('segundo dedo no volante não estorva o primeiro', Math.abs(m.anda().steer - a) < 1e-6); m.sobe(1); ok('sai o primeiro: fica o segundo, a partir do meio', m.anda().steer === 0); m.mexe(2, 390, 300); ok('e continua a virar', m.anda().steer < -0.3); m.sobe(2);
}
// ---------- pedais ----------
{
  const m = mesa(), g = m.z('gas'), b = m.z('trava'), q = m.z('boost'), o = () => { const i = m.anda(0.3); return `${i.throttle}|${i.brake}|${i.boost}`; };
  m.desce(1, 150, 300); m.desce(2, ...g); ok('acelera com o volante na outra mão', o() === '1|0|false'); m.mexe(1, 110, 300); ok('os dois ao mesmo tempo', m.anda().steer > 0.2 && m.t.inputs[0].throttle === 1);
  m.mexe(2, ...b); ok('escorregar do acelerador para o travão', o() === '0|1|false', o()); m.mexe(2, ...g); ok('e de volta', o() === '1|0|false'); m.mexe(2, ...q); ok('para cima: boost, sem largar o acelerador', o() === '1|0|true');
  m.sobe(1); ok('sai o volante, o pedal fica', o() === '1|0|true' && m.t.inputs[0].steer === 0); m.desce(3, ...b); ok('travão manda no acelerador', o() === '0|1|true'); m.sobe(3); ok('largar o travão devolve o acelerador', o() === '1|0|true'); m.sobe(2); ok('largar tudo', o() === '0|0|false' && !m.t.dedos.size);
  m.desce(4, ...g); m.sobe(4); const x = m.t.update(DT, [{ speed: 30 }])[0].throttle; ok('toque mais curto do que uma imagem conta', x > 0 && !m.t.dedos.size, x.toFixed(2)); o();
  m.desce(5, ...g); m.sobe(5, 'pointercancel'); ok('pointercancel larga', o() === '0|0|false'); m.desce(6, ...g); m.desce(7, 150, 300); m.mexe(7, 100, 300); m.anda(); m.janela.dispatchEvent(new Event('blur')); ok('chamada a meio: tudo largado', o() === '0|0|false' && m.t.inputs[0].steer === 0); m.mexe(6, ...g); ok('o dedo antigo já não conta', o() === '0|0|false');
  m.desce(8, ...g); m.manda(m.alvo, 'touchend', { touches: [] }); m.anda(); ok('sem dedos no ecrã nada fica preso', o() === '0|0|false'); ok('sem zoom nem scroll: touchstart é travado', m.manda(m.alvo, 'touchstart', { touches: [1] }).defaultPrevented);
  const parado = { speed: 2, impact: 0, onTrack: true, pit: 0 }; m.desce(1, ...g); m.desce(2, ...b); m.desce(3, 150, 300); m.mexe(3, 80, 300); m.anda(0.4, parado); ok('parado, os dois pedais e o volante: pião', m.t.inputs[0].gira && m.t.inputs[0].throttle === 1 && m.t.inputs[0].brake === 1);
  m.t.setEnabled(false); ok('desligar põe tudo a zero', !m.t.dedos.size && m.t.inputs[0].throttle === 0); m.desce(1, ...g); ok('desligado não ouve', !m.t.dedos.size); m.t.setEnabled(true);
  m.tecla('keydown', 'KeyW'); m.tecla('keydown', 'KeyA'); m.anda(); ok('teclado ligado ao tablet', m.t.inputs[0].throttle === 1 && m.t.inputs[0].steer > 0.9); m.tecla('keyup', 'KeyW'); m.tecla('keyup', 'KeyA'); m.anda(); ok('e larga', m.t.inputs[0].throttle === 0 && m.t.inputs[0].steer === 0);
}
{ // mãos trapalhonas: milhares de dedos a entrar, sair e escorregar ao acaso; nada pode ficar preso nem sair dos limites
  const m = mesa(); let r = 7, mal = 0, preso = 0; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, em = new Set();
  for (let k = 0; k < 400; k++) {
    for (let i = 0; i < 40; i++) { const q = rnd(), id = 1 + Math.floor(rnd() * 5), x = rnd() * 844, y = rnd() * 390; if (q < 0.3) { m.desce(id, x, y); em.add(id); } else if (q < 0.75) m.mexe(id, x, y); else { m.sobe(id, q > 0.95 ? 'pointercancel' : 'pointerup'); em.delete(id); } if (rnd() < 0.4) { const o = m.anda(DT); if (!(Math.abs(o.steer) <= 1 && o.throttle >= 0 && o.throttle <= 1 && o.brake >= 0 && o.brake <= 1)) mal++; } }
    for (const id of em) m.sobe(id); em.clear(); const o = m.anda(0.4); if (o.steer || o.throttle || o.brake || o.boost || m.t.dedos.size) preso++;
  }
  ok('16 mil eventos ao acaso: nada preso, nada fora dos limites', !mal && !preso, `${mal} ${preso}`);
}
// ---------- botões, ajuda, acelera sozinho ----------
{
  const m = mesa(), ev = []; m.t.onPress((p, a) => ev.push(p + a)); let id = 1; for (const b of ['pausa', 'camera', 'pit']) { m.desce(++id, ...m.z(b)); m.sobe(id); } m.desce(20, ...m.z('look')); ok('olhar para trás', m.t.pressed(0, 'look')); m.sobe(20); ok('botões', ev.join() === '0pausa,0camera,0pit', ev.join());
  m.desce(21, ...m.z('reset')); m.sobe(21); const preso = { speed: 0.5, onTrack: true, impact: 0, pit: 0 }; m.anda(4, preso); ok('voltar à pista escondido enquanto não faz falta', ev.length === 3 && !m.t.precisa); m.desce(30, ...m.z('gas')); m.anda(3, preso); m.sobe(30); m.desce(22, ...m.z('reset')); m.sobe(22); ok('aparece com o carro preso', ev.at(-1) === '0reset'); m.anda(2); ok('e volta a esconder-se', !m.t.precisa); m.anda(1, { speed: 30, wrongWay: true, onTrack: true, impact: 0, pit: 0 }); ok('aparece ao contrário', m.t.precisa);
  m.vib.length = 0; m.anda(0.1, { speed: 60, impact: 0.4, onTrack: true, pit: 0 }); m.anda(0.1, { speed: 60, impact: 0.9, onTrack: true, pit: 0 }); ok('vibra uma vez por choque', m.vib.length === 1, m.vib.join());
  let verde = false; const s = mesa({ acelera: 'sozinho' }, 844, 390, { pronto: () => verde }); ok('acelera sozinho espera pelos semáforos', s.anda().throttle === 0); verde = true; ok('e arranca', s.anda().throttle === 1); s.desce(1, ...s.z('trava')); ok('só se trava', s.anda().throttle === 0 && s.t.inputs[0].brake === 1); s.sobe(1); ok('volta a acelerar', s.anda().throttle === 1 && !s.t.plano.pedais.some((p) => p.id === 'gas'));
  const w = mesa({ players: [{ help: 'w' }] }); ok('nível só acelerar: sem volante nem travão', !w.t.plano.volante && !w.t.plano.pedais.some((p) => p.id === 'trava') && w.anda().throttle === 0); w.desce(1, 200, 300); ok('qualquer sítio acelera', w.anda().throttle === 1 && w.t.inputs[0].steer === 0); const ws = mesa({ players: [{ help: 'w' }], acelera: 'sozinho' }); ok('só acelerar + acelera sozinho: fica o travão', !ws.t.plano.volante && !ws.t.plano.pedais.some((p) => p.id === 'gas') && ws.anda().throttle === 1);
  const k = mesa({}, 844, 390, { quali: true }), kv = []; k.t.onPress((p, a) => kv.push(a)); k.anda(0.1); k.desce(1, ...k.z('pit')); k.sobe(1); const antes = kv.length; k.anda(0.1, { speed: 60, bestLap: 90, onTrack: true, impact: 0, pit: 0 }); k.desce(1, ...k.z('pit')); k.sobe(1); ok('na qualificação, boxes só com um tempo feito', antes === 0 && kv.join() === 'pit');
}
// ---------- inclinar ----------
{
  for (const e of [90, -90, 0]) for (const tau of [35, 60, 88]) { const r = [-20, 0, 20].map((a) => rodado(...volta(a, tau, e), e)); ok(`rotação lida (ecrã ${e}, levantado ${tau})`, Math.abs(r[1]) < 0.01 && r[2] > 13 && r[2] < 21 && Math.abs(r[0] + r[2]) < 0.01, r.map((x) => x.toFixed(1)).join(' ')); }
  let verde = false; const m = mesa({ volante: 'inclinar' }, 844, 390, { pronto: () => verde }), dá = (a, e = 90, n = 40) => { for (let i = 0; i < n; i++) { m.janela.orientation = e; m.inclina(...volta(a, 55, e)); m.anda(DT); } return m.t.inputs[0].steer; };
  dá(7); verde = true; m.t.ativa(false); m.t.ativa(true); ok('o meio é a posição em que se segura', Math.abs(dá(7)) < 0.02, dá(7).toFixed(3)); const a = dá(17), b = dá(-3); ok('inclinar vira para os dois lados por igual', a > 0.2 && Math.abs(a + b) < 0.06, `${a.toFixed(2)} ${b.toFixed(2)}`); ok('volante todo', dá(50) === 1); ok('sem volante de polegar no ecrã', m.t.plano.volante.inclinar);
  m.anda(5); ok('telemóvel quieto, sem eventos: fica onde estava', m.t.inputs[0].steer === 1 && m.t.plano.volante.inclinar); dá(0, -90, 60); ok('virar o telemóvel ao contrário recalibra', Math.abs(dá(0, -90)) < 0.02 && dá(14, -90) > 0.2);
  const av = [], s = mesa({ volante: 'inclinar' }, 844, 390, { desenho: { aviso: (t) => av.push(t), dispoe() {}, pinta() {}, mostra() {} } }); s.anda(2); s.desce(1, 200, 300); s.mexe(1, 140, 300); ok('sem sensor: avisa e fica o polegar', av.length === 1 && s.anda().steer > 0.3, av.join());
}
// ---------- disposição: nada fora do sítio ----------
for (const [w, h, sg] of [[844, 390, { l: 47, r: 47, b: 21 }], [844, 390, {}], [667, 375, {}], [740, 360, {}], [932, 430, { l: 59, r: 59, b: 21 }], [1180, 820, {}]]) for (const o of [{}, { acelera: 'sozinho' }, { help: 'w' }, { help: 'w', acelera: 'sozinho' }]) {
  const d = disposicao(w, h, { seguro: sg, ...o }), z = [...d.pedais, ...d.botoes.filter((b) => b.id !== 'look')], r = sg.r || 0, mal = []; for (const p of z) { if (p.x < 0 || p.y < 0 || p.x + p.w > w - r + 1 || p.y + p.h > h) mal.push(p.id + ' fora'); if (p.id !== 'reset' && !['pausa', 'camera', 'pit'].includes(p.id) && (p.x < w * 0.68 - r - 1 || p.y < h * 0.45 - (sg.b || 0) - 1)) mal.push(`${p.id} passa do canto (${p.x},${p.y})`); if (['pausa', 'camera', 'pit'].includes(p.id) && p.w < 44) mal.push(p.id + ' pequeno'); for (const q of z) if (q !== p && p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h) mal.push(`${p.id} em cima de ${q.id}`); }
  ok(`disposição ${w}x${h} ${JSON.stringify(o)}`, !mal.length, mal.join('; '));
}

// ---------- um condutor que só tem dois polegares ----------
/** Vê a pista com atraso, mexe o polegar com velocidade limitada e a tremer, e não conhece a curva do volante: julga que é proporcional. */
function conduz(track, { settings = {}, k = 0.86, atraso = 0.16, dedo = 520, treme = 2.5, seed = 5, difficulty = 'nenhum', hz = 60 }) {
  const m = mesa(settings), sim = new RaceSim({ track, difficulty, laps: 3, seed, regras: false, players: [{ name: 'Polegar', teamIndex: 1, help: 'nao' }] }), c = sim.cars[0], dt = 1 / hz; m.t.pronto = () => sim.phase === 'race'; let r = seed * 77; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647) - 0.5;
  const G = m.z(settings.acelera === 'sozinho' ? 'trava' : 'gas'), B = m.z('trava'), X0 = 150, Y0 = 290, R = { fora: 0, longe: 0, muros: 0, voltas: [], resets: 0 }; let x = X0, gx = null, pedal = 0, T = 0; const fila = [], inclina = settings.volante === 'inclinar'; let ang = 0; if (!inclina) m.desce(1, X0, Y0); sim.startLights();
  for (; T < 420 && c.lap < 3; T += dt) {
    const v = Math.max(3, c.speed); fila.push([c.s, c.pos.x, c.pos.z, c.heading, v, c.yawRate]); const [s, px, pz, hd, vv, yr] = fila[Math.max(0, fila.length - 1 - Math.round(atraso / dt))]; if (fila.length > 60) fila.shift();
    const L = 8 + vv * (0.36 + atraso), o = track.toWorld(s + L, track.at(track.raceD, s + L)), h1 = hd + yr * atraso, x1 = px + Math.sin(hd) * vv * atraso, z1 = pz + Math.cos(hd) * vv * atraso; let e = Math.atan2(o.x - x1, o.z - z1) - h1; e = Math.atan2(Math.sin(e), Math.cos(e)); const D = Math.max(6, L - vv * atraso), quer = steerFor((2 * Math.sin(e)) / D, vv);
    if (inclina) { ang += clamp(quer * AFINA.grande - ang, -140 * dt, 140 * dt); m.inclina(...volta(ang + 4 + rnd() * treme * 0.35, 58, 90)); }
    else { const alvo = X0 - quer * AFINA.curso + rnd() * treme * 2; x += clamp(alvo - x, -dedo * dt, dedo * dt); if (m.t.volante) m.mexe(1, x, Y0 + rnd() * 8); }
    let lim = 96; for (let q = 0; q < 260; q += 6) { const vc = cornerSpeed(Math.abs(track.at(track.raceK, s + q)), 0) * k, a = brakeDecel(vv) * 0.6 * k; lim = Math.min(lim, Math.sqrt(vc * vc + 2 * a * Math.max(0, q - 10 - vv * atraso))); }
    const novo = vv > lim + 1.5 ? -1 : vv > lim ? 0 : 1; if (novo !== pedal) { pedal = novo; if (settings.acelera === 'sozinho') { if (pedal < 1 && vv > lim + 0.5) { if (!gx) m.desce(2, ...B); gx = B; } else if (gx) { m.sobe(2); gx = null; } } else if (!pedal) { if (gx) m.sobe(2); gx = null; } else { const z = pedal > 0 ? G : B; if (gx) m.mexe(2, ...z); else m.desce(2, ...z); gx = z; } }
    m.t.update(dt, sim.cars); sim.setInput(0, m.t.inputs[0]); sim.update(dt); for (const ev of sim.drainEvents()) { if (ev.type === 'wall' && ev.car === 0) R.muros++; if (ev.type === 'lap' && ev.car === 0) R.voltas.push(ev.time); }
    if (sim.phase !== 'race') continue; const hw = track.at(track.halfWidth, c.s), fora = Math.abs(c.d) - hw; if (!c.onTrack) R.fora += dt; R.longe = Math.max(R.longe, fora); R.erro = (R.erro || 0) + Math.abs(c.d - track.at(track.raceD, c.s)) * dt;
  }
  R.resets = sim.resets; R.erro /= T; R.vib = m.vib.length; m.t.dispose(); return R;
}
const id = opt('pista', 'cabo'), track = getTrack(id.split(',')[0]), diz = (r) => `voltas ${r.voltas.map((x) => x.toFixed(1)).join(' / ') || 'nenhuma'} s; fora da pista ${r.fora.toFixed(1)} s, no máximo ${Math.max(0, r.longe).toFixed(1)} m; muros ${r.muros}; recolocado ${r.resets}; desvio médio da linha ${r.erro.toFixed(2)} m`;
if (tem('varre')) { // só os condutores, com vários valores de uma medida da afinação
  const [ch, vs] = opt('varre').split('='), T = [['certinho', {}], ['criança', { atraso: 0.28, treme: 7, k: 0.74 }], ['a abrir', { k: 0.95, atraso: 0.2, treme: 4 }]].map(([n, o]) => [n, tem('inclinar') ? { ...o, settings: { volante: 'inclinar' } } : o]);
  for (const v of vs.split(',')) { AFINA[ch] = v.includes('/') ? v.split('/').map(Number) : +v; const linha = []; for (const [n, o] of T) { let vt = 0, fora = 0, err = 0, mu = 0, q = 0; for (const pi of id.split(',')) for (const seed of [5, 11, 23]) { const r = conduz(getTrack(pi), { ...o, seed }); vt += r.voltas[1] || 999; fora += r.fora; err += r.erro; mu += r.muros + r.resets * 5; q++; } linha.push(`${n}: volta ${(vt / q).toFixed(1)} fora ${(fora / q).toFixed(1)} s desvio ${(err / q).toFixed(2)} m muros ${(mu / q).toFixed(1)}`); } console.log(`${ch}=${v}`.padEnd(16), linha.join('  |  ')); }
  process.exit(0);
}
const casos = [['condutor certinho', {}, 3], ['criança: 0,28 s de atraso, dedo a tremer', { atraso: 0.28, treme: 7, k: 0.74 }, 8], ['a abrir: 95% da aderência', { k: 0.95 }, 8], ['telemóvel a 30 imagens por segundo', { hz: 30 }, 3], ['acelera sozinho', { settings: { acelera: 'sozinho' }, k: 0.8 }, 6], ['a inclinar o telemóvel', { settings: { volante: 'inclinar' } }, 3], ['criança a inclinar', { settings: { volante: 'inclinar' }, atraso: 0.28, treme: 6, k: 0.74 }, 8]];
for (const [n, o, max] of casos) { const t0 = performance.now(), r = conduz(track, o); ok(`${id}, ${n}`, r.voltas.length >= 2 && r.fora < max && !r.resets, diz(r) + ` (${((performance.now() - t0) / 1000).toFixed(1)} s)`); }
console.log(falhas ? `${falhas} falhas` : 'tudo certo'); process.exit(falhas ? 1 : 0);
