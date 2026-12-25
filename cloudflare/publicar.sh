#!/bin/bash
# Compila a versão para a net e publica-a no Cloudflare Workers.
#   bash cloudflare/publicar.sh              equipas inventadas (seguro para uma página pública)
#   MARCAS=reais bash cloudflare/publicar.sh nomes verdadeiros de equipas e pilotos
#   SO_COMPILAR=1 ...                        não publica, só prepara cloudflare/site
set -e; cd "$(dirname "$0")/.."
[ "$MARCAS" = reais ] || export VITE_MARCAS=inventadas
npx vite build --outDir cloudflare/site --emptyOutDir
mkdir -p cloudflare/site/creditos; cp docs/creditos/*.md cloudflare/site/creditos/
printf '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n/*\n  X-Content-Type-Options: nosniff\n' > cloudflare/site/_headers
if grep -rIl -i -E "afonso|/home/|gmail" cloudflare/site; then echo "Há dados pessoais na página: não publico."; exit 1; fi
if [ -n "$(find cloudflare/site -type f -size +25M)" ]; then echo "Há ficheiros acima de 25 MB: a Cloudflare recusa."; exit 1; fi
du -sh cloudflare/site; [ -n "$SO_COMPILAR" ] || npx --yes wrangler deploy --config cloudflare/wrangler.jsonc
