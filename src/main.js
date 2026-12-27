// Integrador: máquina de estados (menu → apresentação → corrida → resultados → repetição) e ciclo principal. Chega depois do menu, que abre sozinho (entrada.js).
import { Medidor } from './medidor.js';
import { preparaPista } from './core/track.js';
import { circuito } from './core/circuits.js';
import { PerspectiveCamera } from 'three';
import { KEYS, TEAMS, setDriver } from './core/config.js';
import { resolveLighting } from './core/lighting.js';
import { createCarState } from './core/carState.js';
import { protege } from './core/protege.js';
import { RaceSim } from './sim/index.js';
import { jogoPronto, emCorrida } from './core/telemovel.js';
import { precarrega } from './core/assets.js';
import * as conta from './core/conta.js';
import { Voltas } from './rede/mundo.js';
import { SafetyCar } from './car/safetycar.js';
import { Recorder } from './sim/recorder.js';
import { aquece } from './sim/aquece.js';
import { KeyboardInput } from './sim/input.js';
import { TouchInput } from './sim/toque.js';
import { Comandos } from './ui/comandos.js';
import { CameraRig, IntroDirector, TvDirector } from './fx/cameras.js';
import { M, loadModules } from './modules.js';
import { orderScene } from './core/order.js';
import { Guia } from './fx/guia.js';
import { Equipa } from './car/equipa.js';
import { APARELHO } from './core/aparelho.js';
import { nomeDe } from './rede/amigos.js';
import { Ponte, grelha } from './rede/ponte.js';
import { diz, semNome } from './core/lingua.js';
import { porta, settings, amigos, ui, abreMenu, fatal } from './entrada.js';
import './ui/paineis.js';

const query = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
const FULL = { x: 0, y: 0, w: 1, h: 1 };
let track = null; // circuito em uso; muda em usaPista()

const G = {
  mode: 'boot', paused: false, time: 0, fps: 60, settings, pipeline: null, ui, audio: null, showroom: null, world: null, worldKey: '',
  sim: null, recorder: null, input: null, visuals: [], rigs: [], fx: null, intro: null, tv: null, views: [], cameras: [], listeners: [], replay: null, endTimer: 0,
};
/** Passa o jogo todo para outro circuito. Só com o mundo parado: nunca a meio de uma construção. */
async function usaPista(id) { const t = await preparaPista(id || 'cabo'); if (t === track) return; track = G.track = t; G.ui.track = t; guard('som', () => G.audio?.novaPista?.()); }
G.amigos = amigos; G.ponte = null; G.aberto = false; // corrida com amigos: sala, ponte entre simulações e menu aberto por cima da corrida (que não pára)
if (query.get('circuito')) settings.circuito = query.get('circuito'); window.__game = G; // para testes automáticos

// Um módulo acessório (efeitos, som, HUD) que falhe não pode parar a corrida: regista o erro e desliga-se.
const broken = new Set();
function guard(name, fn) { if (broken.has(name)) return undefined; try { return fn(); } catch (e) { broken.add(name); console.error(`módulo "${name}" desligado`, e); return undefined; } }

function viewRects(n, split) { return n === 1 ? [FULL] : split === 'vertical' ? [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }] : [{ x: 0, y: 0, w: 1, h: 0.5 }, { x: 0, y: 0.5, w: 1, h: 0.5 }]; }
function fitCamera(cam, rect) { const a = (innerWidth * rect.w) / Math.max(1, innerHeight * rect.h); if (Math.abs(cam.aspect - a) > 1e-4) { cam.aspect = a; cam.updateProjectionMatrix(); } }
function resize() { G.pipeline?.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, APARELHO.movel ? 2 : 1.5)); for (const v of G.views) fitCamera(v.camera, v.rect); }

// ---------- menu ----------
async function toMenu() {
  if (G.ponte) amigos.sala?.envia({ t: 'sair' }); G.mode = 'menu'; G.paused = false; clearRace();
  const escolha = porta.menu || abreMenu(); porta.menu = null; // o primeiro menu já está aberto desde a entrada (entrada.js) e pode até já ter resposta
  if (!porta.escolheu) { guard('som', () => { G.audio.stopRace(); G.audio.menuMusic(true); }); vista(porta.vista); }
  const { partida = null, ...escolhas } = await escolha; Object.assign(settings, escolhas);
  clearTimeout(prepara.t); await startRace(settings.session, null, partida);
}
/** O menu mudou de ecrã, de carro ou de opções. */
function vista(v) { if (G.mode !== 'menu') return; if (G.showroom) mostraGaragem(v); else garagem().catch(avaria); prepara(v.settings, v.screen); }
function mostraGaragem({ teams, screen }) {
  G.showroom.setPlayers(teams); const r = teams.length === 1 ? [FULL] : [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }]; G.views = teams.map((_, i) => ({ camera: G.showroom.cameras[i], rect: r[i], scene: G.showroom.scene })); for (const v of G.views) fitCamera(v.camera, v.rect);
  if (APARELHO.movel) { const c = G.showroom.cameras[0], sobe = { titulo: 0.07, carros: 0.09 }[screen] || 0; c.zoom = screen === 'carros' ? 0.84 : 1; c.setViewOffset(innerWidth, innerHeight, 0, sobe * innerHeight, innerWidth, innerHeight); } // telemóvel: o carro sobe e encolhe para caber entre os botões
}
let aGaragem = null, estudio = null;
/** Carro em 3D atrás do menu. Constrói-se já com o menu a funcionar e aparece quando está pronto. Se entretanto carregarem em "Ir para a grelha", fica para a volta. */
async function garagem() {
  if (!G.showroom && G.mode === 'menu') await (aGaragem ??= (async () => {
    estudio ??= await M.createShowroom({ renderer: G.pipeline.renderer, quality: APARELHO.movel ? 'movel' : 'alta' }); if (G.mode !== 'menu') return; estudio.setPlayers(porta.vista.teams);
    let pronta = true; try { pronta = await G.pipeline.prewarm(estudio.scene, estudio.cameras[0], { vale: () => G.mode === 'menu' }); } catch (e) { console.warn('garagem: pré-compilação', e.message); } if (pronta) { G.showroom = estudio; marca('garagem'); }
  })().finally(() => { aGaragem = null; }));
  if (G.showroom && G.mode === 'menu') mostraGaragem(porta.vista);
}

