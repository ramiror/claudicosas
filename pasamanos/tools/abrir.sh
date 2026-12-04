#!/usr/bin/env bash
# Abre la app en el navegador.  npm run abrir [web|exec|preview]   (default: web)
#   web      GitHub Pages, la que usa la gente
#   exec     la URL /exec de Apps Script (ID sacado de .deploy.id)
#   preview  la vista previa local con datos falsos (sin Google)
cd "$(dirname "$0")/.."
o=$(command -v xdg-open || command -v open) || { echo "No encontré xdg-open ni open." >&2; exit 1; }
case "${1:-web}" in
  web)     u=https://stlukesnd.github.io/pasamanos/ ;;
  exec)    [ -f .deploy.id ] || { echo "Falta .deploy.id" >&2; exit 1; }
           u=$(sed -E 's#.*/s/([^/]+)/exec.*#\1#' .deploy.id | tr -d '[:space:]')
           u=https://script.google.com/macros/s/$u/exec ;;
  preview) u=file://$(node tools/preview.js) ;;
  *)       echo "uso: npm run abrir [web|exec|preview]" >&2; exit 1 ;;
esac
echo "$u"
"$o" "$u" >/dev/null 2>&1 &
