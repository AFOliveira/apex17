#!/usr/bin/env bash
# Arranca o jogo e abre-o no browser.
cd "$(dirname "$0")" || exit 1
[ -d node_modules ] || npm install
[ -f dist/index.html ] || npm run build
exec node tools/servir.mjs "$@"