// ---------- preparação da corrida ----------
// Nível do mundo e dos carros: o escolhido ou, em automático, o que este portátil aguenta com 1 ou 2 vistas.
const nivelMundo = (o) => (APARELHO.movel ? 'movel' : o.quality !== 'auto' ? o.quality : o.players.length > 1 ? 'baixa' : 'media');
let querem = '', obra = null; // mundo pedido por último; construção em curso (pode ter começado ainda no menu)
async function ensureWorld(o = settings) {
  const q = nivelMundo(o), pista = o.circuito || 'cabo', key = `${pista}|${o.sky}|${q}`; querem = key; while (obra) await obra; // a que estiver a meio e já não servir pára sozinha
  if (querem !== key || (G.world && G.worldKey === key)) return;
  obra = constroi(pista, o.sky, q, key).finally(() => { obra = null; }); await obra;
}
async function constroi(pista, sky, q, key) {
  const vale = () => querem === key;
  if (track?.id !== pista) await usaPista(pista);
  G.world?.dispose(); G.world = null; G.fx?.dispose(); G.fx = null; for (const v of G.visuals) v.dispose(); G.visuals = [];
  const lighting = resolveLighting(sky);
  const world = await M.createWorld({ track, renderer: G.pipeline.renderer, quality: q, lighting, vale, onProgress: (f, t) => { G.obraEm = [0.05 + f * 0.6, t]; if (G.mode === 'loading') G.ui.setLoading(...G.obraEm); } });
  if (!world) { G.worldKey = ''; return; } G.pipeline.setLighting(lighting); G.pipeline.attach(world.scene);
  G.fx = guard('efeitos', () => M.createEffects({ scene: world.scene, renderer: G.pipeline.renderer, track, lighting, quality: q }));
  G.world = world; G.worldKey = key; G.lighting = lighting; buildVisuals(TEAMS.map((_, i) => ({ teamIndex: i, isPlayer: i < 2 })), q); if (!await compila(vale)) G.worldKey = '';
}
/** Compila todos os materiais em paralelo, sem bloquear a página. */
async function compila(vale) {
  const cam = new PerspectiveCamera(60, 1.6, 0.1, 4000), t = track.toWorld(0, 0, {}, 2); cam.position.set(t.x, t.y, t.z); cam.updateMatrixWorld(); G.visuals.forEach((v, i) => { const g = track.gridSlot(i); v.root.position.set(g.x, g.y, g.z); });
  // o que começa escondido (versões de longe, marcas, vórtices) também se compila agora, para não parar a meio da corrida
  const ocultos = []; G.world.scene.traverse((o) => { if (!o.visible && (o.isMesh || o.isGroup)) { ocultos.push(o); o.visible = true; } });
  try { return await G.pipeline.prewarm(G.world.scene, cam, { vale }); } catch (e) { console.warn('pré-compilação', e.message); return true; } finally { for (const o of ocultos) o.visible = false; }
}
/** No menu: assim que o carro aparece e se sabe quantos jogam, vai preparando o circuito escolhido e o pódio. Quando se carrega em "Ir para a grelha" já está quase tudo feito. */
function prepara(o, ecra) {
  clearTimeout(prepara.t); prepara.t = setTimeout(async () => { // com um mundo já feito espera mais: pode estar só a passar os circuitos
    const vez = prepara.t, segue = () => G.mode === 'menu' && vez === prepara.t; try { await garagem(); if (!APARELHO.movel && /^(titulo|jogadores)$/.test(ecra)) return void (!G.world && segue() && await preparaPista(o.circuito)); if (segue()) await ensureWorld(o); if (segue()) await preparaPodio(o); } catch (e) { console.warn('preparação', e); }
  }, G.world ? 1600 : 300);
}

function clearRace() { G.ponte?.dispose(); G.ponte = null; G.aberto = false; G.guia?.dispose(); G.guia = null; G.equipa?.dispose(); G.equipa = null; G.sc?.dispose(); G.sc = null; G.input?.dispose(); G.input = null; G.sim = null; G.recorder = null; G.rigs = []; G.replay = null; G.endTimer = 0; guard('efeitos', () => G.fx?.reset()); }

