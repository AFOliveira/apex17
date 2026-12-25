// Desenha o traçado em SVG para validar curvas/retas. node tools/plot_layout.mjs saida.svg
import { writeFileSync } from 'node:fs';
import { CORNERS } from '../src/core/layout.js';
const n = CORNERS.length; let len = 0; const rows = []; let d = '';
for (let i = 0; i < n; i++) {
  const a = CORNERS[(i + n - 1) % n], b = CORNERS[i], c = CORNERS[(i + 1) % n];
  const h1 = Math.atan2(b.z - a.z, b.x - a.x), h2 = Math.atan2(c.z - b.z, c.x - b.x);
  let t = h2 - h1; while (t > Math.PI) t -= 2 * Math.PI; while (t < -Math.PI) t += 2 * Math.PI;
  b.turn = t; b.tan = b.r * Math.tan(Math.abs(t) / 2); b.arc = b.r * Math.abs(t); b.h1 = h1; b.h2 = h2;
}
for (let i = 0; i < n; i++) {
  const b = CORNERS[i], c = CORNERS[(i + 1) % n]; const e = Math.hypot(c.x - b.x, c.z - b.z); const st = e - b.tan - c.tan; b.st = st; len += st + b.arc;
  const p1 = [b.x - Math.cos(b.h1) * b.tan, b.z - Math.sin(b.h1) * b.tan], p2 = [b.x + Math.cos(b.h2) * b.tan, b.z + Math.sin(b.h2) * b.tan];
  d += `${i ? 'L' : 'M'}${p1[0]},${p1[1]} A${b.r},${b.r} 0 0 ${b.turn > 0 ? 1 : 0} ${p2[0]},${p2[1]} `;
  rows.push(`T${i + 1} ${b.name.padEnd(16)} ${(b.turn * 180 / Math.PI).toFixed(0).padStart(5)}°  r=${b.r}  arco=${b.arc.toFixed(0)}  reta seguinte=${st.toFixed(0)}${st < 0 ? '  <<< SOBREPOSTA' : ''}  declive=${((c.y - b.y) / e * 100).toFixed(1)}%`);
}
console.log(rows.join('\n')); console.log('comprimento', len.toFixed(0), 'm  soma ângulos', (CORNERS.reduce((s, c) => s + c.turn, 0) * 180 / Math.PI).toFixed(0));
writeFileSync(process.argv[2] || 'layout.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1350 -750 2600 1550" width="1300" height="775"><rect x="-1350" y="-750" width="2600" height="1550" fill="#1b2a1b"/><path d="${d}Z" fill="none" stroke="#ddd" stroke-width="15"/>${CORNERS.map((c, i) => `<text x="${c.x + 25}" y="${c.z - 25}" fill="#fd0" font-size="42" font-family="sans-serif">${i + 1}</text>`).join('')}</svg>`);
