# Créditos: natureza

Todos os recursos externos são CC0 (Poly Haven, https://polyhaven.com/license).

| Ficheiro | Origem | Licença |
|---|---|---|
| `public/assets/hdri/tarde_ceu.jpg`, `tarde_ganho.png` | "Kloofendal 48d Partly Cloudy (Pure Sky)", versão tonemapped 8k e HDR 4k: https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky | CC0 |
| `public/assets/hdri/sunset_ceu.jpg`, `sunset_ganho.png` | "Table Mountain 2 (Pure Sky)", versão tonemapped 8k e HDR 4k: https://polyhaven.com/a/table_mountain_2_puresky | CC0 |
| `public/assets/hdri/*_puresky_2k.hdr` | os mesmos HDRI em 2k (IBL) | CC0 |
| `public/assets/textures/nature/casca_pinheiro_*.jpg` | "Pine Bark": https://polyhaven.com/a/pine_bark | CC0 |
| `public/assets/textures/nature/casca_sobreiro_*.jpg` | "Bark Brown 02": https://polyhaven.com/a/bark_brown_02 | CC0 |
| `public/assets/textures/nature/casca_oliveira_*.jpg` | "Bark Willow": https://polyhaven.com/a/bark_willow | CC0 |

Folhagem, árvores, impostores, vinhas, ondas, veleiros, gaivotas e serra são gerados por código em `src/world/nature/`.

`*_ceu.jpg` = hemisfério superior, 8192x1536, com 80% das linhas para 0-50° de elevação; `*_ganho.png` = log2(HDR / imagem) em 1024x256, de -2 a +8.
