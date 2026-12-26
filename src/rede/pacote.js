// O estado de cada carro em 56 bytes, 20 vezes por segundo. Byte 0 = quem manda (posto pela sala), 1 = época (muda a cada nova grelha), 2-9 = hora da sala, 10 = quantos carros, 11 = há safety car.
export const CABE = 12, POR = 56, SC = 12;
const r = Math.round, lim = (x, m) => (x > m ? m : x < -m ? -m : x), u8 = (x) => (x < 0 ? 0 : x > 1 ? 255 : r(x * 255));
export const novoCarro = () => ({ eq: 0, t: 0, x: 0, z: 0, h: 0, vx: 0, vz: 0, r: 0, al: 0, at: 0, delta: 0, thr: 0, brk: 0, sf: 0, sr: 0, prog: 0, gear: 1, bat: 1, drs: 0, boost: false, ghost: false, marcha: false, broken: 0, wear: [0, 0, 0, 0], damage: 0, pit: 0, pitT: 0, pitN: 0, pits: 0, pen: 0, penTotal: 0, strikes: 0, wreckT: 0 });

/** lista: [{ c: CarState, v: Vehicle }]; sc: safety car ou null. */
export function escreve(epoca, t, lista, sc) {
  const b = new ArrayBuffer(CABE + lista.length * POR + (sc ? SC : 0)), d = new DataView(b); d.setUint8(1, epoca); d.setFloat64(2, t); d.setUint8(10, lista.length); d.setUint8(11, sc ? 1 : 0); let o = CABE;
  for (const { c, v } of lista) {
    d.setUint8(o, c.teamIndex); d.setUint8(o + 1, (c.boosting ? 1 : 0) | (v.ghost ? 2 : 0) | (v.rev ? 4 : 0)); d.setFloat32(o + 2, v.x); d.setFloat32(o + 6, v.z); d.setInt16(o + 10, r((Math.atan2(v.sinH, v.cosH) / Math.PI) * 32767));
    d.setInt16(o + 12, r(lim(v.vx, 327) * 100)); d.setInt16(o + 14, r(lim(v.vz, 327) * 100)); d.setInt16(o + 16, r(lim(v.yawRate, 32) * 1000)); d.setInt16(o + 18, r(lim(v.ax, 327) * 100)); d.setInt16(o + 20, r(lim(v.ay, 327) * 100));
    d.setInt8(o + 22, r(lim(v.delta, 0.5) * 250)); d.setUint8(o + 23, u8(c.throttle)); d.setUint8(o + 24, u8(c.brake)); d.setUint8(o + 25, u8(Math.max(c.wheels[0].slip, c.wheels[1].slip))); d.setUint8(o + 26, u8(Math.max(c.wheels[2].slip, c.wheels[3].slip)));
    d.setFloat32(o + 27, c.progress); d.setInt8(o + 31, v.gear); d.setUint8(o + 32, u8(c.battery)); d.setUint8(o + 33, u8(c.drsOpen)); d.setUint16(o + 34, c.broken); for (let i = 0; i < 4; i++) d.setUint8(o + 36 + i, u8(c.wear[i])); d.setUint8(o + 40, u8(c.damage));
    d.setUint8(o + 41, c.pit); d.setUint16(o + 42, r(lim(c.pitT, 600) * 100)); d.setUint16(o + 44, r(lim(c.pitN, 600) * 100)); d.setUint8(o + 46, c.pits); d.setUint8(o + 47, c.pen); d.setUint8(o + 48, c.penTotal); d.setUint8(o + 49, c.strikes); d.setUint16(o + 50, r(lim(c.wreckT, 600) * 100)); o += POR;
  }
  if (sc) { d.setFloat32(o, sc.s); d.setFloat32(o + 4, sc.d); d.setFloat32(o + 8, sc.speed); } return b;
}

/** Lê um pacote. carro(eq) devolve o objeto (de novoCarro) onde escrever, ou null para saltar esse carro. */
export function le(b, carro) {
  const d = new DataView(b); if (b.byteLength < CABE) return null; const n = d.getUint8(10), temSc = d.getUint8(11) === 1, p = { epoca: d.getUint8(1), t: d.getFloat64(2), sc: null, n: 0 }; if (b.byteLength < CABE + n * POR + (temSc ? SC : 0) || !Number.isFinite(p.t)) return null; let o = CABE;
  for (let k = 0; k < n; k++, o += POR) {
    const f = carro(d.getUint8(o), p); if (!f) continue; const g = d.getUint8(o + 1), x = d.getFloat32(o + 2), z = d.getFloat32(o + 6), prog = d.getFloat32(o + 27); if (!Number.isFinite(x + z + prog)) continue; p.n++; f.eq = d.getUint8(o); f.t = p.t; f.boost = !!(g & 1); f.ghost = !!(g & 2); f.marcha = !!(g & 4); f.x = x; f.z = z; f.h = (d.getInt16(o + 10) / 32767) * Math.PI;
    f.vx = d.getInt16(o + 12) / 100; f.vz = d.getInt16(o + 14) / 100; f.r = d.getInt16(o + 16) / 1000; f.al = d.getInt16(o + 18) / 100; f.at = d.getInt16(o + 20) / 100; f.delta = d.getInt8(o + 22) / 250; f.thr = d.getUint8(o + 23) / 255; f.brk = d.getUint8(o + 24) / 255; f.sf = d.getUint8(o + 25) / 255; f.sr = d.getUint8(o + 26) / 255;
    f.prog = prog; f.gear = d.getInt8(o + 31); f.bat = d.getUint8(o + 32) / 255; f.drs = d.getUint8(o + 33) / 255; f.broken = d.getUint16(o + 34); for (let i = 0; i < 4; i++) f.wear[i] = d.getUint8(o + 36 + i) / 255; f.damage = d.getUint8(o + 40) / 255;
    f.pit = d.getUint8(o + 41); f.pitT = d.getUint16(o + 42) / 100; f.pitN = d.getUint16(o + 44) / 100; f.pits = d.getUint8(o + 46); f.pen = d.getUint8(o + 47); f.penTotal = d.getUint8(o + 48); f.strikes = d.getUint8(o + 49); f.wreckT = d.getUint16(o + 50) / 100;
  }
  if (temSc) { const s = d.getFloat32(o), l = d.getFloat32(o + 4), v = d.getFloat32(o + 8); if (Number.isFinite(s + l + v)) p.sc = { s, d: l, v }; } return p;
}
