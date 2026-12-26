// Interface do jogo (DOM + CSS + canvas 2D). API no contrato; extras opcionais: setReplay(f, legenda), refresh().
import './ui.css';
import './movel.css';
import { APARELHO } from '../core/aparelho.js';
import { getTrack } from '../core/track.js';
import { TEAMS } from '../core/config.js';
import { h, store, clamp, ord, chaveRecorde } from './util.js';
import { Menu, NAV } from './menu.js';
import { ViewHUD } from './hud.js';
import { HudMovel } from './hudMovel.js';
import { MenuMovel, pausaMovel } from './movel.js';
import { loadingScreen, introScreen, pauseScreen, resultsScreen, replayBar } from './telas.js';
import { diz } from '../core/lingua.js';

const MOVEL = APARELHO.movel; // no telemóvel, menus e painel de corrida próprios (movel.js, hudMovel.js, movel.css)
export class GameUI {
  /** settings: as definições do jogo, para a pausa do telemóvel; onAcao('reset', jogador) e onAcao('volume', 0..1) vêm dos toques no ecrã. */
  constructor(root, { track = getTrack(), onSound, settings = {}, onAcao } = {}) {
    this.root = root; this.track = track; this.settings = settings; this.acao = onAcao; this.sound = (n) => { try { onSound?.(n); } catch (e) { console.error(e); } };
    root.classList.add('apx'); this.hudLayer = h('div', { class: 'camada hud' }); this.layer = h('div', { class: 'camada' }); root.append(this.hudLayer, this.layer);
    this.huds = []; this.names = [diz('Jogador 1'), diz('Jogador 2')]; this.laps = 3; this.first = true; this.records = { sector: [0, 0, 0] };
    this.showFps = typeof location !== 'undefined' && new URLSearchParams(location.search).has('fps');
    this.resize = this.resize.bind(this); addEventListener('resize', this.resize); this.resize();
    this.fonts = Promise.all(['400 20px "Apex Texto"', '20px "Apex Larga"', '20px "Apex Estreita"'].map((f) => document.fonts.load(f, 'Aa1ç').catch(() => {})));
  }
  resize() {
    if (MOVEL) { if (innerHeight > innerWidth) return; document.documentElement.style.fontSize = clamp(Math.min(innerWidth / 844, innerHeight / 376), 0.86, 1.6) * 10 + 'px'; for (const v of this.huds) v.layout(); return; } // ao alto só se vê o aviso para rodar
    const m = clamp(Math.min(innerWidth / 1920, innerHeight / 1080), 0.5, 2.2); document.documentElement.style.fontSize = m * 10 + 'px'; for (const v of this.huds) v.layout(); }
  refresh() { this.resize(); }

  // ---------- menu ----------
  showMenu(settings, { onPreview, amigos } = {}) {
    this.hideAll(); this.menu = new (MOVEL ? MenuMovel : Menu)({ layer: this.layer, track: this.track, settings, onPreview, sound: this.sound, first: this.first, amigos }); this.first = false;
    return this.menu.promise.then((s) => { this.menu = null; this.names = s.players.map((p) => p.name); this.laps = s.laps; return s; });
  }

