# APEX 17: contrato entre módulos

Jogo de Fórmula 1 em 3D no browser, estilo Gran Turismo, o mais realista possível. Dois jogadores no mesmo computador em ecrã
dividido (WASD e IJKL; ver `KEYS` em `config.js`), 10 carros em pista (2 jogadores + 8 IA, ou 1 + 9), circuito com 17 curvas e muitas retas longas.
Público: uma criança e o pai. Tem de impressionar à primeira vista e ser fácil de conduzir com teclado.
Textos visíveis em **português de Portugal**. Tudo original (nomes, logótipos, equipas): nada de marcas reais, para poder ser vendido.

Stack: three.js **r180** (WebGL2), Vite, JavaScript ES modules, sem frameworks. Fontes da three em `node_modules/three/src` (consultar quando houver dúvida de API).

## Regras da casa

1. **Só editas os ficheiros da tua área** (tabela abaixo). `src/core/*`, `src/main.js`, `index.html`, `dev/stage.js`, `package.json` são do integrador. Se precisares de mudar algo aí, contorna e diz no relatório final.
2. Assets só com licença **CC0** (Poly Haven, ambientCG) ou fontes OFL, guardados localmente em `public/assets/...`. Regista origem e licença em `docs/creditos/<modulo>.md`. Nada é pedido à rede em runtime.
3. Comentários curtos, em português, só onde ajudam. **Nunca** mencionar ferramentas de IA em código, comentários ou documentos.
4. Servidor Vite já a correr em `http://127.0.0.1:5173` (HMR desligado). Não o mates, não corras `npm install`, e **nunca** uses `pkill`/`killall` em chrome ou node (o utilizador tem o browser aberto).
5. **Vê o que fazes**: `node tools/shot.mjs <url> --size 1600x900 --out <scratch>/x.png --shots "nome:js;;nome2:js"` abre Chrome headless com a GPU real, espera por `window.__READY__`, imprime erros da consola e grava PNGs. Abre-os com Read e critica-os a sério, comparando com uma fotografia de F1 ou o Gran Turismo 7. Itera até estar mesmo bom. Ficheiros temporários em `/tmp/apex17/<teu-modulo>/`.
6. `dev/stage.js` dá-te renderer, luz do jogo e câmaras de teste (`cam`, `camTrack`, `sunAt`, `stats`). Presets: `?preset=tarde` e `?preset=sunset`. A luz final é a mesma, mas passa pelo pipeline HDR do módulo `render`.
7. Comandos rápidos: scripts de verificação acabam em cerca de um minuto; verificações independentes correm em paralelo (no máximo 2 browsers teus ao mesmo tempo e, no Blender, `-t 10`: a máquina é partilhada por ~11 agentes e não pode ficar sem memória). Medições de FPS só servem de indicação enquanto o swarm corre.
8. Primeiro uma versão que funciona com a API certa (em ~10 min), porque os outros dependem dela; depois melhora a qualidade. Tempo total ~25-30 min de relógio (`date`). Grava sempre em estado funcional.
9. Relatório final curto: o que existe, API real se divergir do contrato, custos (triângulos, draw calls, texturas), o que ficou por fazer. Factos verificados separados do que não testaste.

## Convenções

- Metros, segundos, radianos. Y para cima, mão direita. Mundo: x = este, z = sul.
- Carro: origem no chão a meio dos eixos, **+Z = frente, +X = ESQUERDA do piloto**. Yaw positivo = virar à esquerda. `steer > 0` = esquerda.
- Pista: `s` (m ao longo da volta, 0 = meta), `d` (m, lateral, **positivo = esquerda**). `curvature > 0` = curva à esquerda. Exterior do circuito = esquerda (sentido dos ponteiros).
- Rodas sempre na ordem FL, FR, RL, RR.
- Cores em linear; texturas de cor com `SRGBColorSpace`. Nenhum material faz tone mapping: é no fim do pipeline.
- Materiais: `MeshStandardMaterial`/`MeshPhysicalMaterial` (com `onBeforeCompile` se preciso) para receberem sol, sombras e IBL de forma igual. Nada de `ShaderMaterial` para superfícies opacas iluminadas.
- `ctx.time` e `update(dt, time, cameras)`: sem alocações por frame (reutilizar vetores), sem `Math.random()` que mude o mundo entre arranques (usar semente).

