#!/usr/bin/env bash
# Saca lo que está en `horno` a producción, en el orden correcto:
#   1. trae `horno` y deploya Apps Script desde ahí (tools/deploy.sh: tests + clasp)
#   2. recién entonces adelanta `main` a `horno` y lo pushea (eso publica GitHub Pages)
# Si algo falla en el paso 1, `main` no se toca y Pages sigue como estaba.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain)" ]; then
  echo "Tenés cambios sin commitear. Commitealos o guardalos (git stash) antes del release." >&2
  exit 1
fi
volver="$(git rev-parse --abbrev-ref HEAD)"
trap 'git checkout -q "$volver" 2>/dev/null || true' EXIT

git fetch -q origin horno main
git checkout -q horno
git merge -q --ff-only origin/horno

if git merge-base --is-ancestor origin/horno origin/main; then
  echo "No hay nada nuevo en horno: main ya lo tiene."
  exit 0
fi
echo "Sale del horno:"
git log --oneline origin/main..origin/horno

bash tools/deploy.sh

git checkout -q main
git merge -q --ff-only origin/main
git merge --ff-only horno
git push origin main
echo "Listo: Apps Script deployado y main pusheado (Pages se publica en un par de minutos)."
