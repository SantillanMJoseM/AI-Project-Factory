#!/usr/bin/env bash
# Actualiza Agenda Consultorios a la última release y reinstala.
# Uso: ./update.sh [opciones de install.sh]
# Requiere un clon git (ver README, sección Debian 13).
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

log() { printf '[agenda] %s\n' "$*"; }
fail() { printf '[agenda] ERROR: %s\n' "$*" >&2; exit 1; }

[ -d .git ] || fail "update.sh requiere un clon git; descargá el release o cloná el repositorio (ver README)."

log "buscando la última release…"
git fetch --tags --force origin >/dev/null 2>&1 || fail "No se pudo consultar el repositorio. Revisá la autenticación (gh auth setup-git)."

LATEST="$(git tag -l 'consultorios-v*' --sort=-v:refname | head -n 1)"
[ -n "$LATEST" ] || fail "No hay tags consultorios-v* en el repositorio."

CURRENT="$(git describe --tags --exact-match 2>/dev/null || true)"
if [ "$CURRENT" = "$LATEST" ]; then
  log "ya estás en $LATEST; se reconstruye igual."
else
  log "actualizando ${CURRENT:-sin tag} → $LATEST"
  git checkout -f "$LATEST" >/dev/null 2>&1 || fail "No se pudo cambiar a $LATEST."
fi

exec ./install.sh "$@"