## Núcleo (já feito, ler antes de começar)

- `src/core/track.js`: `getTrack()`; arrays por amostra (~1 m): `px py pz tx ty tz lx lz heading curvature slope bank halfWidth wallL wallR outerL outerR kerbL kerbR runL runR cornerId raceD raceK`; `corners[]` (17: `number,name,dir,radius,sStart,sApex,sEnd`), `straights[]`, `drsZones[]`, `sectors[]`; métodos `at(arr,s) headingAt(s) project(x,z,hintS) toWorld(s,d,out,h) corridorY(s,d) groundHeight(x,z,hintS) groundNormal(x,z) surfaceAt(s,d) gridSlot(k) cornerAt(s) wrap(s) deltaS(a,b) roughDistance(x,z)`; `SURFACE`, `KERB_WIDTH`, `kerbHeight(u)`, `fbm`, `noise2`, `smoothstep`. **`groundHeight` é a verdade para todas as alturas.**
- `src/core/zones.js`: `getZones()` (onde ficam boxes, bancadas, ecrãs, pórticos, farol) e `isReserved(x,z,margem)`.
- `src/core/config.js`: `CAR` (dimensões, rodas), `TEAMS` (10 equipas), `KEYS`, `SKY_PRESETS`, `DIFFICULTY`, `GAME`.
- `src/core/carState.js`: `createCarState()`, estrutura lida por todos.
- `src/core/lighting.js`: `resolveLighting(preset)` → `sunDir sunColor sunIntensity envIntensity exposure rotY fogColor fogDensity hazeColor scatterColor`.
- `src/core/assets.js`: `loadTexture loadGLB loadHDR loadJSON url manager`.
- Mapa de topo: `/tmp/apex17/map.png`. Pista de 6457 m; reta da meta de 1,3 km virada a este, com o mar e um farol ao fundo; pit à direita, bancada principal à esquerda.

## Áreas e APIs

| Módulo | Ficheiros | Página de teste |
|---|---|---|
| carro-modelo | `tools/blender/`, `public/assets/models/`, `src/car/index.js`, `src/car/model.js` | `dev/car.html` |
| carro-pintura | `src/car/materials.js`, `src/car/liveries.js`, `src/car/showroom.js`, `public/assets/textures/car/` | `dev/livery.html`, `dev/showroom.html` |
| estrada | `src/world/road/`, `public/assets/textures/road/` | `dev/road.html` |
| estruturas | `src/world/structures/`, `public/assets/textures/structures/` | `dev/structures.html` |
| natureza | `src/world/nature/`, `public/assets/textures/nature/`, `public/assets/hdri/` | `dev/nature.html` |
| fisica | `src/sim/vehicle.js`, `src/sim/collisions.js`, `src/sim/input.js` | `tools/test_physics.mjs` (Node) |
| corrida | `src/sim/index.js`, `src/sim/ai.js`, `src/sim/race.js`, `src/sim/recorder.js` | `tools/test_race.mjs` (Node) |
| render | `src/render/` | `dev/render.html` |
| efeitos | `src/fx/` (partículas, marcas, câmaras, realização TV) | `dev/fx.html` |
| som | `src/audio/`, `public/assets/audio/` | `dev/audio.html` |
| interface | `src/ui/`, `public/assets/fonts/` | `dev/ui.html` |

### Mundo (estrada, estruturas, natureza)
```js
// ctx = { track, scene, renderer, quality: 'alta'|'media'|'baixa', lighting, onProgress(texto) }
export async function createRoad(ctx)       // src/world/road/index.js
export async function createStructures(ctx) // src/world/structures/index.js
export async function createNature(ctx)     // src/world/nature/index.js
// todos devolvem { group: THREE.Group, update(dt, time, cameras), dispose() }; quem chama faz scene.add(group)
// estruturas devolve ainda setLights(n)  n = 0..5 luzes vermelhas acesas no pórtico; -1 = apagadas/verde
//                      setScreen(texture|null)  textura para os ecrãs gigantes
// natureza é dona do céu/IBL: define scene.background/environment (e rotações/intensidades) a partir de ctx.lighting
```
Fundo e IBL: sol SEMPRE via `lighting` (a DirectionalLight é do módulo render, não a crias). Partir geometria repetida em blocos de 150-250 m de pista com bounding spheres certas, para o frustum culling funcionar na câmara e nas sombras. `castShadow` só no que faz diferença. Objetos grandes e baratos visíveis em reflexos: `obj.layers.enable(2)`.