  // ---------- carregamento e apresentação ----------
  #screen(el) { this.screen?.remove(); this.screen = el; if (el) this.layer.append(el); return el; }
  showLoading() { this.hideAll(); this.loading = loadingScreen(this.track); this.#screen(this.loading.root); }
  setLoading(f, text) { if (!this.loading) this.showLoading(); this.loading.set(f, text); }
  showIntro(info = {}) { this.loading = null; if (info.laps) this.laps = info.laps; this.#screen(introScreen(this.track, info)); }
  /** Texto em baixo na apresentação: por quem se está à espera. */
  espera(t) { const p = this.screen?.querySelector('.saltar'); if (p && this.screen.classList.contains('intro')) p.textContent = t; }
  hideIntro() { const s = this.screen; if (!s?.classList.contains('intro')) return; this.screen = null; s.classList.add('sai'); setTimeout(() => s.remove(), 450); }

  // ---------- corrida ----------
  startHUD(views, sim) {
    this.menu?.close(); this.menu = null; if (this.screen && !this.screen.classList.contains('intro')) this.#screen(null); this.hideIntro(); this.loading = null; this.#clearHud(); this.laps = sim.laps || this.laps; this.records = { sector: [0, 0, 0] }; this.hudLayer.replaceChildren();
    this.huds = views.map((v) => new (MOVEL ? HudMovel : ViewHUD)(v, sim, { track: this.track, laps: this.laps, layer: this.hudLayer, records: this.records, definicoes: this.settings, aoVoltar: (p) => this.acao?.('reset', p) }));
    const r = views[0]?.rect; if (views.length > 1) this.hudLayer.append(h('i', { class: 'divisoria ' + (r && r.w < 0.99 ? 'v' : 'h') })); if (this.showFps) this.hudLayer.append((this.fpsEl = h('output', { class: 'fps' })));
  }
  updateHUD(dt, sim, { fps, cameras } = {}) { for (let i = 0; i < this.huds.length; i++) this.huds[i].update(dt, sim, false, cameras?.[i]); if (this.fpsEl && fps) this.fpsEl.textContent = Math.round(fps) + ' fps'; }
  setLights(n) { for (const v of this.huds) v.lights(n); }
  flash(view, text, type = 'info', sub = '') { if (view < 0) for (const v of this.huds) v.flash(text, type, sub); else this.huds[view]?.flash(text, type, sub); }
  #clearHud() { for (const v of this.huds) v.dispose(); this.huds = []; this.fpsEl = null; this.hudLayer.replaceChildren(); }

  // ---------- diálogos ----------
  /** Mostra um ecrã com botões e resolve com o id escolhido. */
  #ask(el, { cancel = null, keys = {}, keepHud = false } = {}) {
    this.#screen(el); this.hudLayer.classList.toggle('apagada', !keepHud); const t0 = performance.now(), btns = [...el.querySelectorAll('.botao')]; let at = 0;
    const focus = (i) => { at = clamp(i, 0, btns.length - 1); btns.forEach((b, k) => b.classList.toggle('foco', k === at)); btns[at].focus({ preventScroll: true }); }; focus(0);
    return new Promise((resolve) => {
      const end = (id, snd = 'confirmar') => { removeEventListener('keydown', onKey, true); this.closeAsk = null; this.sound(snd); this.hudLayer.classList.remove('apagada'); this.#screen(null); resolve(id); };
      const onKey = (e) => {
        if (e.timeStamp < t0 || e.ctrlKey || e.altKey || e.metaKey) return; const n = NAV[e.code]?.[0], id = keys[e.code];
        if (id && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); return end(id, 'voltar'); }
        if (!n) return; e.preventDefault(); e.stopImmediatePropagation();
        if (n === 'up' || n === 'left' || n === 'down' || n === 'right') { const i = at + (n === 'up' || n === 'left' ? -1 : 1); if (btns[i]) { this.sound('mover'); focus(i); } }
        else if (n === 'ok' && !e.repeat && performance.now() - t0 > 250) end(btns[at].dataset.id); else if (n === 'back' && cancel && !e.repeat) end(cancel, 'voltar');
      };
      // no telemóvel o toque que fechou o ecrã anterior ainda pode acabar em cima de um botão deste: esse não conta
      btns.forEach((b, i) => { b.addEventListener('click', () => { if (!MOVEL || performance.now() - t0 > 350) end(b.dataset.id); }); b.addEventListener('pointerenter', () => focus(i)); });
      addEventListener('keydown', onKey, true); this.closeAsk = () => { removeEventListener('keydown', onKey, true); this.closeAsk = null; this.hudLayer.classList.remove('apagada'); };
    });
  }
  /** Nomes por cima da cerimónia. fim() é chamado uma só vez, quando acaba ou quando alguém salta. */
  showPodium(rows, fim) {
    this.#clearHud(); const t0 = performance.now(), ps = [ord(1), ord(2), ord(3)], el = h('section', { class: 'tela podio-ui' }, h('div', { class: 'podio-nomes' }, [1, 0, 2].map((i) => rows[i] && h('div', { class: `pn p${i + 1} ${rows[i].isPlayer ? 'jog' : ''}`, style: { '--eq': TEAMS[rows[i].teamIndex].primary } }, h('b', {}, ps[i]), h('strong', {}, rows[i].name), h('span', {}, TEAMS[rows[i].teamIndex].name)))), h('p', { class: 'saltar' }, MOVEL ? diz('Toca para passar à frente') : diz('Carrega numa tecla para passar à frente')));
    this.#screen(el); let feito = false; const acaba = () => { if (feito) return; feito = true; removeEventListener('keydown', tecla, true); el.removeEventListener('pointerdown', toque); this.endPodium = () => {}; fim(); };
    // quem ainda vem a conduzir tem as teclas de andar carregadas: essas só contam passado 1,2 s
    const tecla = (e) => { if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return; if (performance.now() - t0 < (['Enter', 'Escape'].includes(e.code) ? 400 : 1200)) return; e.preventDefault(); e.stopImmediatePropagation(); acaba(); };
    const toque = () => { if (!MOVEL || performance.now() - t0 > 1200) acaba(); }; // com os polegares ainda nos pedais, os primeiros toques não contam
    addEventListener('keydown', tecla, true); el.addEventListener('pointerdown', toque); this.endPodium = acaba;
  }
  endPodium() {}
  hidePodium() { this.#screen(null); }
  showPause(session, juntos = false) { return this.#ask(MOVEL ? pausaMovel(session, this.settings, this.sound, (v) => this.acao?.('volume', v), juntos) : pauseScreen(this.names, session, juntos), { cancel: 'resume', keys: { Escape: 'resume', KeyP: 'resume' } }); }
  showResults(results = [], info = {}) {
    this.#clearHud(); let rec = null; // recorde da pista: só conta para quem joga
    for (const r of results) if (r.isPlayer && r.playerIndex < (info.locais ?? 2) && r.bestLap > 0) { const k = chaveRecorde(this.track.id), old = store.get(k); if (!old || r.bestLap < old.time) { rec = { time: r.bestLap, name: r.name }; store.set(k, rec); } }
    return this.#ask(resultsScreen(results, info, this.track, rec));
  }
  showReplayBar(on) { this.replay?.root.remove(); this.replay = null; if (on) { this.replay = replayBar(); this.layer.append(this.replay.root); } }
  setReplay(f, caption) { this.replay?.set(f, caption); }

  hideAll() { this.closeAsk?.(); this.menu?.close(); this.menu = null; this.#screen(null); this.loading = null; this.#clearHud(); this.showReplayBar(false); }
}