function buildVisuals(cars, q) { // reaproveita os carros entre corridas; só muda equipa/número
  cars.forEach((c, i) => { if (G.visuals[i]) { if (G.visuals[i].teamIndex !== c.teamIndex || G.visuals[i].number !== TEAMS[c.teamIndex].number) G.visuals[i].setTeam(c.teamIndex); G.visuals[i].isPlayer = c.isPlayer; } else { G.visuals[i] = M.createCarVisual(c.teamIndex, { isPlayer: c.isPlayer, quality: q }); G.world.scene.add(G.visuals[i].root); } });
  G.visuals.forEach((v, i) => { v.root.visible = i < cars.length; }); // sem adversários, os outros carros ficam escondidos
  const roots = G.visuals.map((v) => v.root); orderScene(G.world.parts, roots); G.pipeline.setCars?.(roots);
}

/** session: 'treino', 'quali' ou 'corrida'; grid: teamIndex por ordem de partida (sai da qualificação); partida: a que a sala de amigos abriu. */
async function startRace(session = 'corrida', grid = null, partida = null) {
  G.session = session; G.grid = grid; if (partida) amigos.feita = partida.n; if (G.mode === 'menu') { G.views = []; estudio?.dorme(); }
  G.mode = 'loading'; guard('som', () => G.audio.menuMusic(false)); if (!obra && !(G.world && G.worldKey.startsWith(settings.circuito + '|'))) { clearRace(); G.world?.dispose(); G.world = null; G.worldKey = ''; G.fx?.dispose(); G.fx = null; for (const v of G.visuals) v.dispose(); G.visuals = []; } G.ui.showLoading(circuito(settings.circuito)); G.ui.setLoading(...(obra && G.obraEm || [0.02, diz('A abrir o circuito')])); await nextFrame();
  clearRace(); G.pipeline.setQuality(settings.quality, settings.players.length); await aGaragem?.catch(() => {}); marca('…'); await ensureWorld(); marca('mundo'); // o pódio, se não ficou feito no menu, faz-se quando for preciso (goPodio): ninguém espera por ele para começar a correr
  G.ui.setLoading(0.8, diz('Os carros vão para a grelha')); await nextFrame();
  const n = settings.players.length, quem = settings.players.map((p) => { const d = setDriver(p.teamIndex, p.pilot); return { ...p, name: semNome(p.name) ? d.short : p.name }; }); // sem nome próprio, fica o do piloto
  if (partida) { G.ponte = new Ponte(amigos.sala, partida, { aoPartir: marcaPartida }); for (const p of partida.lista) if (p.m !== amigos.sala.eu) { const d = setDriver(p.eq, p.pi); quem.push({ name: p.nome || d.short, teamIndex: p.eq, pilot: p.pi, remoto: true }); } }
  G.sim = new RaceSim({ track, laps: settings.laps, difficulty: settings.difficulty, players: quem, seed: partida?.seed ?? (Date.now() / 1000) | 0, session, grid: partida ? grelha(partida) : grid, regras: settings.regras !== 'livre', rede: G.ponte });
  G.voltas = new Voltas(G.sim, { circuito: track.id, pessoas: quem.slice(0, n), regras: settings.regras !== 'livre' }, G.voltas);
  G.recorder = new Recorder(G.sim, { hz: 30 }); buildVisuals(G.sim.cars, nivelMundo(settings));
  G.equipa = guard('mecânicos', () => new Equipa(G.world.scene, G.sim)); G.sc = guard('safety car', () => new SafetyCar(G.world.scene, G.sim));
  { const quem = settings.players.map((p, i) => (p.help === 'linha' ? i : -1)).filter((i) => i >= 0); if (quem.length) G.guia = guard('guia', () => new Guia(G.world.scene, track, G.sim, quem)); }
  G.input = APARELHO.movel ? new TouchInput(KEYS, { settings, desenho: new Comandos($('ui')), quali: session === 'quali', pronto: () => G.sim.phase === 'race' || G.sim.phase === 'finished' }) : new KeyboardInput(KEYS, { players: n });
  if (APARELHO.movel) G.input.onPress((p, action) => { if (action === 'pausa') pause(); });
  G.input.onPress((p, action) => { if (G.mode !== 'race' || G.paused || G.aberto) return; if (action === 'camera') { const m = G.rigs[p]?.nextMode(); if (m) guard('interface', () => G.ui.flash(p, m, 'camera')); } if (action === 'reset') G.sim.resetCar(p); if (action === 'pit') G.sim.askPit(p); });
  const rects = viewRects(n, settings.split);
  G.rigs = rects.map((r) => new CameraRig(track, (innerWidth * r.w) / (innerHeight * r.h)));
  G.raceViews = rects.map((rect, i) => ({ camera: G.rigs[i].camera, rect, speed: 0, onBefore: (cam) => prepareCars(cam, i, G.rigs[i].isCockpit) }));
  for (const v of G.raceViews) fitCamera(v.camera, v.rect);
  marca('carros'); try { await aquece(track); } catch (e) { console.warn('ensaio', e.message); } await warmup(); marca('aquecimento');
  guard('som', () => { G.audio.setVolume(settings.volume); G.audio.startRace(G.sim.cars, { players: n }); });
  G.ui.setLoading(1, diz('Pronto')); await nextFrame(); G.ui.hideAll(); if (partida && !entraNaCorrida(partida)) return; if (G.sim.timed) { G.mode = 'intro'; goGrid(); } else goIntro();
}