### Carro
```js
// src/car/index.js (carro-modelo)
export async function loadCarAssets()                    // GLB + texturas, uma vez
export function createCarVisual(teamIndex, { number, isPlayer, quality }) // → CarVisual
// CarVisual: root (Group, castShadow tratado), update(state, dt), prepareForView(camera, { cockpit: bool, maxLod }) escolhe LOD e
//   esconde capacete/peças que tapam a câmara, anchors: { eye, tcam, nose, rear } (Object3D), setTeam(teamIndex), dispose()
// src/car/materials.js (carro-pintura)
export async function loadCarTextures()
export function createCarMaterials(teamIndex, { quality }) // → { paint, carbon, tyre, rim, disc, metal, halo, visor, helmet, suit, glove, rainlight, display, rubber, matte, setBrakeTemp(i,t), setWheelBlur(v), setRain(on), setDisplay({gear,speedKmh,rpmNorm}), setProbe(cubeTexture, k), dispose() }
// src/car/showroom.js (carro-pintura)
export async function createShowroom({ renderer, quality }) // → { scene, setPlayers([teamIndex, ...]), cameras: [PerspectiveCamera, ...], update(dt, time), dispose() }
```
**Projeção da pintura (sem UVs)**, em espaço do carro, no shader do material `paint`: vista lateral `u = (z + 2.6) / 5.8`, `v = y / 1.1`; vista de cima `u = (z + 2.6) / 5.8`, `v = (x + 1.05) / 2.1`. O lado escolhe-se pelo sinal de x (texto nunca espelhado); lateral vs cima pela normal. Pneu/jante: coordenadas polares em espaço da roda (eixo = X). O GLB usa materiais com exatamente os nomes acima; `model.js` substitui-os pelos de `createCarMaterials`. Vértices levam AO cozida em `COLOR_0` (cinzento, multiplicar a luz ambiente, não o albedo).

### Simulação
```js
// src/sim/vehicle.js (fisica)
export class Vehicle {
  constructor(track, state, stats)      // state = CarState; stats = TEAMS[i].stats
  input = { throttle: 0, brake: 0, steer: 0, boost: false } // já suavizado; steer -1..1 (+ esquerda)
  place({ s, d, speed = 0 })
  step(h, env)                          // h = 1/120; env = { slipstream: 0..1, drsAllowed, locked: bool (na grelha), assist: 0..1, power: 1 }
  saveRender(alpha)                     // interpola pose anterior/atual para state.pos/quat/rodas
  get x() z() heading() vx() vz()
}
export function cornerSpeed(curvatureAbs, bank, stats)   // m/s máximo sustentável
export function brakeDecel(speed, stats)                 // m/s² disponível
export function accel(speed, stats)                      // m/s² disponível
// src/sim/collisions.js (fisica)
export function resolveCollisions(vehicles, track, h, emit) // carro-carro e carro-muro; emit(evento)
// src/sim/input.js (fisica)
export class KeyboardInput { constructor(KEYS, { players }); update(dt, states); inputs: [{throttle,brake,steer,boost}]; pressed(playerIndex, 'camera'|'look'|'reset') ; onPress(cb) ; dispose() }
// src/sim/index.js (corrida)
export class RaceSim {
  constructor({ track, laps, difficulty, players: [{ teamIndex, name }], seed })
  cars        // CarState[10]: 0 = jogador 1, 1 = jogador 2 (se houver), resto IA com equipas distintas
  vehicles; phase // 'grid' → 'lights' → 'race' → 'finished'
  lights; raceTime; order // ids por posição
  setInput(playerIndex, input); startLights(); update(dt); drainEvents(); autopilot(playerIndex, bool); resetCar(playerIndex); results()
}
// eventos: { type:'light', n } 'go' 'gear'{car,gear,up} 'lap'{car,lap,time,best,personal} 'sector'{car,sector,time,color} 'overtake'{car,passed}
//   'lastLap'{car} 'finish'{car,position} 'raceOver' 'collision'{a,b,x,y,z,intensity} 'wall'{car,x,y,z,nx,nz,intensity} 'drs'{car,open}
// src/sim/recorder.js (corrida)
export class Recorder { constructor(sim, { hz: 30 }); capture(dt); get duration(); applyTo(states, t) } // repetição: escreve em CarState[]
```
A simulação corre em Node sem DOM. Grelha: `track.gridSlot(k)`; jogadores partem a meio (posições 7 e 8) para terem a quem passar.

