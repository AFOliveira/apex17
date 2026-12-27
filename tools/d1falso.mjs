// A base de dados da Cloudflare (D1) a fingir, em memória, para testar cloudflare/conta.js e tempos.js sem rede.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
export function d1() {
  const d = new DatabaseSync(':memory:'); d.exec(readFileSync(new URL('../cloudflare/conta.sql', import.meta.url), 'utf8'));
  const prepare = (sql) => { let a = []; const args = () => (/\?\d/.test(sql) ? [Object.fromEntries(a.map((v, i) => ['?' + (i + 1), v]))] : a), o = { bind: (...x) => { a = x; return o; }, run: async () => d.prepare(sql).run(...args()), all: async () => ({ results: d.prepare(sql).all(...args()) }), first: async (k) => { const r = d.prepare(sql).get(...args()); return r ? (k ? r[k] : r) : null; } }; return o; };
  return { d, prepare, batch: (l) => Promise.all(l.map((x) => x.all())), todas: (sql) => d.prepare(sql).all() };
}
/** Pedido como o Worker o recebe. h.Origin === null: sem origem. */
export function pedido(url, { metodo = 'GET', corpo, pais = 'PT', h = {} } = {}) {
  const r = new Request(url, { method: metodo, body: metodo === 'POST' ? (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)) : undefined }), u = new URL(url), hs = new Headers({ 'User-Agent': 'Mozilla/5.0 Chrome', 'CF-Connecting-IP': '1.2.3.4', Origin: u.origin, ...Object.fromEntries(Object.entries(h).filter(([, v]) => v !== null)) }); if (h.Origin === null) hs.delete('Origin');
  return { url, method: metodo, headers: hs, cf: { country: pais }, text: () => r.text() };
}
