// Cerimónia do pódio em ~8 s: os pilotos saem dos carros e sobem aos degraus, taças, rolha, champanhe e confetes, com planos de câmara de televisão.
//   const pod = await createPodium({ renderer, quality }); pod.start(rows); por quadro: pod.update(dt, time) e desenhar pod.scene com pod.camera
//   rows = [{ position, name, teamIndex, isPlayer, playerIndex }] (1 a 3). pod.done fica true ao fim de DURACAO; depois disso a festa continua em ciclo.
// Tudo é criado e compilado em createPodium: start() só redesenha uma textura e update() não cria objetos.
import { temHdr } from '../render/gl.js';
import * as THREE from 'three';
import { TEAMS } from '../core/config.js';
import { loadLiveryFonts } from '../car/liveries.js';
import { Debris, Sparks } from '../fx/particles.js';
import { criaCede } from './malha.js';
import { carregaLetras, criaAtlas, criaPainel, criaRuido, criaFlocos } from './texturas.js';
import { criaUniformes, criaMaterial, criaLuzes } from './materiais.js';
import { criaPilotos, T } from './pilotos.js';
import { criaParede, criaEstrutura, criaDegraus, criaChao, criaCeu, criaPublico, criaBandeiras, LuzVisivel, Lente } from './cenario.js';
import { Champanhe } from './espuma.js';
import { enquadra } from './planos.js';
import { eMovel, por } from '../render/nivel.js';

export const DURACAO = 8.3;
const NIVEL = { alta: { publico: 260, papel: 900, espuma: 2200, jato: 1 }, media: { publico: 220, papel: 750, espuma: 1800, jato: 0.85 }, baixa: { publico: 170, papel: 560, espuma: 1300, jato: 0.65 }, movel: { publico: 100, papel: 300, espuma: 600, jato: 0.35 } };
const EVENTOS = [['saida', 0], ['entrada', 0], ['trofeus', T.erguer], ['confetes', 3.1], ['rolha', T.rolha], ['champanhe', T.jorro + 0.08]];

const hsv = (c) => { const M = Math.max(c.r, c.g, c.b), m = Math.min(c.r, c.g, c.b); return [M > 0 ? (M - m) / M : 0, M]; };
/** As duas cores mais vivas da equipa, para o painel e as luzes (há equipas quase pretas). */
function vivas(t, a, b) {
  const L = [t.primary, t.secondary, t.accent].map((h) => new THREE.Color(h)), nota = (c) => { const [s, v] = hsv(c); return s * Math.min(1, v * 4) + v * 0.35; }, o = L.slice().sort((x, y) => nota(y) * (y === L[0] ? 1.6 : 1) - nota(x) * (x === L[0] ? 1.6 : 1)); a.copy(o[0]); const v = Math.max(a.r, a.g, a.b, 0.02); a.multiplyScalar(Math.min(6, 0.85 / v));
  b.copy(o[1]); const w = Math.max(b.r, b.g, b.b, 0.02); if (w < 0.12) b.setRGB(1, 0.62, 0.12); else b.multiplyScalar(Math.min(3, 0.95 / w));
}

