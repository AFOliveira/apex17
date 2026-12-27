// Quadro mundial: a melhor volta de cada pessoa em cada circuito. Aparecem só três letras, o país e o carro: nada de nomes, porque jogam crianças e isto é público.
//   GET  /tempos?c=cabo&m=v&t=81234,82000   os dez melhores e, para cada tempo t (ms), em que lugar ficava
//   POST /tempos {c, m, t, i, e, a, f}      guarda (se for melhor do que o que essa pessoa já lá tinha) e devolve o mesmo
// m: 'v' = quem guia o carro (médio e difícil); 'f' = fácil, em que o computador é que vira e trava. São quadros separados, senão as voltas do computador enchiam o outro.
// A corrida é calculada no aparelho de quem joga, por isso um tempo falso bem feito passa. Aqui recusa-se o que é impossível; o resto apaga-se à mão: tools/tempos.mjs.
import { pessoaDe } from './conta.js';

// segundos: volta da simulação com 104% da aderência e boost, e volta do fácil sempre a fundo (tools/tempos_quali.mjs --quem W,1.04b). Dá-se folga para quem for mesmo bom, com cone de ar e DRS.
const PISTAS = { cabo: [89.5, 92.5], monaco: [80, 84.9], spa: [106.8, 111.5], silverstone: [93.6, 99.1], monza: [78.4, 82.3], portimao: [78, 82.8], interlagos: [74.3, 78.5], barcelona: [73.2, 77.7], bahrain: [91, 94.9], zandvoort: [78, 83.5], redbull: [68.1, 71.4], imola: [78.9, 82.9], austin: [97.7, 101.6], hungaroring: [78.2, 82.8] };
const minimo = (c, m) => (m === 'f' ? PISTAS[c][1] * 0.93 : PISTAS[c][0] * 0.88) * 1000, MAXIMO = 600e3, LINHAS = 60;
const FEIAS = new Set('ASS CUM CUS CUL CUZ CON COC CRL CNT DIK DIC DCK FAG FDP FDS FCK FUC FUK FUQ FUX GAY HIV HOE JEW JIZ KKK KYS MRD NAZ NGR NIG NGA PED PEE PIS POO PQP PTA PUT RAP SEX SHT STD TIT VAG VSF VTF WTF XXX'.split(' '));
const CASA = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/; // o jogo de casa usa este mesmo quadro, como usa as salas

async function quadro(db, c, m, tempos = []) {
  const r = await db.batch([db.prepare('SELECT iniciais, pais, equipa, tempo, aparelho FROM tempos WHERE circuito = ? AND modo = ? ORDER BY tempo, quando LIMIT 10').bind(c, m), db.prepare('SELECT COUNT(*) AS n FROM tempos WHERE circuito = ? AND modo = ?').bind(c, m),
    ...tempos.map((t) => db.prepare('SELECT COUNT(*) AS n FROM tempos WHERE circuito = ? AND modo = ? AND tempo < ?').bind(c, m, t))]);
  return { topo: r[0].results.map((x) => [x.iniciais, x.pais, x.equipa, x.tempo, x.aparelho]), total: r[1].results[0].n, lugares: r.slice(2).map((x) => x.results[0].n + 1) };
}

export async function tempos(pedido, env) {
  const u = new URL(pedido.url), origem = pedido.headers.get('Origin') || '', nossa = origem === u.origin || CASA.test(origem), db = env.CONTAS;
  const da = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Origin', ...(nossa ? { 'Access-Control-Allow-Origin': origem } : {}) } });
  try {
    if (pedido.method === 'GET') {
      const c = u.searchParams.get('c') || '', m = u.searchParams.get('m') === 'f' ? 'f' : 'v'; if (!Object.hasOwn(PISTAS, c)) return da({ erro: 'circuito' }, 404);
      return da(await quadro(db, c, m, (u.searchParams.get('t') || '').split(',').map(Number).filter((t) => Number.isInteger(t) && t > 0 && t < 1e7).slice(0, 2)));
    }
    if (pedido.method !== 'POST' || !nossa) return da({ erro: 'origem' }, 403);
    const txt = await pedido.text(); let x; try { x = txt.length < 500 ? JSON.parse(txt) : null; } catch { x = null; } if (!x || typeof x !== 'object') return da({ erro: 'pedido' }, 400);
    const { c, m, t, i, e, a, f } = x; if (typeof c !== 'string' || !Object.hasOwn(PISTAS, c) || (m !== 'v' && m !== 'f') || !/^[0-9a-f]{24}$/.test(f)) return da({ erro: 'pedido' }, 400);
    if (typeof i !== 'string' || !/^[A-Z]{3}$/.test(i) || FEIAS.has(i)) return da({ erro: 'iniciais' }, 422); if (!Number.isInteger(t) || t < minimo(c, m) || t > MAXIMO) return da({ erro: 'tempo' }, 422);
    const pais = /^[A-Z]{2}$/.test(pedido.cf?.country || '') ? pedido.cf.country : '', pessoa = await pessoaDe(pedido, db);
    await db.prepare(`INSERT INTO tempos (circuito, modo, tempo, iniciais, pais, equipa, aparelho, ficha, pessoa, quando)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10 WHERE EXISTS (SELECT 1 FROM tempos WHERE circuito = ?1 AND modo = ?2 AND ficha = ?8 AND iniciais = ?4) OR (SELECT COUNT(*) FROM tempos WHERE pessoa = ?9) < ${LINHAS}
      ON CONFLICT (circuito, modo, ficha, iniciais) DO UPDATE SET tempo = excluded.tempo, pais = excluded.pais, equipa = excluded.equipa, aparelho = excluded.aparelho, pessoa = excluded.pessoa, quando = excluded.quando WHERE excluded.tempo < tempo`)
      .bind(c, m, t, i, pais, Number.isInteger(e) && e >= 0 && e < 10 ? e : 0, a === 'telemovel' ? a : 'pc', f, pessoa, Math.floor(Date.now() / 1000)).run();
    const meu = await db.prepare('SELECT tempo FROM tempos WHERE circuito = ? AND modo = ? AND ficha = ? AND iniciais = ?').bind(c, m, f, i).first('tempo'); if (!meu) return da({ erro: 'cheio' }, 429);
    return da({ meu, ...(await quadro(db, c, m, [meu])) });
  } catch (e) { console.warn('tempos:', e.message); return da({ erro: 'servidor' }, 503); }
}
