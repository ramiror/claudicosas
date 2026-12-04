#!/usr/bin/env bash
# Release desde tu máquina: tests, clasp push y actualizar EL MISMO deployment (la URL /exec no cambia).
# ID del deployment, en este orden:
#   1. $DEPLOYMENT_ID (si lo exportaste o sourceaste algo)
#   2. el archivo .deploy.id (gitignoreado): el ID solo, o la URL /exec entera
set -euo pipefail
cd "$(dirname "$0")/.."

id="${DEPLOYMENT_ID:-}"
origen='$DEPLOYMENT_ID'
if [ -z "$id" ] && [ -f .deploy.id ]; then
  id="$(tr -d '[:space:]' < .deploy.id)"
  origen='.deploy.id'
fi
# Si pegaron la URL entera, nos quedamos con lo que va entre /s/ y /exec.
[[ "$id" =~ /macros/s/([A-Za-z0-9_-]+)/exec ]] && id="${BASH_REMATCH[1]}"

if [ -z "$id" ]; then
  echo "Falta el ID del deployment: exportá DEPLOYMENT_ID o ponelo en pasamanos/.deploy.id" >&2
  echo "(es lo que va entre /s/ y /exec en la URL de la app)." >&2
  exit 1
fi
if ! [[ "$id" =~ ^[A-Za-z0-9_-]{20,}$ ]]; then
  echo "El ID del deployment ($origen) no parece válido: '$id'" >&2
  exit 1
fi

echo "Deployment: ${id:0:12}… (de $origen)"
npm test
npx clasp push -f
npx clasp update-deployment "$id" -d "$(git describe --tags --always)"