/** Desenha a cena de vários pontos da pista atrás do ecrã de carregamento: compila shaders e envia texturas já, para não haver engasgos em corrida. */
async function warmup() {
  G.sim.update(0); G.sim.cars.forEach((c, i) => G.visuals[i].update(c, 0.016));
  const N = 8, p = {}, q = {}; while (G.world.parts.road.tex?.nitidez?.aplica()); // as texturas nítidas que já chegaram
  for (let k = 0; k < N; k++) {
    G.views = G.raceViews;
    G.raceViews.forEach((v, i) => { const s = ((k + i * 0.5) / N) * track.length; track.toWorld(s, 0, p, 1.7); track.toWorld(s + 30, 0, q, 1); v.camera.position.set(p.x, p.y, p.z); v.camera.lookAt(q.x, q.y, q.z); v.camera.updateMatrixWorld(); });
    if (k === N - 1) G.rigs.forEach((r, i) => { r.reset(G.sim.cars[i]); r.update(0.016, G.sim.cars[i], G.visuals[i], {}); });
    G.cameras.length = 0; for (const v of G.views) G.cameras.push(v.camera); G.world.update(0, G.time, G.cameras);
    draw(0.016); G.ui.setLoading(0.84 + (k / N) * 0.15, diz('A aquecer os pneus')); await nextFrame();
  }
}

const prep = { cockpit: false, maxLod: 2, height: 1080 };
function prepareCars(camera, viewIndex, cockpit) { G.guia?.prepara(G.mode === 'race' || G.mode === 'loading' ? viewIndex : -1); prep.height = $('cena').height * (viewIndex >= 0 ? G.raceViews[viewIndex].rect.h : 1); for (let i = 0; i < G.visuals.length; i++) { if (!G.visuals[i].root.visible) continue; prep.cockpit = cockpit && i === viewIndex; G.visuals[i].prepareForView(camera, prep); } }

// ---------- fases ----------
function setViews(views) { G.views = views; for (const v of views) fitCamera(v.camera, v.rect); }

function goIntro() {
  G.mode = 'intro'; G.intro = new IntroDirector(track); setViews([{ camera: G.intro.camera, rect: FULL, speed: 0, onBefore: (c) => prepareCars(c, -1, false) }]);
  guard('interface', () => G.ui.showIntro({ laps: settings.laps, cars: G.sim.cars, order: G.sim.order }));
  if (G.ponte) { quemFalta(); if (G.ponte.t0) goGrid(); }
  if (query.has('skip')) goGrid();
}
// ---------- corrida com amigos ----------
/** Jogo carregado. Se entretanto a sala já vai noutra corrida (ou em nenhuma), segue-a e devolve false. */
function entraNaCorrida(partida) {
  const p = amigos.sala?.estado?.partida; if (p?.n !== partida.n) { const c = amigos.chamada; if (c) recomecaAmigos(c); else toMenu(); return false; } G.ponte.pronto(); return true;
}
/** A sala marcou a hora das luzes: deixa a apresentação um instante antes. */
function marcaPartida(t0) { const p = G.ponte; setTimeout(() => { if (G.ponte === p) goGrid(); }, Math.max(0, t0 - p.agora() - 1300)); }
function recomecaAmigos(p) { G.ui.closeAsk?.(); G.replay = null; const S = amigos.sala, ajudas = settings.players.map((x) => x.help); Object.assign(settings, p.def, { players: p.lista.filter((q) => q.m === S.eu).map((q, i) => ({ name: q.nome || diz`Jogador ${i + 1}`, teamIndex: q.eq, pilot: q.pi, help: ajudas[i] || 'linha' })) }); startRace('corrida', null, p); }
let naPista = new Map();
amigos.aoMudar = (e) => {
  const c = amigos.chamada; if (!G.ponte || G.mode === 'menu' || G.mode === 'loading') { naPista.clear(); if (c && G.mode === 'menu' && G.ui.menu && G.ui.menu.screen !== 'sala') G.ui.menu.partida(c); return; } // (quem está a trocar de carro quando o líder começa também vai)
  if (c) return recomecaAmigos(c);
  if (!e.partida && G.mode === 'intro') return toMenu(); if (G.mode === 'intro') return quemFalta(e);
  for (const p of G.ponte.partida.lista) { if (!p.m || p.m === amigos.sala.eu) continue; const la = !!amigos.sala.de(p.m)?.pista, era = naPista.get(p.eq); naPista.set(p.eq, la); if (era !== undefined && era !== la && G.mode === 'race') for (let i = 0; i < settings.players.length; i++) guard('interface', () => G.ui.flash(i, la ? diz`${nomeDe(p)} voltou` : diz`${nomeDe(p)} saiu`, 'info', la ? '' : diz('O computador conduz por agora'))); }
};
function quemFalta(e = amigos.sala?.estado) { if (!G.ponte || !e?.partida) return; const l = e.membros.filter((m) => m.ligado && !m.pronto && e.partida.lista.some((p) => p.m === m.id)).map((m) => nomeDe(m.pilotos[0])); G.ui.espera(e.partida.t0 ? diz('Vai começar!') : l.length ? diz`À espera de ${l.join(', ').replace(/, ([^,]+)$/, diz(' e $1'))}` : diz('Vai começar!')); }
/** Menu por cima da corrida: os outros continuam, por isso o carro fica entregue ao computador até voltar. */
async function pausaAmigos() {
  const { sim } = G; G.aberto = true; G.input?.clear?.(); for (let p = 0; p < sim.locais; p++) if (!sim.cars[p].finished) sim.autopilot(p, true);
  const c = await G.ui.showPause(G.session, true); if (G.sim !== sim) return; G.aberto = false; for (let p = 0; p < sim.locais; p++) if (!sim.cars[p].finished) sim.autopilot(p, false); if (c === 'pista') sim.resetCar(0); else if (c === 'menu') toMenu();
}

