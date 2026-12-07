#!/usr/bin/env bash
# Actualiza Agenda Consultorios al último commit de main y reinstala.
# Uso: ./update.sh [opciones de install.sh]
# Requiere un clon git (ver README, sección Debian 13).
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

log() { printf '[agenda] %s\n' "$*"; }
fail() { printf '[agenda] ERROR: %s\n' "$*" >&2; exit 1; }

[ -d .git ] || fail "update.sh requiere un clon git; descargá el release o cloná el repositorio (ver README)."

log "trayendo el último commit de main…"
git fetch --tags --force origin >/dev/null 2>&1 || fail "No se pudo consultar el repositorio. Revisá la autenticación (gh auth setup-git)."

git checkout -f -B main origin/main >/dev/null 2>&1 || fail "No se pudo pasar a main."
log "desplegando $(git log -1 --format='%h %s')"

exec ./install.sh "$@"