### Render
```js
// src/render/index.js: importar ANTES de criar materiais (altera ShaderChunk)
export class RenderPipeline {
  constructor(canvas, { quality })  // cria this.renderer (WebGLRenderer, alvo HDR, MSAA)
  setLighting(lighting); attach(scene)   // sol com sombras em cascata, partilhado pelas duas vistas
  resize(w, h, dpr)
  render(scene, views, dt, time)
  // views: [{ camera, rect: {x,y,w,h} em 0..1 (origem em cima à esquerda), onBefore?(camera), speed?: 0..1, scene?, dof? }]
  stats: { scale, frameMs, draws, tris }; setQuality(q); dispose()
}
```
Faz: HDR, MSAA, sombras em cascata, perspetiva aérea por profundidade, bloom, motion blur por câmara, exposição, tone mapping, correção de cor, reflexo do sol na lente, resolução dinâmica para 60 fps.

### Efeitos, câmaras, realização
```js
// src/fx/index.js
export function createEffects({ scene, renderer, track, lighting, quality }) // → { update(dt, time, cars, events, cameras), reset(), dispose() }
// src/fx/cameras.js
export class CameraRig { constructor(track, aspect); camera; mode; nextMode() → nome; update(dt, state, carVisual, { lookBack }); reset(state); isCockpit; shake(k) }
export class IntroDirector { constructor(track); camera; update(dt, cars) → true quando acaba }          // sobrevoo da pista antes da partida
export class TvDirector { constructor(track); camera; update(dt, cars, focusId); caption }               // câmaras de TV junto à pista: repetição e menus
```

### Som
```js
// src/audio/index.js
export class AudioSystem { async init(); resume(); setVolume(v); startRace(cars, { players }); stopRace(); update(dt, cars, listeners); event(ev); ui(nome); menuMusic(on); setPaused(b) }
// listeners: [{ position, forward, up, carId, interior: bool }] (1 ou 2 vistas)
```

### Interface
```js
// src/ui/index.js (importa o próprio CSS)
export class GameUI {
  constructor(root, { track, onSound(nome) })
  showMenu(settings, { onPreview({ screen, teams: [i, j] }) }) // → Promise<settings>
  showLoading(); setLoading(0..1, texto); showIntro(info); hideIntro()
  startHUD(views, sim)   // views: [{ playerIndex, carId, rect }]
  updateHUD(dt, sim, { fps, cameras })
  setLights(n)           // 0..5; -1 = apagar (PARTIDA)
  flash(viewIndex | -1, texto, tipo)
  showPause() // → Promise<'resume'|'restart'|'menu'>
  showResults(results, info) // → Promise<'replay'|'restart'|'menu'>
  showReplayBar(on); hideAll()
}
// settings = { players: [{ name, teamIndex }], laps, difficulty: 'facil'|'medio'|'dificil', sky: 'tarde'|'sunset', split: 'horizontal'|'vertical', quality: 'auto'|'alta'|'media'|'baixa', volume: 0..1 }
```

## Orçamento (Intel Arc integrada, 1920x1200, duas vistas a 60 fps)

Por vista: ≤ 1,2 M triângulos e ≤ 350 draw calls no total. Quotas por vista: carros 250 k / 80, estrada+terreno 250 k / 40, estruturas 300 k / 110, natureza 300 k / 60, efeitos 30 k / 12.
Texturas: ≤ 150 MB de VRAM por módulo (2k só onde a câmara chega perto; 1k no resto). Transparências com muita área são o que mais pesa: usar `alphaTest`/`alphaToCoverage` sempre que possível.