function goGrid() {
  if (G.mode !== 'intro' || (G.ponte && !G.ponte.t0)) return; if (G.ponte && G.ponte.t0 - G.ponte.agora() > 2200) return;
  G.mode = 'race'; guard('interface', () => G.ui.hideIntro()); setViews(G.raceViews); G.rigs.forEach((r, i) => r.reset(G.sim.cars[i]));
  guard('interface', () => G.ui.startHUD(G.raceViews.map((v, i) => ({ playerIndex: i, carId: i, rect: v.rect })), G.sim));
  if (query.has('autopilot')) settings.players.forEach((_, i) => G.sim.autopilot(i, true));
  if (G.ponte) naPista = new Map(G.ponte.partida.lista.map((p) => [p.eq, !!amigos.sala.de(p.m)?.pista])); // quem está em pista à partida
  if (!G.ponte) G.sim.startLights(); // com amigos, as luzes acendem à hora marcada pela sala
  emCorrida(); conta.partida({ circuito: track.id, jogadores: settings.players.length, juntos: G.ponte ? G.ponte.partida.lista.filter((p) => p.m).length : 0 });
}

const PORQUE = { limites: diz('Saídas de pista a mais'), partida: diz('Falsa partida'), batida: diz('Causaste uma batida'), flagPass: diz('Ultrapassaste com bandeira'), flagSpeed: diz('Não abrandaste com bandeira'), blue: diz('Não deixaste passar') };
const AVISOS = {
  limits: (e) => (e.n === 0 ? [diz('Volta anulada'), 'perdido', diz('Saíste da pista')] : e.n === 3 ? [diz('Bandeira preta e branca'), 'perdido', diz('À próxima são 5 segundos')] : e.n < 3 ? [diz('Fora da pista!'), 'perdido', diz`Aviso ${e.n} de 3`] : null),
  penalty: (e) => [diz`+${e.time} segundos`, 'perdido', PORQUE[e.why] || ''],
  wing: () => [diz('Asa partida!'), 'perdido', diz('O carro vira pior')], puncture: () => [diz('Pneu rebentado!'), 'perdido', ''], newCar: () => [diz('Carro novo!'), 'ultrapassagem', ''],
  pitGo: (e) => (e.time ? [diz`Paragem em ${e.time.toFixed(1)} s`, 'ultrapassagem', diz('Rodas e asa novas')] : [diz('Boa volta!'), 'info', '']),
};
// avisos para toda a gente ao mesmo tempo
const TODOS = {
  safetyCar: { deployed: ['Safety car!', 'perdido', diz('Devagar e sem ultrapassar')], ending: [diz('O safety car vai sair'), 'info', diz('Prepara-te')], green: [diz('Bandeira verde!'), 'ultrapassagem', diz('A fundo!')] },
  redFlag: { out: [diz('Bandeira vermelha!'), 'perdido', diz('Corrida parada')], grid: [diz('Voltam todos à grelha'), 'info', diz('Carros reparados, mesma ordem')] },
};
function onEvents(events) {
  for (const e of events) {
    if (e.type !== 'gear' && e.type !== 'sector') INFO.evento = e.type;
    if (e.type === 'lap') G.voltas?.volta(e);
    if (e.type === 'light') { G.world.setLights(e.n); guard('interface', () => G.ui.setLights(e.n)); }
    else if (e.type === 'go' && e.session) G.world.setLights(0);
    else if (e.type === 'go') { G.world.setLights(-1); guard('interface', () => G.ui.setLights(-1)); }
    else if (e.type === 'raceOver' && !G.endTimer) { G.endTimer = G.sim.timed ? 2.5 : 4; conta.acabou(); }
    else if (AVISOS[e.type] && e.car < settings.players.length) { const m = AVISOS[e.type](e); if (m) guard('interface', () => G.ui.flash(e.car, ...m)); }
    const geral = TODOS[e.type]?.[e.phase]; if (geral) for (let i = 0; i < settings.players.length; i++) guard('interface', () => G.ui.flash(i, ...geral));
    if (e.type === 'redFlag' && e.phase === 'grid') G.rigs.forEach((r, i) => r.reset(G.sim.cars[i]));
    if (e.type === 'penalty' && e.other >= 0 && e.other < settings.players.length) guard('interface', () => G.ui.flash(e.other, `${G.sim.cars[e.car].name}: +${e.time} s`, 'info', diz('Culpa na batida')));
    guard('som', () => G.audio.event(e));
  }
}

