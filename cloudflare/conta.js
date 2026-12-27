// Recebe a contagem de src/core/conta.js e guarda-a na base de dados (D1): uma linha por visita. Só se lê com a conta da Cloudflare: node tools/quem.mjs.
// Para saber quantas pessoas são sem as identificar, cada uma fica com uma marca feita do endereço de rede, do browser e de um segredo sorteado que muda e se apaga todos os dias:
// a mesma pessoa conta uma vez por dia, e não se liga a de um dia à do outro. O endereço de rede nunca é guardado.
const num = (x, max) => (Number.isFinite(x) && x > 0 ? Math.min(Math.round(x), max) : 0), txt = (x, re) => (typeof x === 'string' && re.test(x) ? x : ''), hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
let sal = { dia: '', valor: '' };

async function salDe(db, dia) {
  if (sal.dia === dia) return sal.valor;
  await db.batch([db.prepare('DELETE FROM sal WHERE dia < ?').bind(dia), db.prepare('INSERT OR IGNORE INTO sal (dia, valor) VALUES (?, ?)').bind(dia, hex(crypto.getRandomValues(new Uint8Array(24))))]);
  sal = { dia, valor: (await db.prepare('SELECT valor FROM sal WHERE dia = ?').bind(dia).first('valor')) || '' }; return sal.valor;
}

/** A marca do dia de quem faz o pedido (ver em cima). */
export async function pessoaDe(pedido, db) {
  const dia = new Date(Date.now()).toISOString().slice(0, 10), ip = pedido.headers.get('CF-Connecting-IP') || '', ua = pedido.headers.get('User-Agent') || '';
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${await salDe(db, dia)}|${ip}|${ua}`))).slice(0, 16);
}

export async function conta(pedido, env) {
  const nada = new Response(null, { status: 204 }), u = new URL(pedido.url), ua = pedido.headers.get('User-Agent') || '';
  if (pedido.method !== 'POST' || pedido.headers.get('Origin') !== u.origin || +(pedido.headers.get('Content-Length') || 0) > 1000 || /bot|crawl|spider|preview|headless|facebookexternal/i.test(ua)) return nada;
  try {
    const t = await pedido.text(); if (t.length > 1000) return nada; const m = JSON.parse(t), id = txt(m?.id, /^[0-9a-f]{18}$/); if (!id) return nada;
    const agora = Date.now(), db = env.CONTAS, pessoa = await pessoaDe(pedido, db);
    await db.prepare(`INSERT INTO visitas (id, abriu, visto, pessoa, pais, aparelho, lingua, origem, convite, pronto, partidas, acabadas, segundos, amigos, dois, juntos, circuito)
      SELECT ?1, ?2, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16 WHERE EXISTS (SELECT 1 FROM visitas WHERE id = ?1) OR (SELECT COUNT(*) FROM visitas WHERE pessoa = ?3) < 60
      ON CONFLICT (id) DO UPDATE SET visto = excluded.visto, pronto = MAX(pronto, excluded.pronto), partidas = MAX(partidas, excluded.partidas), acabadas = MAX(acabadas, excluded.acabadas), segundos = MAX(segundos, excluded.segundos),
        amigos = MAX(amigos, excluded.amigos), dois = MAX(dois, excluded.dois), juntos = MAX(juntos, excluded.juntos), circuito = CASE WHEN excluded.circuito = '' THEN circuito ELSE excluded.circuito END`)
      .bind(id, Math.floor(agora / 1000), pessoa, txt(pedido.cf?.country, /^[A-Z0-9]{2}$/), txt(m.ap, /^(pc|telemovel|tablet)$/), txt(m.lg, /^(pt|en)$/), txt(m.de, /^[a-z0-9.-]{1,80}$/), num(m.convite, 1), num(m.pronto, 3600),
        num(m.partidas, 999), num(m.acabadas, 999), num(m.segundos, 86400), num(m.amigos, 999), num(m.dois, 999), num(m.juntos, 10), txt(m.circuito, /^[a-z0-9_-]{1,24}$/i)).run();
  } catch (e) { console.warn('conta:', e.message); } // sem contagem, mas o jogo não dá por nada
  return nada;
}