export async function createPodium({ renderer, quality = 'media' }) {
  const N = por(NIVEL, quality, 'media'), mv = eMovel(quality), cede = criaCede(10), U = criaUniformes(), lixo = [], meu = (o) => (lixo.push(o), o); await Promise.all([carregaLetras(), loadLiveryFonts()]);
  // ---- texturas
  U.uRuido.value = meu(await criaRuido(cede)); await cede(); const flocos = meu(await criaFlocos(cede)); await cede(); U.uPainel.value = meu(await criaPainel(cede, mv ? 0.5 : 1)); await cede(); const atlas = criaAtlas(mv ? 0.5 : 1); meu(atlas.textura); U.uAtlas.value = atlas.textura; await cede();
  // ---- cena
  const scene = new THREE.Scene(); scene.background = null; scene.matrixWorldAutoUpdate = true; const camera = new THREE.PerspectiveCamera(36, 1.6, 0.1, 200); camera.name = 'podio';
  const luzes = criaLuzes(scene, quality), malhas = {}, poe = (o) => { scene.add(o); malhas[o.name] = o; return o; };
  poe(criaParede(U)); poe(criaEstrutura()); await cede(); poe(criaDegraus(U)); poe(criaChao(U)); poe(criaCeu(U)); await cede(); poe(criaPublico(U, N.publico)); const bandeiras = poe(criaBandeiras(U)); await cede();
  const pilotos = await criaPilotos(criaMaterial('ator', U), cede); poe(pilotos.mesh); await cede();
  const champanhe = new Champanhe(U, flocos, N.espuma); poe(champanhe.mesh); const papel = new Debris(N.papel, { confetti: true }); papel.mesh.name = 'confetes'; papel.mesh.receiveShadow = false; poe(papel.mesh); const faiscas = new Sparks(420); faiscas.mesh.name = 'faiscas'; poe(faiscas.mesh); const luz = new LuzVisivel(U); poe(luz.mesh); const lente = new Lente(U, flocos); poe(lente.mesh); await cede();

  // ---- estado
  let t = 0, viva = false, evento = 0, chuva = 0, conta = 0, claro = 0, semente = 5; const rnd = () => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; }; const cores = Array.from({ length: 5 }, () => new THREE.Color()), foco = [0, 0, 0], ordem = [null, null, null], pe = new THREE.Vector3();
  const quando = (a, dt, x) => a < x && a + dt >= x; // o instante x cai neste quadro?

  function confete(n, canhao) {
    for (let i = 0; i < n; i++) {
      const c = cores[Math.floor(rnd() * 5)], s = 0.022 + rnd() * 0.02; let x, y, z, vx, vy, vz;
      if (canhao) { const k = i % 2 ? 1 : -1; x = k * 4.6; y = 0.3; z = 0.9; vx = -k * (1.5 + rnd() * 7); vy = 9 + rnd() * 9; vz = (rnd() - 0.35) * 6; } else { x = (rnd() - 0.5) * 11; y = 6.6 + rnd() * 0.8; z = -2.2 + rnd() * 7.5; vx = (rnd() - 0.5) * 0.8; vy = -0.6 - rnd(); vz = (rnd() - 0.5) * 0.8; }
      papel.spawn(t - rnd() * 0.05, x, y, z, vx, vy, vz, canhao ? 4.5 + rnd() * 2 : 5.5, s, s * 0.62, 1, rnd(), c.r, c.g, c.b, z > 2.6 ? -1 : 0, canhao ? 1.7 : 0.9, 5 + rnd() * 9, 0, 0.4);
    }
  }
  function repuxo(n) { for (let i = 0; i < n; i++) { const k = i % 2 ? 1 : -1; faiscas.spawn(t - rnd() * 0.016, k * 3.15, 0.05, 0.6, (rnd() - 0.5) * 1.5, 6.5 + rnd() * 3.2, (rnd() - 0.5) * 1.5, 0.55 + rnd() * 0.45, 0, 0.012, 9, 0.7); } }

  function espirra(dt) {
    const L = pilotos.lista, esp = U.uEsp.value;
    for (let i = 0; i < 3; i++) {
      const p = L[i]; if (!p.ativo) continue; if (quando(t - dt - p.d, dt, T.rolha)) { champanhe.estoiro(t, p.boca.x, p.boca.y, p.boca.z, p.eixo.x * 1.6, p.eixo.y * 1.6, p.eixo.z * 1.6, 34, 3.4, 0.10); if (i === 0) claro = 1; }
      if (p.jorro <= 0.02 || !dt) continue; champanhe.jato(t, dt, p, p.jorro, N.jato * (t > DURACAO ? 0.7 : 1)); esp[i] = Math.min(0.85, esp[i] + dt * 0.10); esp[3] = Math.min(1, esp[3] + dt * 0.20);
      const a = p.alvo; if (a >= 0 && L[a].ativo) { esp[a] = Math.min(1, esp[a] + dt * 0.32); if (rnd() < dt * 20) { const q = rnd() < 0.5 ? L[a].cabeca : L[a].peito, s = Math.sign(p.x0 - L[a].x0); champanhe.estoiro(t, q.x + s * 0.16, q.y + (rnd() - 0.5) * 0.25, q.z + 0.1, s * 0.5, 0.5, 0.5, 5, 2.2, 0.08); } }
      if (i === 0 && a === -1 && t > T.jorro + 0.35 && rnd() < dt * (t < DURACAO ? 11 : 2)) { const g = rnd(), ang = rnd() * 6.283, r = 0.55 + rnd() * 0.5; lente.poe(t, Math.cos(ang) * r, Math.sin(ang) * r * 0.95, g < 0.75 ? 0.018 + rnd() * 0.04 : 0.10 + rnd() * 0.10, g < 0.75 ? 1.1 + rnd() * 1.2 : 0.8, rnd(), g < 0.75 ? 0 : 1, g < 0.75 ? rnd() * 0.10 : 0.12); }
    }
  }

  const pod = {
    scene, camera, onEvent: null, get t() { return t; }, done: false, duracao: DURACAO, malhas,
    /** Prepara e começa a cerimónia com os classificados (1 a 3), do primeiro para o último. */
    start(rows) {
      const R = [...rows].sort((a, b) => a.position - b.position).slice(0, 3); for (let i = 0; i < 3; i++) { const r = R[i], e = r && (TEAMS[r.teamIndex] || TEAMS[0]); ordem[i] = r ? { lugar: i, teamIndex: TEAMS[r.teamIndex] ? r.teamIndex : 0, name: r.name || e.driver, number: r.number ?? e.number, isPlayer: !!r.isPlayer } : null; }
      pod.reset(); atlas.desenha(ordem); const v = TEAMS[ordem[0]?.teamIndex ?? 0]; vivas(v, U.uCor1.value, U.uCor2.value); cores[0].set(v.primary); cores[1].set(v.secondary); cores[2].set(v.accent); cores[3].set('#ffc93a'); cores[4].copy(U.uCor1.value); for (const c of cores) if (Math.max(c.r, c.g, c.b) < 0.05) c.copy(U.uCor2.value);
      const pares = ordem.filter(Boolean).map((r) => { const e = TEAMS[r.teamIndex]; return [new THREE.Color(e.primary), new THREE.Color(e.secondary)]; }); if (pares.length) bandeiras.userData.cores(pares);
      const humano = ordem.some((r) => r?.isPlayer); for (let i = 0; i < 3; i++) foco[i] = !ordem[i] ? 0 : ordem[i].isPlayer ? 1 : !humano && i === 0 ? 0.45 : 0; viva = true; pilotos.comeca(ordem); pod.update(0);
    },
    /** Uma vez por quadro. O tempo de dentro conta desde start(). */
    update(dt) {
      if (!viva) return; dt = Math.min(0.1, Math.max(0, dt)); t += dt; U.uT.value = t; pilotos.avanca(t, dt); claro *= Math.exp(-dt * 5);
      for (let i = 0; i < 3; i++) { const p = pilotos.lista[i]; if (p.ativo && dt && quando(t - dt, dt, p.L)) claro = Math.max(claro, i === 0 ? 0.9 : 0.4); const f = foco[i] * Math.min(1, t * 4); U.uFoco.value[i] = f; p.chao(pe); luz.foco(i, f, pe.x, pe.y, pe.z); }
      U.uClarao.value = claro * 1.6; luz.uFlash.value = t > 2.0 && t < 4.2 ? 0.85 : 0.3; if (dt) espirra(dt);
      if (dt) { if (quando(t - dt, dt, 3.1)) confete(Math.round(N.papel * 0.36), true); if (quando(t - dt, dt, 6.25)) confete(Math.round(N.papel * 0.16), true); if (t > 3.0) { chuva += dt * N.papel * (t < DURACAO ? 0.13 : 0.08); const n = chuva | 0; chuva -= n; if (n) confete(n, false); } if ((t > 2.25 && t < 3.3) || (t > T.rolha && t < 5.3)) { conta += dt * 230; const n = conta | 0; conta -= n; if (n) repuxo(n); } }
      papel.uT.value = t; faiscas.uniforms.uT.value = t; papel.ring.flush(papel.mesh, t); faiscas.ring.flush(faiscas.mesh, t); champanhe.ring.flush(champanhe.mesh, t); lente.atualiza(t); enquadra(camera, t, claro); lente.asp.value = camera.aspect;
      while (evento < EVENTOS.length && t >= EVENTOS[evento][1]) { const n = EVENTOS[evento++][0]; pod.onEvent?.(n); } if (t >= DURACAO) pod.done = true;
    },
    /** Acaba já (a pessoa carregou numa tecla): done passa a true; a cena continua válida até ser trocada. */
    saltar() { pod.done = true; },
    /** Volta ao princípio e limpa tudo o que voa. Pode ser chamado a qualquer momento. */
    reset() { t = 0; viva = false; pod.done = false; evento = 0; chuva = conta = claro = 0; semente = 5; U.uT.value = 0; U.uEsp.value.fill(0); U.uFoco.value.fill(0); papel.ring.clear(); faiscas.ring.clear(); champanhe.limpa(); lente.limpa(); for (const k of ['confetes', 'faiscas', 'champanhe', 'lente']) malhas[k].visible = false; },
    dispose() { viva = false; scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); pilotos.dispose(); luzes.chave.shadow.map?.dispose(); luzes.chave.dispose(); lixo.forEach((o) => o.dispose()); scene.clear(); },
  };
  await aquece(renderer, scene, camera, pod, U, flocos, cede); return pod;
}

