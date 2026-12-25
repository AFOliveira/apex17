# Otimização para o portátil do jogador

Alvo: 60 fps certos a dois jogadores (ecrã dividido, 1920x1200, 60 Hz) num Core Ultra 7 155H com Intel Arc integrada, **com o portátil quente**
(gráfica a 1200-1500 MHz) e sem perda visível de qualidade. Cada milissegundo poupado também é calor a menos, e o calor é o que faz cair os fps.

## Onde estamos (nível `baixa`, escala 0,6, duas vistas, gráfica à frequência máxima)
Total 6,5 ms por quadro: `cena` 5,1 (carros ~2,2; estrada ~2,1; natureza ~1,6; estruturas ~1,2), sombras 0,5, passes de ecrã ~0,95.
~390 draws, ~1,1 M triângulos. No processador o jogo gasta 3,6 ms por quadro: não é o limite. Objetivo do conjunto: **≤ 4 ms**.

Já feito: ordem de desenho do mais barato para o mais caro (`src/core/order.js`, chão no fim); LOD dos carros por píxeis no ecrã;
orçamento de gráfica que aprende com os quadros perdidos (`src/render/scaler.js`); nível lembrado por número de jogadores.
O mundo e os carros passam a ser criados com o nível real (`baixa`/`media`/`alta`): `quality` já não é sempre `alta`. A dois jogadores o normal é `baixa`,
por isso **`baixa` tem de ser bonita e barata**; `alta` fica como está em aspeto.

## Regras
1. Cada um mexe só nos ficheiros da sua parte. Precisas de algo de outra parte? Diz no relatório.
2. Testes com gráfica só pelas ferramentas em `tools/` (passam numa fila única, uma de cada vez em toda a máquina). Não lances o Chrome por fora.
   Há gente a jogar neste computador: pensa e lê muito, mede pouco. Simulações e scripts: 1 processo, nice 19. Nada de Blender.
3. **Aviso:** até às 18:10 `custos.mjs` desenhava sempre A antes de B e dava 0,4-1 ms "poupados" a mais, mesmo sem mudar nada. Já alterna a ordem (ABBA)
   e mostra uma linha nula com o erro. Números tirados antes, incluindo os de cima por parte, só servem de ordem de grandeza: repete os que fores relatar.
   Medir sempre em A/B no mesmo processo; comparar números de execuções diferentes engana (a frequência da gráfica muda).
   - `node tools/custos.mjs --quality baixa --escala 0.6 --n 8 --so 'regex'`: custo por material/grupo.
   - `node tools/custos.mjs --quality baixa --escala 0.6 --n 10 --t 12 --ab "(v)=>{...}"`: alterna v=0/1 quadro a quadro e dá os ms poupados com v=1
     (`G` é o jogo: `G.world.parts.road.group`, `G.visuals`, `G.pipeline`). Para comparar shaders, deixa as duas variantes vivas atrás de um uniform/define enquanto afinas e tira a antiga no fim.
   - `node tools/compara.mjs --t 19 --out <prefixo> --var "nome:js;;nome2:js2"`: mesma imagem congelada com variantes. Vê as imagens com Read.
   - `node tools/volta.mjs <prefixo> 6 '&quality=baixa'`: fotografias à volta da pista.
4. O que vale: menos trabalho por píxel (leituras de textura, ruído, ramos por distância com gradientes explícitos), menos sobreposição (overdraw, sobretudo alpha-test com MSAA),
   menos vértices no que é pequeno no ecrã, menos draws. Não vale: baixar a resolução, tirar elementos que se vejam, ou piorar o aspeto a olho.
5. Grava sempre em estado funcional (`node --check`, sem erros de shader na consola). Nada de menções a ferramentas de IA em ficheiros.
6. Entrega em ~15 minutos: ms poupados medidos em A/B (diz as condições), o que mudou no aspeto, o que ficou por fazer. Só afirma o que mediste.
