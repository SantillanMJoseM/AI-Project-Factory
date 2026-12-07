#!/usr/bin/env bash
# Actualiza Agenda Consultorios al último commit de main y reinstala.
# Uso: ./update.sh [opciones de install.sh]
# Requiere el clon independiente del repositorio de agenda.
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

log() { printf '[agenda] %s\n' "$*"; }
fail() { printf '[agenda] ERROR: %s\n' "$*" >&2; exit 1; }

ROOT="$(git rev-parse --show-toplevel 2>/dev/null || true)"
[ -n "$ROOT" ] || fail "update.sh requiere un clon git; descargá el release o cloná el repositorio (ver README)."
[ "$(cd "$ROOT" && pwd -P)" = "$(cd "$DIR" && pwd -P)" ] \
  || fail "update.sh solo puede ejecutarse en el clon independiente de agenda. Esta carpeta pertenece a un repositorio mayor; no se modificó nada."

REMOTE="$(git remote get-url origin 2>/dev/null || true)"
case "$REMOTE" in
  https://github.com/SantillanMJoseM/agenda | \
  https://github.com/SantillanMJoseM/agenda.git | \
  git@github.com:SantillanMJoseM/agenda.git) ;;
  *) fail "El remoto origin no es el repositorio de agenda ($REMOTE). No se modificó nada." ;;
esac

if ! git diff --quiet || ! git diff --cached --quiet; then
  fail "Hay cambios locales versionados. Guardalos o hacé commit antes de actualizar. No se modificó nada."
fi

log "trayendo el último commit de main…"
git fetch --tags --force origin >/dev/null 2>&1 || fail "No se pudo consultar el repositorio. Revisá la autenticación (gh auth setup-git)."

git checkout -B main origin/main >/dev/null 2>&1 || fail "No se pudo pasar a main sin sobrescribir archivos locales."
log "desplegando $(git log -1 --format='%h %s')"

exec ./install.sh "$@"
