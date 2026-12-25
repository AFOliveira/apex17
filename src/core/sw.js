// Service worker (só telemóvel; registado por src/core/guardaRede.js). vite.config.js troca DADOS pela lista de ficheiros da compilação.
//   página: sempre primeiro da rede; sem rede (ou ao fim de 6 s à espera) serve a desta versão, que está completa na cache
//   ficheiros com impressão digital no nome ou em ?v=: da cache para sempre; mudou o conteúdo, mudou a morada, por isso nunca ficam velhos
//   o resto: primeiro da rede, com recurso à cache
// Uma versão nova instala-se ao lado e só toma conta quando já não há páginas abertas com a antiga: aí apaga o que deixou de servir.
const D = /*DADOS*/ null, PAGINA = 'apex17-pagina-' + D.versao, FICHEIROS = 'apex17-ficheiros', BASE = new URL('./', self.location).href, abs = (f) => new URL(f, BASE).href;
const ETERNOS = new Set([...D.codigo, ...D.ficheiros].map(abs)), CERTOS = new Set([...ETERNOS, ...D.letras.map(abs)]);
const eterno = (u) => u.startsWith(BASE) && (ETERNOS.has(u) || /\?v=[0-9a-f]{8}$/.test(u) || /\/assets\/[^/]+-[\w-]{8}\.(js|css|woff2)$/.test(u));

/** Junta à cache o que lá faltar. O que falhar fica para a próxima, exceto se for obrigatório. */
async function guarda(l, obrigatorio = false) {
  const c = await caches.open(FICHEIROS), fila = [...l]; await Promise.all((obrigatorio ? [0, 1, 2, 3] : [0]).map( // a meio de uma corrida, um de cada vez
    async () => {
    for (let u; (u = fila.shift());) { if (await c.match(u)) continue; try { const r = await fetch(u); if (!r.ok) throw new Error(r.status + ' ' + u); await c.put(u, r); } catch (e) { if (obrigatorio) throw e; } }
  }));
}
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const r = await fetch(BASE, { cache: 'no-cache' }), t = await r.text(); if (!r.ok || !t.includes(D.entrada)) throw new Error('a página é de outra versão'); // publicação a meio: tenta na próxima visita
  await guarda([...D.codigo, ...D.letras].map(abs), true); await (await caches.open(PAGINA)).put(BASE, new Response(t, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('apex17-') && k !== PAGINA && k !== FICHEIROS) await caches.delete(k);
  const c = await caches.open(FICHEIROS); for (const r of await c.keys()) if (!CERTOS.has(r.url)) await c.delete(r);
  await self.clients.claim();
})()));
// a página pede para guardar tudo o que uma corrida usa, para depois abrir sem rede
self.addEventListener('message', (e) => { if (e.data?.guarda) e.waitUntil(guarda(e.data.guarda.filter((u) => CERTOS.has(u))).then(() => e.source?.postMessage({ guardado: true }))); });

async function pagina(pedido) {
  const copia = () => caches.open(PAGINA).then((c) => c.match(BASE)); let relogio;
  const rede = fetch(new Request(pedido, { cache: 'no-cache' })).then((r) => { if (r.status >= 500) throw new Error(r.status); return r; });
  const demora = new Promise((ok) => { relogio = setTimeout(async () => { const c = await copia(); if (c) ok(c); }, 6000); });
  try { return await Promise.race([rede, demora]); } catch (e) { const c = await copia(); if (c) return c; throw e; } finally { clearTimeout(relogio); }
}
async function daCache(pedido) {
  const c = await caches.open(FICHEIROS), g = await c.match(pedido.url); if (g) return g;
  const r = await fetch(pedido); if (r.ok && r.status === 200) c.put(pedido.url, r.clone()).catch(() => {}); return r;
}
async function daRede(pedido) { try { return await fetch(pedido); } catch (e) { const g = await caches.match(pedido.url); if (g) return g; throw e; } }
self.addEventListener('fetch', (e) => {
  const p = e.request; if (p.method !== 'GET' || !p.url.startsWith(BASE)) return;
  if (p.mode === 'navigate') { const u = new URL(p.url); if (u.pathname === new URL(BASE).pathname || u.pathname.endsWith('/index.html')) e.respondWith(pagina(p)); return; }
  e.respondWith(eterno(p.url) ? daCache(p) : daRede(p));
});
