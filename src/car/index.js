// Visual de um carro: escolhe LOD por vista, move rodas/flap/volante e liga materiais ao estado da simulação.
import * as THREE from 'three';
import { CAR, TEAMS } from '../core/config.js';
import { BROKEN, PIT } from '../core/carState.js';
import { loadModel, fallbackMaterials, blurMaterial, BONE } from './model.js';
import { Frota } from './frota.js';

let model = null, matsMod = null, loading = null;
/** GLB + texturas, uma vez. */
export function loadCarAssets() {
  return (loading ??= (async () => {
    const [m, mm] = await Promise.all([loadModel(), import('./materials.js').then(async (x) => { await x.loadCarTextures?.(); return x; }).catch((e) => { console.warn('carro: materiais simples', e.message); return null; })]);
    model = m; matsMod = mm; return m;
  })());
}
export const carModelInfo = () => model && { tris: model.tris, draws: model.draws, trisLeve: model.trisLeve, drawsLeve: model.drawsLeve };

const I = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _m = new THREE.Matrix4(), _t = new THREE.Matrix4(), _v = new THREE.Vector3();
const DRS_ABRE = -0.60, VOLANTE_MAX = 1.75, VOLANTE_INC = 24 * Math.PI / 180; // rad
const matChao = new THREE.MeshBasicMaterial({ color: 0x000000, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); // sombra de contacto
const LOD1_PX = 150, LOD2_PX = 34; // raio do carro no ecrã, em píxeis, abaixo do qual se passa ao LOD seguinte
const LOD1_MV = 330, LOD2_MV = 74; // em telemóveis o ecrã é pequeno e os vértices contam: só o carro do jogador e quem lhe está colado levam tudo
/** osso = chassis · rotação m em torno do pivô */
function emTorno(osso, ch, p, m) { osso.matrixWorld.copy(ch).multiply(_t.makeTranslation(p.x, p.y, p.z)).multiply(m).multiply(_t.makeTranslation(-p.x, -p.y, -p.z)); }
const lim = (x) => (x < 0 ? 0 : x > 1 ? 1 : x), suave = (x) => { const t = lim(x); return t * t * (3 - 2 * t); }, NADA = 0.001, BICO = new THREE.Vector3(0, 0.36, 2.2); // peça arrancada: encolhe até ao ponto onde partiu
let semente = 0, matSombra = null;

export function createCarVisual(teamIndex, { number, isPlayer = false, quality = 'alta' } = {}) {
  if (!model) throw new Error('createCarVisual: chamar loadCarAssets() antes');
  return new CarVisual(teamIndex, { number, isPlayer, quality });
}

class CarVisual {
  constructor(teamIndex, { isPlayer, quality }) {
    this.teamIndex = teamIndex; this.number = TEAMS[teamIndex].number; this.isPlayer = isPlayer; this.quality = quality; this.phase = (semente++ * 1.618) % 1; this.t = this.phase * 10; this.lod = 0; this.cockpit = false;
    this.root = new THREE.Group(); this.root.name = 'carro-' + TEAMS[teamIndex].id; this.root.userData.carSpace = true;
    this.materials = matsMod ? matsMod.createCarMaterials(teamIndex, { quality, jogador: isPlayer }) : fallbackMaterials(TEAMS[teamIndex].primary);
    this.leve = quality !== 'alta'; this.movel = quality === 'movel'; this.blurMat = blurMaterial(this.materials.rim);
    // esqueleto em espaço do carro (não do mundo): precisão e nada de inversões por malha
    const bones = Array.from({ length: BONE.count }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; }); this.bones = bones; this.skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
    this.lods = (this.leve ? [model.leve, model.lods[1], model.lods[2]] : model.lods).map((lista, L) => { const g = new THREE.Group(); g.name = 'LOD' + L; g.visible = L === 0; this.root.add(g); for (const it of lista) g.add(this.#malha(it)); return g; });
    this.spokes = []; this.blurs = []; for (const g of this.lods) for (const m of g.children) if (m.userData.tag === 'spokes') this.spokes.push(m); else if (m.userData.tag === 'blur') { m.visible = false; m.renderOrder = 1; this.blurs.push(m); }
    this.head = this.lods[0].children.filter((m) => m.userData.tag === 'cabeca'); this.inside = this.lods[0].children.filter((m) => m.userData.tag === 'dentro'); this.interior = true;
    // sombra: malha leve que só existe na passagem de sombras (drawRange negativo nas outras)
    matSombra ??= new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); const sh = this.shadow = new THREE.Mesh(model.shadow, matSombra); sh.name = 'sombra'; sh.castShadow = true; sh.userData.dynamic = true;
    sh.onBeforeShadow = (r, o, c, sc, g) => { g.drawRange.count = Infinity; }; sh.onAfterShadow = (r, o, c, sc, g) => { g.drawRange.count = -1; }; this.root.add(sh);
    if (model.ground) { const c = this.contact = new THREE.Mesh(model.ground, matChao); c.name = 'contacto'; c.renderOrder = -1; this.root.add(c); }
    // numa corrida, a sombra e a mancha de todos os carros são uma só malha (frota.js); no salão cada carro tem as suas
    this.frota = null; this.vaga = -1; this.root.addEventListener('added', () => { const p = this.root.parent; if (!p.isScene || this.frota) return; const f = Frota.de(p, model, matSombra, matChao); this.vaga = f.entra(this.root); if (this.vaga < 0) return; this.frota = f; sh.removeFromParent(); this.contact?.removeFromParent(); f.detalhe(this.vaga, this.lod === 0); });
    this.root.addEventListener('removed', () => { if (!this.frota) return; this.frota.sai(this.vaga); this.frota = null; this.root.add(sh); if (this.contact) this.root.add(this.contact); });
    // a pose dos ossos só se calcula e envia quando alguma vista desenha o carro, e uma vez por quadro (a three repetia-a em cada vista)
    this.novo = false; this.dtPose = 0; this.estado = null; this.ve = true; const envia = this.skeleton.update; this.skeleton.update = () => { if (!this.novo) return; this.novo = false; this.#pose(this.estado, this.dtPose); this.dtPose = 0; envia.call(this.skeleton); };
    const an = (x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); this.root.add(o); return o; };
    this.anchors = { eye: an(CAR.eye.x, CAR.eye.y, CAR.eye.z), tcam: an(0, 1.04, -0.30), nose: an(0, 0.48, 2.45), rear: an(0, 0.75, -2.62) }; for (const o of [sh, this.contact, ...Object.values(this.anchors)]) if (o) { o.updateMatrix(); o.matrixAutoUpdate = false; }
    this.novo = true;
  }
  #malha({ material, geometry, tag }) {
    const m = new THREE.SkinnedMesh(geometry, material === 'blur' ? this.blurMat : this.materials[material] || this.materials.carbon); m.bindMode = THREE.DetachedBindMode; m.bind(this.skeleton, I); m.boundingSphere = geometry.boundingSphere;
    m.name = material + (tag && tag !== material ? '_' + tag : ''); m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false; m.userData.toCar = I; m.userData.mat = material; m.userData.tag = tag; return m;
  }

  /** Chamar uma vez por frame, antes de desenhar as vistas. */
  update(state, dt) {
    this.t += dt; const r = this.root, M = this.materials, sp = Math.abs(state.speed);
    r.position.copy(state.pos); r.quaternion.copy(state.quat); this.estado = state; this.dtPose += dt; this.novo = true;
    for (let i = 0; i < 4; i++) M.setBrakeTemp(i, state.wheels[i].brakeTemp);
    const blur = Math.min(1, Math.max(0, (sp - 9) / 36)); if (Math.abs(blur - (this.blur ?? -1)) > 0.01) { this.blur = blur; M.setWheelBlur(blur); const k = Math.min(1, Math.max(0, (blur - 0.18) / 0.5)), raios = k < 0.98; this.blurMat.opacity = 0.62 * k; for (const m of this.spokes) m.visible = raios; for (const m of this.blurs) m.visible = k > 0.02; }
    const recupera = sp > 8 && (state.brake > 0.15 || (state.throttle < 0.05 && sp > 25)), on = recupera && (this.t * 5.5) % 1 < 0.5; if (on !== this.rain) { this.rain = on; M.setRain(on); }
    if (this.isPlayer && this.ve) M.setDisplay({ gear: state.gear, speedKmh: sp * 3.6, rpmNorm: state.rpmNorm }); this.ve = false; // o mostrador só se pinta quando uma vista o apanhou no quadro anterior
  }

  #pose(s, dt) {
    const B = this.bones, P = model.pivots, t = this.t; const ch = B[0].matrixWorld;
    // vibração do chassis: motor + piso, milímetros
    if (s) { const v = Math.min(1, Math.abs(s.speed) / 85); let k = 0; for (const w of s.wheels) k += w.surface > 0 && w.contact ? 0.25 : 0; const a = 0.0007 * v + 0.0022 * k * Math.min(1, v * 4) + 0.0003 * s.rpmNorm; ch.makeRotationFromEuler(_e.set(Math.sin(t * 71) * a * 0.35, 0, Math.sin(t * 53 + 1) * a * 0.5)); ch.elements[13] = (Math.sin(t * 97) + Math.sin(t * 61 + 2) * 0.7) * a; } else ch.identity();
    const av = s?.broken || 0, dano = s?.damage || 0;
    // paragem: carro no macaco, rodas e asa da frente saem, entram as novas
    let lift = 0, tira = 0, some = false; if (s && s.pit === PIT.STOP && s.pitN > 0) { const k = 1 - s.pitT / s.pitN; lift = 0.09 * lim(k / 0.07) * lim((1 - k) / 0.07); tira = k < 0.45 ? suave((k - 0.14) / 0.22) : 1 - suave((k - 0.52) / 0.24); some = k > 0.38 && k < 0.5; ch.elements[13] += lift; }
    if (av & ~BROKEN.WING) { let rx = 0, rz = 0; for (let i = 0; i < 4; i++) { const k = av & (BROKEN.WHEEL << i) ? 1 : av & (BROKEN.FLAT << i) ? 0.35 : 0; rx += (i < 2 ? k : -k) * 0.035; rz += (i % 2 ? k : -k) * 0.05; } ch.multiply(_m.makeRotationFromEuler(_e.set(rx, 0, rz))); } // o carro cai para o lado da roda que falta
    for (let i = 0; i < 4; i++) {
      const w = CAR.wheels[i], ws = s?.wheels[i], fora = av & (BROKEN.WHEEL << i), furo = !fora && av & (BROKEN.FLAT << i), R = furo ? w.r * 0.87 : w.r, y = R + lift + (ws ? ws.compression : 0), st = ws && w.front ? ws.steer : 0;
      if (fora || some) _s.setScalar(NADA); else if (furo) _s.set(1.04, 0.87, 0.87);
      _p.set(w.x + Math.sign(w.x) * 0.7 * tira, y, w.z); _q.setFromEuler(_e.set(ws ? ws.spin : 0, st, 0, 'YXZ')); B[BONE.wheel + i].matrixWorld.compose(_p, _q, _s); _s.setScalar(1); _e.order = 'XYZ';
      _p.x = w.x; B[BONE.upright + i].matrixWorld.makeRotationY(st).setPosition(_p).multiply(_t.makeTranslation(-w.x, -w.r, -w.z)); B[BONE.hub + i].matrixWorld.makeTranslation(0, y - w.r, 0);
    }
    if (av & BROKEN.WING || some) _m.makeScale(NADA, NADA, NADA); else if (tira > 0) _m.makeTranslation(0, 0, 0.95 * tira); else if (dano > 0.12) _m.makeRotationFromEuler(_e.set(dano * 0.1, 0, dano * 0.16)); else _m.identity(); emTorno(B[BONE.bico], ch, BICO, _m);
    emTorno(B[BONE.drs], ch, P.drs_flap, _m.makeRotationX(DRS_ABRE * (s ? s.drsOpen : 0)));
    // volante: roda no plano do próprio volante (eixo inclinado para o piloto)
    _v.set(0, Math.sin(VOLANTE_INC), -Math.cos(VOLANTE_INC)); emTorno(B[BONE.steering], ch, P.steering_wheel, _m.makeRotationAxis(_v, (s ? s.steer : 0) * VOLANTE_MAX));
    // cabeça inclina com a força lateral e olha para a curva
    const g = s ? Math.max(-1, Math.min(1, s.accLat / 5)) : 0, yaw = s ? s.steer * 0.22 : 0; this.lean = (this.lean ?? 0) + (g * 0.10 - (this.lean ?? 0)) * Math.min(1, (dt || 0) * 6); _p.set(0, 0.62, 0.06); emTorno(B[BONE.head], ch, _p, _m.makeRotationFromEuler(_e.set(0, yaw, this.lean)));
  }

  /** Escolhe o LOD para esta vista; esconde o capacete no cockpit e o interior a quem vem de trás. Barato: sem alocações. */
  prepareForView(camera, { cockpit = false, maxLod = 2, height = 1080 } = {}) {
    let L = 0, dentro = true;
    if (!cockpit && maxLod > 0) {
      const e = camera.matrixWorld.elements, r = this.root.matrixWorld.elements, p = this.root.position, x = e[12] - p.x, y = e[13] - p.y, z = e[14] - p.z, d = Math.max(0.1, Math.hypot(x, y, z) - 1.2);
      const px = 2.75 * camera.projectionMatrix.elements[5] / d * height / 2, folga = this.lod === 0 ? 0.92 : 1; L = px < (this.movel ? LOD2_MV : LOD2_PX) ? 2 : px < (this.movel && !this.isPlayer ? LOD1_MV : LOD1_PX) * folga ? 1 : 0; if (L > maxLod) L = maxLod;
      dentro = x * r[8] + y * r[9] + z * r[10] > -1.6; // câmara atrás do arco: volante, luvas e braços estão tapados
    }
    if (this.frota) this.frota.detalhe(this.vaga, L === 0); if (L === 0 && dentro) this.ve = true;
    if (L !== this.lod) { this.lod = L; for (let i = 0; i < 3; i++) this.lods[i].visible = i === L; if (this.contact) this.contact.geometry = L > 0 ? model.groundLeve : model.ground; }
    if (cockpit !== this.cockpit) { this.cockpit = cockpit; for (const m of this.head) m.visible = !cockpit; }
    if (dentro !== this.interior) { this.interior = dentro; for (const m of this.inside) m.visible = dentro; }
    return L;
  }

  setTeam(i) { this.teamIndex = i; this.number = TEAMS[i].number; this.materials.setTeam?.(i); }
  dispose() { this.root.removeFromParent(); this.skeleton.dispose(); this.blurMat.dispose(); this.materials.dispose?.(); }
}