/** Cerimónia do pódio: criada e compilada uma vez, de preferência ainda no menu. */
let obraPodio = null;
async function preparaPodio(o = settings) { while (obra) await obra; if (!obraPodio) { obraPodio = fazPodio(o); obra = obraPodio.finally(() => { obra = null; }); } await obraPodio; }
async function fazPodio(o) {
  try { const { createPodium } = await import('./podio/index.js'), p = await createPodium({ renderer: G.pipeline.renderer, quality: nivelMundo(o) }); p.onEvent = (n) => guard('som', () => G.audio.podio(n)); try { await G.pipeline.prewarm?.(p.scene, p.camera); } catch (e) { console.warn('pódio: pré-compilação', e.message); } G.podio = p; } catch (e) { console.warn('pódio desligado', e); }
}
function goPodio() {
  if (G.aberto) { G.aberto = false; G.ui.closeAsk?.(); }
  const rows = G.session === 'corrida' ? G.sim.results().filter((r) => !r.retired).slice(0, 3) : []; if (!rows.length) return goResults();
  if (!G.podio) { // primeira corrida de quem não esperou no menu: dois segundos de espera, uma só vez
    if (G.podio === null) return goResults(); const S = G.sim; G.mode = 'loading'; G.ui.hideAll(); G.ui.showLoading(circuito(settings.circuito)); G.ui.setLoading(0.5, diz('A preparar o pódio'));
    return void preparaPodio().then(() => { G.podio ??= null; if (G.mode === 'loading' && G.sim === S) goPodio(); });
  }
  try { G.podio.start(rows); } catch (e) { console.error(e); return goResults(); }
  G.mode = 'podio'; setViews([{ camera: G.podio.camera, rect: FULL, speed: 0, scene: G.podio.scene }]); guard('interface', () => G.ui.showPodium(rows, () => { if (G.mode !== 'podio') return; guard('interface', () => G.ui.hidePodium()); goResults(); }));
}
async function goResults() {
  G.mode = 'results'; G.tv = new TvDirector(track); G.replay = null; setViews([tvView()]);
  const choice = await G.ui.showResults(G.sim.results(), { laps: settings.laps, canReplay: G.recorder.duration > 5, session: G.session, locais: G.sim.locais, juntos: G.ponte ? (amigos.sala?.souLider ? 'lider' : 'amigo') : '', mundo: G.voltas });
  if (choice === 'mundo') { await G.ui.showMundo(G.voltas.circuito, G.voltas.lista); if (G.mode === 'results') goResults(); return; }
  if (choice === 'outra') { const n = amigos.feita; amigos.sala?.comeca(); setTimeout(() => { if (G.mode === 'results' && amigos.feita === n) goResults(); }, 4000); return; } // a corrida nova abre quando a sala a anunciar; sem resposta, voltam os resultados
  if (choice === 'corrida') return startRace('corrida', G.sim.results().map((r) => r.teamIndex));
  if (choice === 'replay') return goReplay();
  return choice === 'restart' ? startRace(G.session, G.grid) : toMenu();
}
function tvView() { return { camera: G.tv.camera, rect: FULL, speed: 0, onBefore: (c) => prepareCars(c, -1, false) }; }

function goReplay() {
  if (!G.audio.racing) guard('som', () => G.audio.startRace(G.sim.cars, { players: settings.players.length })); // o pódio calou os motores
  G.mode = 'replay'; G.ui.hideAll(); G.tv = new TvDirector(track); setViews([tvView()]); guard('efeitos', () => G.fx.reset());
  G.replay = { t: 0, states: G.sim.cars.map((c) => createCarState(c.id, c.teamIndex, { name: c.name, isPlayer: c.isPlayer, playerIndex: c.playerIndex })) };
  guard('interface', () => G.ui.showReplayBar(true));
}
function endReplay() { if (G.mode !== 'replay') return; guard('interface', () => G.ui.showReplayBar(false)); G.replay = null; goResults(); }

async function pause() {
  if (G.mode !== 'race' || G.paused || G.aberto) return; if (G.ponte) return pausaAmigos();
  G.paused = true; guard('som', () => G.audio.setPaused(true));
  const c = await G.ui.showPause(G.session); G.paused = false; guard('som', () => G.audio.setPaused(false));
  if (c === 'pista') G.sim?.resetCar(0); else if (c === 'restart') startRace(G.session, G.grid); else if (c === 'quali') startRace('quali'); else if (c === 'corrida') startRace('corrida', G.session === 'quali' ? G.sim.results().map((r) => r.teamIndex) : null); else if (c === 'menu') toMenu();
}

// ---------- ciclo ----------
let acesa = false; // a imagem 3D só aparece (index.html) a partir do primeiro quadro que é para ver: garagem ou corrida
function draw(dt) { if (!acesa && G.mode !== 'loading') { acesa = true; $('cena').classList.add('acesa'); } G.pipeline.render(G.world && G.mode !== 'menu' ? G.world.scene : G.showroom.scene, G.views, dt, G.time); }

