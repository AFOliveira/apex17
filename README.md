# APEX 17

Jogo de Fórmula 1 em 3D no browser: sozinho, a dois no mesmo teclado, ou com amigos, cada um no seu computador ou telemóvel. Feito em JavaScript com Three.js (WebGL 2).

**Jogar na net:** https://cars.afonso-oliveira.com

## O que tem

- 14 circuitos, 10 carros, dia, pôr do sol e noite
- Corrida, qualificação e treino livre, com ecrã dividido
- Regras da FIA: limites de pista, penalizações, bandeiras amarela, azul, verde e vermelha, safety car e safety car virtual
- Boxes com troca de rodas e de asa, danos, pneus que rebentam, piões e pódio com champanhe
- Nível à parte para cada jogador: só acelerar, com setas de ajuda, ou difícil

## Português e inglês

O jogo abre na língua do computador: português ou inglês, conforme a que estiver primeiro na lista do browser; com outra língua, abre em inglês. Para trocar, há um botão no ecrã inicial, e no telemóvel também nas opções. O endereço com `/en` no fim abre sempre em inglês.

## Correr com amigos

1. No computador escolhe **Com amigos**; no telemóvel, **Correr com amigos**, no ecrã da corrida.
2. Manda o link, ou mostra o código QR a quem está ao lado. Quem o abre escolhe nome e carro e entra na sala.
3. Quem abriu a sala escolhe o circuito e começa. A corrida arranca quando todos tiverem o jogo carregado.

Cabem 10 carros, e em cada computador podem jogar duas pessoas. Os lugares que faltam ficam para o computador. Se alguém sair, ou a rede falhar, o carro dessa pessoa continua sozinho até ela voltar pelo mesmo link. O link serve para as corridas seguintes.

## Jogar no telemóvel

Abre a mesma morada no Safari (iPhone) ou no Chrome (Android), com o telemóvel deitado. Joga uma pessoa contra os carros do computador.

- **Volante:** arrastar o polegar esquerdo, ou inclinar o telemóvel
- **Pedais:** acelerar, travar e boost à direita; também pode acelerar sozinho
- **Ecrã completo no iPhone:** Partilhar → Adicionar ao ecrã principal. Depois da primeira corrida funciona sem rede

## Jogar no computador

Precisa do Node 22 ou mais recente e do Chrome.

```bash
npm install
npm run build
npm run jogar        # abre http://127.0.0.1:8017/
```

| | Jogador 1 | Jogador 2 |
|---|---|---|
| Conduzir | W A S D | I J K L |
| Boost | Espaço | Enter |
| Boxes | E | O |
| Câmara | C | . |
| Olhar para trás | Q | , |
| Voltar à pista | R | Backspace |

## Desenvolver

- `npm run dev` abre a versão de desenvolvimento em http://127.0.0.1:5173/
- `src/sim` é a simulação (corre também no Node), `src/render` o desenho, `src/world` os circuitos, `src/car` os carros, `src/ui` os menus e o painel
- Testes sem browser: `node tools/test_race.mjs`, `test_boxes.mjs`, `test_regras.mjs`, `test_bandeiras.mjs`, `test_pioes.mjs`, `test_circuitos.mjs`, `test_mundo.mjs`, `test_render.mjs`
- Teste no browser, do menu à corrida: `node tools/menutest.mjs <url>`
- Tudo o que se corre antes de publicar: `node tools/movel_tudo.mjs`
- Versões pequenas dos ficheiros para telemóvel, a refazer se `public/assets` mudar: `tools/ficheiros_movel.py` e `tools/modelo_movel.mjs`
- Línguas: as frases estão em português no código, dentro de `diz(…)`, e a tradução em `src/core/ingles.js`. Teste: `node tools/linguatest.mjs <url>` procura frases por traduzir e textos que não cabem
- Corridas com amigos: `src/rede` no jogo e `cloudflare/worker.js` na net. Cada aparelho calcula o seu carro, um deles calcula os do computador, e a sala só passa as mensagens
- Testes das corridas com amigos: `node tools/test_amigos.mjs` (vários aparelhos em Node, com atrasos e quedas de rede) e `node tools/amigostest.mjs <url>` (dois browsers), com `npx wrangler dev --config cloudflare/wrangler.jsonc` a servir
- Publicar na Cloudflare: `bash cloudflare/publicar.sh` (usa equipas e pilotos inventados)
- Ver quem jogou na net: `node tools/quem.mjs [dias]`. A contagem é anónima: não leva nomes, não usa cookies nem guarda o endereço de rede (`src/core/conta.js`, `cloudflare/conta.js`)
- Quadro mundial das melhores voltas: `src/rede/mundo.js` e `src/ui/mundo.js` no jogo, `cloudflare/tempos.js` na net. São dois quadros por circuito (médio e difícil; fácil), só com três letras, o país e o carro. As voltas anuladas, sem penalizações ou guiadas pelo computador não contam. Ver e apagar tempos: `node tools/tempos.mjs [circuito]` e `APAGA=<número> node tools/tempos.mjs`
- Testes do quadro e da contagem: `node tools/test_tempos.mjs`, `node tools/test_voltas.mjs`, `node tools/test_conta.mjs` e, no browser, `node tools/mundoteste.mjs <url> <prefixo das imagens> [movel]`

## Marcas e créditos

A versão local usa nomes e cores de equipas e pilotos reais, sem logótipos. São marcas dos respetivos donos: para vender ou distribuir o jogo com elas é preciso licença. Com `VITE_MARCAS=inventadas npm run build` ficam só as equipas inventadas.

As texturas, os céus e as letras vêm de fontes livres, indicadas em [docs/creditos](docs/creditos).
