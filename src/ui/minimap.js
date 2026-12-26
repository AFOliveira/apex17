// Minimapa: traçado pré-desenhado e os 10 carros por cima (cor da equipa; o próprio com anel da cor do jogador).
import { TEAMS } from '../core/config.js';
import { trackOutline } from './util.js';

export const PLAYER_COLORS = ['#ffd21f', '#35c9f5', '#ff6fb5', '#7dff6a', '#ff9a3d', '#b99bff', '#4dffd2', '#ff5a4d', '#d8ff3d', '#ffffff']; // os dois primeiros são os deste computador; os outros, amigos noutros aparelhos
const W = 262, H = 158, PAD = 13;
export const MAP = { W, H };

export class Minimap {
  constructor(canvas, track) { this.c = canvas; this.g = canvas.getContext('2d'); this.track = track; this.base = document.createElement('canvas'); }
  resize(u) {
    const d = Math.min(devicePixelRatio || 1, 2), k = u * d; this.k = k; this.visto = null; for (const c of [this.c, this.base]) { c.width = Math.round(W * k); c.height = Math.round(H * k); }
    const { d: path, box } = trackOutline(this.track), s = Math.min((W - 2 * PAD) / box[2], (H - 2 * PAD) / box[3]); this.s = s; this.ox = (W - box[2] * s) / 2 - box[0] * s; this.oy = (H - box[3] * s) / 2 - box[1] * s;
    const g = this.base.getContext('2d'), p = new Path2D(path); g.setTransform(k * s, 0, 0, k * s, this.ox * k, this.oy * k); g.lineJoin = 'round';
    g.strokeStyle = 'rgba(0,0,0,.62)'; g.lineWidth = 11 / s; g.stroke(p); g.strokeStyle = '#fff'; g.lineWidth = 4.2 / s; g.stroke(p);
    const t = this.track, i = 0; g.strokeStyle = '#e5142b'; g.lineWidth = 4 / s; g.beginPath(); g.moveTo(t.px[i] - t.lx[i] * 7 / s, t.pz[i] - t.lz[i] * 7 / s); g.lineTo(t.px[i] + t.lx[i] * 7 / s, t.pz[i] + t.lz[i] * 7 / s); g.stroke();
  }
  dot(car, r, ring, lw) { const g = this.g, x = car.pos.x * this.s + this.ox, y = car.pos.z * this.s + this.oy, T = TEAMS[car.teamIndex]; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fillStyle = T.primary; g.fill(); g.lineWidth = lw; g.strokeStyle = ring || T.secondary; g.stroke(); }
  draw(cars, ownId) {
    let v = ownId; for (const c of cars) v = (v * 31 + Math.round(c.pos.x * this.s * 2) * 7 + Math.round(c.pos.z * this.s * 2) + (c.retired ? 3 : 0)) | 0; if (v === this.visto) return; this.visto = v; // ninguém andou meio ponto: fica o desenho que está
    const g = this.g, k = this.k; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.c.width, this.c.height); g.drawImage(this.base, 0, 0); g.setTransform(k, 0, 0, k, 0, 0);
    for (const c of cars) if (!c.isPlayer && !c.retired) this.dot(c, 4.4, null, 1.6);
    for (const c of cars) if (c.isPlayer && c.id !== ownId) this.dot(c, 5.6, PLAYER_COLORS[c.playerIndex] || '#fff', 2.6);
    const me = cars[ownId]; if (!me) return; const x = me.pos.x * this.s + this.ox, y = me.pos.z * this.s + this.oy;
    g.save(); g.translate(x, y); g.rotate(Math.PI - me.heading); g.beginPath(); g.moveTo(0, -12.5); g.lineTo(8.6, 9); g.lineTo(0, 5); g.lineTo(-8.6, 9); g.closePath(); g.fillStyle = PLAYER_COLORS[me.playerIndex] || '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2.6; g.stroke(); g.fill(); g.restore();
  }
}