function stepWorld(dt, cars, events) {
  for (let i = 0; i < cars.length; i++) G.visuals[i].update(cars[i], dt);
  G.cameras.length = 0; for (const v of G.views) G.cameras.push(v.camera);
  G.world.update(dt, G.time, G.cameras); guard('efeitos', () => G.fx.update(dt, G.time, cars, events, G.cameras));
}
function hear(dt, cars) {
  G.listeners.length = G.views.length;
  for (let i = 0; i < G.views.length; i++) {
    const c = G.views[i].camera, l = (G.listeners[i] ||= { position: c.position, forward: c.position.clone(), up: c.position.clone(), carId: -1, interior: false });
    l.position = c.position; c.getWorldDirection(l.forward); l.up.set(0, 1, 0).applyQuaternion(c.quaternion);
    const own = G.mode === 'race'; l.carId = own ? i : -1; l.interior = own && G.rigs[i].isCockpit;
  }
  guard('som', () => G.audio.update(dt, cars, G.listeners));
}
const NONE = [];

const modes = {
  menu(dt) { if (!G.showroom || !G.views.length) return; G.showroom.update(dt, G.time); draw(dt); }, // enquanto a garagem não chega, o menu fica sobre o fundo da página
  intro(dt) {
    G.sim.update(dt); G.ponte?.passo(); const cars = G.sim.cars, over = G.intro.update(dt, cars); onEvents(G.sim.drainEvents());
    stepWorld(dt, cars, NONE); hear(dt, cars); draw(dt); if (over) { if (G.ponte) { G.intro = new IntroDirector(track); G.views[0].camera = G.intro.camera; fitCamera(G.intro.camera, FULL); } else goGrid(); }
  },
  race(dt) {
    if (G.paused) return draw(0);
    const { sim, input } = G; input.update(dt, sim.cars);
    for (let p = 0; p < settings.players.length; p++) sim.setInput(p, input.inputs[p]);
    sim.update(dt); G.ponte?.passo(); const events = sim.drainEvents(); onEvents(events); G.voltas?.passo(); if (sim.phase === 'race' && !sim.cars[0].finished) conta.anda(dt, sim.cars[0].speed); G.equipa?.update(dt); G.sc?.update(dt); if (G.session === 'corrida') G.recorder.capture(dt);
    for (let p = 0; p < G.rigs.length; p++) { const c = sim.cars[p]; G.rigs[p].update(dt, c, G.visuals[p], { lookBack: input.pressed(p, 'look') }); G.raceViews[p].speed = Math.min(1, c.speed / 92); }
    stepWorld(dt, sim.cars, events); hear(dt, sim.cars); guard('interface', () => G.ui.updateHUD(dt, sim, { fps: G.fps, cameras: G.cameras })); draw(dt);
    if (G.endTimer > 0 && (G.endTimer = Math.max(G.endTimer - dt, sim.festa ? 0.6 : 0)) <= 0) goPodio(); // o pódio espera pelos piões do vencedor
  },
  podio(dt) { G.sim.update(dt); G.ponte?.passo(); G.sim.drainEvents(); G.podio.update(dt, G.time); draw(dt); if (G.podio.done) G.ui.endPodium(); },
  results(dt) { const { sim } = G; sim.update(dt); G.ponte?.passo(); const ev = sim.drainEvents(); G.tv.update(dt, sim.cars, sim.order[0]); stepWorld(dt, sim.cars, ev); hear(dt, sim.cars); draw(dt); },
  replay(dt) {
    const r = G.replay; r.t += dt; if (G.ponte) { G.sim.update(dt); G.ponte.passo(); G.sim.drainEvents(); } if (r.t >= G.recorder.duration) return endReplay();
    G.recorder.applyTo(r.states, r.t); G.tv.update(dt, r.states, 0); stepWorld(dt, r.states, NONE); hear(dt, r.states); draw(dt);
  },
};
let last = performance.now(), nitido = 0;
// Em pausa, ou com o menu esquecido há 45 s, chegam 10 imagens por segundo: o computador arrefece e a corrida seguinte começa com folga.
let mexeu = performance.now(); for (const n of ['keydown', 'pointermove', 'pointerdown', 'focus']) addEventListener(n, () => { mexeu = performance.now(); }, { capture: true, passive: true });
function tick(now) {
  requestAnimationFrame(tick); if (G.pipeline?.ritmo?.salta(now)) return; // telemóveis: cadência certa em ecrãs de 90 e 120 Hz
  if ((G.paused || ((G.mode === 'menu' || G.mode === 'results') && now - mexeu > 45000)) && now - last < 100) return;
  if (now - nitido > 400 && G.world && (G.mode === 'intro' || G.mode === 'results' || (G.mode === 'race' && G.paused))) { nitido = now; G.world.parts.road.tex?.nitidez?.aplica(); } // as que chegarem depois entram quando ninguém conduz
  G.input?.ativa?.(G.mode === 'race' && !G.paused && !G.aberto); // só no telemóvel: comandos à vista enquanto se conduz
  const raw = (now - last) / 1000; last = now; const dt = Math.min(0.1, Math.max(0, raw)); G.time += dt; if (raw > 0) G.fps += (1 / raw - G.fps) * 0.05;
  if (porta.rotacao?.alto) { medidor.t = medidor.n = 0; return; } // telemóvel ao alto: o jogo inteiro fica parado atrás do aviso
  if (G.mode !== 'race' || G.paused) { medidor.t = medidor.n = 0; modes[G.mode]?.(dt); return; }
  const a = performance.now(); INFO.evento = ''; modes.race(dt); medidor.quadro(raw * 1000, performance.now() - a, INFO);
}
const casa = /^(127\.0\.0\.1|localhost)$/.test(location.hostname), medidor = new Medidor(import.meta.env?.PROD && casa && !navigator.webdriver);
const INFO = { evento: '', dados: () => { const s = G.pipeline?.stats || {}; return { versao: import.meta.env?.VITE_VERSAO || '', pista: track.id, sessao: G.session, jogadores: settings.players.length, volta: G.sim?.cars[0]?.lap, tela: [innerWidth, innerHeight, devicePixelRatio], nivel: s.quality, escala: +(s.scale || 0).toFixed(2), gpu: +(s.gpuMs || 0).toFixed(1), chamadas: G.pipeline?.info?.calls }; } };

