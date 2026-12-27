#!/bin/bash
# Compila a versão para a net e publica-a no Cloudflare Workers.
#   bash cloudflare/publicar.sh              equipas inventadas (seguro para uma página pública)
#   MARCAS=reais bash cloudflare/publicar.sh nomes verdadeiros de equipas e pilotos
#   SO_COMPILAR=1 ...                        não publica, só prepara cloudflare/site
set -e; cd "$(dirname "$0")/.."
[ "$MARCAS" = reais ] || export VITE_MARCAS=inventadas
npx vite build --outDir cloudflare/site --emptyOutDir
cp cloudflare/video/video.html cloudflare/video/video.jpg cloudflare/site/; cp videos/apex17-telemovel-e-pc-25mb.mp4 cloudflare/site/video.mp4 # a página /video
echo "export const VIDEO = $(stat -c %s cloudflare/site/video.mp4);" > cloudflare/video/tamanho.js
mkdir -p cloudflare/site/creditos; cp docs/creditos/*.md cloudflare/site/creditos/
# assets e m guardam-se para sempre (o telemóvel pede-os com ?v=impressão digital); a página e o service worker são sempre confirmados, para uma versão nova nunca ficar presa na antiga
cat > cloudflare/site/_headers <<'FIM'
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/m/*
  Cache-Control: public, max-age=31536000, immutable
/p/*
  Cache-Control: public, max-age=31536000, immutable
/icones/*
  Cache-Control: public, max-age=86400
/sw.js
  Cache-Control: no-cache
/manifest.webmanifest
  Content-Type: application/manifest+json; charset=utf-8
  Cache-Control: no-cache
/*
  X-Content-Type-Options: nosniff
FIM
for f in sw.js manifest.webmanifest m/models/f1.glb.gz icones/apple-180.png video.html video.mp4; do [ -s "cloudflare/site/$f" ] || { echo "Falta $f: não publico."; exit 1; }; done
if grep -rIhoi -E ".{0,40}(afonso|/home/|gmail).{0,20}" cloudflare/site | grep -v -i "https://cars.afonso-oliveira.com" ; then echo "Há dados pessoais na página: não publico."; exit 1; fi
if [ -n "$(find cloudflare/site -type f -size +25M)" ]; then echo "Há ficheiros acima de 25 MB: a Cloudflare recusa."; exit 1; fi
du -sh cloudflare/site; [ -n "$SO_COMPILAR" ] || npx --yes wrangler deploy --config cloudflare/wrangler.jsonc
