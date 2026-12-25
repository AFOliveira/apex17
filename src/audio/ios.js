// Som no telemóvel. O iPhone só deixa começar num toque a sério (touchend ou click, não pointerdown), para o som numa chamada ou ao mudar de app
// (estado 'interrupted'), às vezes volta dizendo que está a tocar mas com o relógio parado, e o botão de silêncio cala o Web Audio.
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));

/** WAV de 0,1 s sem som. */
function mudo() {
  const n = 800, b = new DataView(new ArrayBuffer(44 + n)), t = (o, s) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
  t(0, 'RIFF'); b.setUint32(4, 36 + n, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); t(36, 'data'); b.setUint32(40, n, true); for (let i = 0; i < n; i++) b.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
}

/** Chamar logo que o contexto é criado, ainda dentro do gesto. Devolve a função que desliga tudo. */
export function vigia(ctx, { ios }) {
  let el = null, vivo = true, aVer = false, faltam = 0; const nav = navigator, anda = () => ctx.state === 'running';
  // botão de silêncio: um jogo pede o canal de reprodução, como um vídeo. Antes do iOS 16.4 só um elemento de som a tocar em ciclo o consegue.
  if (ios && nav.audioSession) try { nav.audioSession.type = 'playback'; } catch { /* fica no canal normal */ }
  const canal = () => { if (!ios || nav.audioSession || document.hidden) return; if (!el) { el = new Audio(mudo()); el.loop = true; el.setAttribute('playsinline', ''); } if (el.paused) el.play()?.catch?.(() => {}); };
  const pede = () => { if (vivo && !document.hidden && !anda() && ctx.state !== 'closed') return ctx.resume().catch(() => {}); };
  const toque = () => { pede(); canal(); };
  /** No regresso: tenta logo e outra vez pouco depois; se o relógio não andar, para e volta a arrancar. */
  async function volta() {
    faltam = 5; if (aVer) return; aVer = true; // já a tentar: só recomeça a contagem
    try {
      for (let espera = 250; faltam-- > 0 && vivo && !document.hidden; espera = 900) {
        pede(); await dorme(espera); if (!anda()) continue;
        const t = ctx.currentTime; await dorme(350); if (ctx.currentTime > t || !vivo || document.hidden) break;
        await ctx.suspend().catch(() => {}); faltam = Math.max(faltam, 1); // nunca acaba parado por nós
      }
    } finally { aVer = false; }
  }
  const visto = () => { if (document.hidden) { el?.pause(); if (anda()) ctx.suspend().catch(() => {}); } else volta(); }; // escondido, não gasta bateria nem ocupa o som às outras apps
  const mudou = () => { if (!anda() && !document.hidden) volta(); };
  const G = ['touchend', 'click', 'keydown']; for (const e of G) addEventListener(e, toque, { capture: true, passive: true });
  document.addEventListener('visibilitychange', visto); addEventListener('pageshow', visto); ctx.addEventListener('statechange', mudou);
  return () => { vivo = false; el?.pause(); for (const e of G) removeEventListener(e, toque, { capture: true }); document.removeEventListener('visibilitychange', visto); removeEventListener('pageshow', visto); ctx.removeEventListener('statechange', mudou); };
}