// ---------- arranque ----------
function bindGlobal() {
  addEventListener('resize', resize); if (APARELHO.movel) bindMovel();
  addEventListener('keydown', (e) => {
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { if (G.mode === 'race' && !G.paused) { e.preventDefault(); pause(); } else if (G.mode === 'replay') endReplay(); }
    else if (G.mode === 'intro' && !e.repeat && /^(Space|Enter)$/.test(e.code)) { e.preventDefault(); goGrid(); }
  });
  document.addEventListener('visibilitychange', () => { if (G.ponte) document.hidden ? G.ponte.sai() : G.ponte.volta(); else if (document.hidden) pause(); });
  protege(G);
  const wake = () => guard('som', async () => { await G.audio.init(); G.audio.resume(); G.audio.setVolume(settings.volume); if (G.mode === 'menu') G.audio.menuMusic(true); });
  addEventListener('pointerdown', wake, { once: true }); addEventListener('keydown', wake, { once: true }); if (porta.tocou) wake(); // já tinham tocado antes de o motor chegar
}
function bindMovel() {
  addEventListener('pointerup', () => { if (G.mode === 'intro' && G.intro) goGrid(); }); // não 'click': o Safari só o manda a botões
  addEventListener('click', (e) => { if (G.mode === 'replay' && e.target.closest?.('.sair')) endReplay(); });
  for (const n of ['gesturestart', 'contextmenu']) addEventListener(n, (e) => e.preventDefault()); // nem ampliar com dois dedos nem menu ao carregar muito tempo
}
const T0 = performance.now(), marca = (n) => console.log(`tempo ${n}: ${Math.round(performance.now() - marca.t)} ms (total ${((marca.t = performance.now()) - T0) / 1000 | 0} s)`); marca.t = T0;
async function boot() {
  await loadModules(); marca('módulos'); G.audio = new M.AudioSystem(); G.pipeline = new M.RenderPipeline($('cena'), { quality: 'auto' }); bindGlobal(); resize();
  const auto = query.has('auto'); if (auto) { // arranque direto para testes: ?auto&players=2&sky=sunset&laps=3&split=vertical&skip&autopilot
    const n = +(query.get('players') || 2); settings.players.length = Math.min(2, n);
    for (const k of ['sky', 'split', 'difficulty', 'quality']) if (query.get(k)) settings[k] = query.get(k); if (query.get('laps')) settings.laps = +query.get('laps'); if (query.get('help')) query.get('help').split(',').forEach((x, i) => { if (settings.players[i]) settings.players[i].help = x; });
  }
  const o = auto ? settings : porta.vista?.settings || settings; await M.loadCarAssets(); marca('carro'); precarrega(o.sky, resolveLighting(o.sky).hdri); // o resto dos ficheiros vem já a caminho, por ordem do que faz falta primeiro
  porta.motor = {
    vista, som: (n) => guard('som', () => G.audio.ui(n)), acao(a, v) { if (a === 'reset') G.sim?.resetCar(v); else if (a === 'volume') guard('som', () => G.audio.setVolume(v)); },
    rodou(alto) { if (!alto) resize(); G.input?.clear(); if (alto) G.ponte?.sai(); else G.ponte?.volta(); guard('som', () => G.audio.setPaused(alto || G.paused)); }, // telemóvel ao alto ou outra vez deitado
  };
  requestAnimationFrame(tick);
  if (auto) await startRace(query.get('session') || 'corrida'); else { toMenu().catch(avaria); await garagem(); }
  window.__READY__ = true; jogoPronto(G.mode); conta.pronto();
}
function avaria(e) { console.error(e); fatal(APARELHO.movel ? diz('Não foi possível abrir o jogo neste telemóvel. Fecha os outros separadores e volta a carregar a página.') : diz('Não foi possível arrancar o jogo. Confirma que o Chrome tem a aceleração gráfica ligada (Definições → Sistema) e recarrega a página.')); }
// Servido por tools/servir.mjs neste computador: avisa que o jogo está à vista, para o sistema lhe dar energia só enquanto se joga.
if (import.meta.env?.PROD && casa) { const vivo = () => { if (!document.hidden) fetch('/vivo', { method: 'POST' }).catch(() => {}); }; vivo(); setInterval(vivo, 15000); }
boot().catch(avaria);