/** Compila todos os programas e envia texturas e geometria, em fatias curtas, para o primeiro quadro não engasgar. */
async function aquece(renderer, scene, camera, pod, U, flocos, cede) {
  const gl = renderer.getContext(), z = renderer.state.buffers.depth, alvo = new THREE.WebGLRenderTarget(32, 20, { type: temHdr(renderer.getContext()) ? THREE.HalfFloatType : THREE.UnsignedByteType }), espera = (ms = 0) => new Promise((r) => setTimeout(r, ms)), objs = []; scene.traverse((o) => { if (o.isMesh) objs.push(o); });
  // o jogo usa profundidade invertida na pista: aqui é sempre a normal, e cada fatia deixa o renderer como o encontrou
  const fatia = (f) => { const inv = z.getReversed(), a = renderer.getRenderTarget(); if (inv) { z.setReversed(false); gl.clearDepth(1); } renderer.setRenderTarget(alvo); try { return f(); } finally { renderer.setRenderTarget(a); if (inv) { z.setReversed(true); gl.clearDepth(0); } } };
  pod.start([0, 1, 2].map((i) => ({ position: i + 1, name: 'APEX', teamIndex: i, isPlayer: i === 0 }))); await espera(); scene.updateMatrixWorld(true);
  { const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), lim = performance.now() + 1500; gl.flush(); while (s && performance.now() < lim && gl.getSyncParameter(s, gl.SYNC_STATUS) !== gl.SIGNALED) await espera(8); if (s) gl.deleteSync(s); } // a gráfica acaba o que tem em fila antes da primeira pergunta síncrona
  for (const k of ['confetes', 'faiscas', 'champanhe']) pod.malhas[k].geometry.instanceCount = 1; // uma instância vazia basta para o primeiro uso
  for (const tx of [U.uRuido.value, flocos, U.uPainel.value, U.uAtlas.value]) { fatia(() => renderer.initTexture(tx)); await espera(); }
  for (const o of objs) { fatia(() => renderer.compile({ traverse: (f) => f(o), traverseVisible: () => {} }, camera, scene)); await espera(); }
  const lim = performance.now() + 15000; while (performance.now() < lim && !objs.every((o) => renderer.properties.get(o.material).currentProgram?.isReady() ?? true)) await espera(8);
  // primeiro uso de cada programa: um objeto de cada vez, num alvo minúsculo (o primeiro leva também a sombra)
  for (const o of objs) { for (const q of objs) q.visible = q === o; fatia(() => { const c = renderer.autoClear; renderer.autoClear = true; renderer.render(scene, camera); renderer.autoClear = c; }); await espera(); }
  for (const o of objs) o.visible = true; alvo.dispose(); pod.reset();
}
