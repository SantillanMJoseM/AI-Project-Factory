#!/usr/bin/env bash
# Instalador de Agenda Consultorios (demo o instalación privada).
# Uso:
#   ./install.sh [demo|real] [--port N] [--hosts h1,h2] [--domain d] [--yes]
#   ./install.sh backup
#   ./install.sh reset-admin
#   ./install.sh uninstall [--purge] [--yes]
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"
ENV_FILE="$DIR/.env"

log() { printf '[agenda] %s\n' "$*"; }
fail() { printf '[agenda] ERROR: %s\n' "$*" >&2; exit 1; }

need_docker() {
  command -v docker >/dev/null 2>&1 || fail "Docker no está instalado. Instalá Docker Engine y el plugin Compose, y volvé a ejecutar."
  docker compose version >/dev/null 2>&1 || fail "Falta el plugin 'docker compose' (Docker Compose v2)."
  docker info >/dev/null 2>&1 || fail "Tu usuario no puede acceder al daemon de Docker. Agregalo al grupo docker o ejecutá con permisos adecuados."
}

compose() { docker compose "$@"; }

env_get() {
  [ -f "$ENV_FILE" ] || return 0
  sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1
}

token() {
  head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n'
}

port_free() {
  ! (exec 3<>"/dev/tcp/127.0.0.1/$1") >/dev/null 2>&1
}

pick_port() {
  local p
  for p in $(seq 8080 8099); do
    if port_free "$p"; then printf '%s' "$p"; return 0; fi
  done
  fail "No hay puertos libres entre 8080 y 8099. Liberá uno o pasá --port."
}

wait_healthy() {
  local cid status
  cid="$(compose ps -q agenda 2>/dev/null || true)"
  [ -n "$cid" ] || return 1
  for _ in $(seq 1 45); do
    status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid" 2>/dev/null || echo unknown)"
    case "$status" in
      healthy) return 0 ;;
      unhealthy | exited | dead) return 1 ;;
    esac
    sleep 2
  done
  return 1
}

usage() {
  sed -n '2,7p' "$0" | sed 's/^# \{0,1\}//'
}

COMMAND="${1:-install}"
if [ $# -gt 0 ]; then shift; fi

MODE=""
HOST_PORT=""
HOSTS=""
DOMAIN=""
ASSUME_YES=0
PURGE=0

while [ $# -gt 0 ]; do
  case "$1" in
    --demo) MODE="demo" ;;
    --real) MODE="real" ;;
    --port) HOST_PORT="${2:-}"; shift ;;
    --hosts) HOSTS="${2:-}"; shift ;;
    --domain) DOMAIN="${2:-}"; shift ;;
    --yes) ASSUME_YES=1 ;;
    --purge) PURGE=1 ;;
    -h | --help) usage; exit 0 ;;
    *) fail "Opción desconocida: $1 (ver --help)" ;;
  esac
  shift
done

case "$COMMAND" in
  demo | real) MODE="$COMMAND" ;;
  install) ;;
  backup | reset-admin | uninstall) ;;
  -h | --help) usage; exit 0 ;;
  *) fail "Comando desconocido: $COMMAND (usá install, demo, real, backup, reset-admin o uninstall)" ;;
esac

if [ "$COMMAND" != install ] && [ "$COMMAND" != demo ] && [ "$COMMAND" != real ] && [ ! -f "$ENV_FILE" ]; then
  fail "No hay una instalación previa en $DIR (.env ausente)."
fi

need_docker

if [ "$COMMAND" = backup ]; then
  mkdir -p data/backups
  STAMP="$(date +%Y%m%d-%H%M%S)"
  TARGET="/data/backups/agenda-$STAMP.db"
  if [ -n "$(compose ps -q agenda 2>/dev/null || true)" ]; then
    compose exec -T agenda node --import tsx server/backup.ts "$TARGET"
  else
    compose run --rm --no-deps agenda node --import tsx server/backup.ts "$TARGET"
  fi
  log "copia guardada en ./data/backups/agenda-$STAMP.db"
  exit 0
fi

if [ "$COMMAND" = reset-admin ]; then
  if [ -n "$(compose ps -q agenda 2>/dev/null || true)" ]; then
    compose exec -T agenda node --import tsx server/reset-admin.ts
  else
    compose run --rm --no-deps agenda node --import tsx server/reset-admin.ts
  fi
  exit 0
fi

if [ "$COMMAND" = uninstall ]; then
  compose down --remove-orphans
  if [ "$PURGE" = 1 ]; then
    if [ "$ASSUME_YES" != 1 ]; then
      printf 'Esto borra la base de datos y la configuración. Escribí BORRAR para confirmar: '
      read -r answer
      [ "$answer" = "BORRAR" ] || fail "Cancelado; no se borró nada."
    fi
    rm -rf data .env
    log "contenedor, datos y configuración eliminados."
  else
    log "contenedor eliminado. Los datos quedaron en ./data (usá --purge para borrarlos)."
  fi
  exit 0
fi

# ---------- Instalación / actualización ----------

if [ -z "$MODE" ]; then
  if [ -f "$ENV_FILE" ]; then
    [ "$(env_get DEMO_MODE)" = "1" ] && MODE="demo" || MODE="real"
  else
    MODE="demo"
  fi
fi

[ -n "$HOSTS" ] || HOSTS="$(env_get ALLOWED_HOSTS || true)"
if [ -n "$DOMAIN" ]; then
  HOSTS="$DOMAIN,localhost,127.0.0.1"
fi
HOSTS="$(printf '%s' "$HOSTS" | tr -d ' ' | tr ',' '\n' | sed '/^$/d' | paste -sd, -)"

if [ -z "$HOST_PORT" ]; then
  HOST_PORT="$(env_get HOST_PORT || true)"
fi
if [ -z "$HOST_PORT" ]; then
  HOST_PORT="$(pick_port)"
fi
case "$HOST_PORT" in
  '' | *[!0-9]*) fail "--port debe ser un número entre 1 y 65535" ;;
esac
[ "$HOST_PORT" -ge 1 ] && [ "$HOST_PORT" -le 65535 ] || fail "--port debe ser un número entre 1 y 65535"

ADMIN_TOKEN="$(env_get ADMIN_TOKEN || true)"
[ -n "$ADMIN_TOKEN" ] || ADMIN_TOKEN="$(token)"

TZ_NAME="$(env_get TZ_NAME || true)"
[ -n "$TZ_NAME" ] || TZ_NAME="America/Argentina/Cordoba"

DEMO_MODE=0
if [ "$MODE" = demo ]; then DEMO_MODE=1; fi

mkdir -p data

PASSWORD_FILE=""
if [ "$MODE" = real ] && [ ! -f data/.admin-initialized ]; then
  printf 'Contraseña inicial del administrador (mínimo 10 caracteres): '
  read -r -s PASSWORD_ONE
  printf '\nRepetir contraseña: '
  read -r -s PASSWORD_TWO
  printf '\n'
  [ "$PASSWORD_ONE" = "$PASSWORD_TWO" ] || fail "Las contraseñas no coinciden."
  [ "${#PASSWORD_ONE}" -ge 10 ] || fail "La contraseña debe tener al menos 10 caracteres."
  PASSWORD_FILE="$DIR/data/.admin-password"
  (umask 077 && printf '%s' "$PASSWORD_ONE" > "$PASSWORD_FILE")
fi

umask 077
cat > "$ENV_FILE" <<EOF
# Generado por install.sh el $(date -u +%Y-%m-%dT%H:%M:%SZ)
DEMO_MODE=$DEMO_MODE
HOST_PORT=$HOST_PORT
APP_UID=$(id -u)
APP_GID=$(id -g)
ALLOWED_HOSTS=$HOSTS
ADMIN_TOKEN=$ADMIN_TOKEN
TZ_NAME=$TZ_NAME
EOF
if [ -n "$PASSWORD_FILE" ]; then
  printf 'ADMIN_PASSWORD_FILE=/data/.admin-password\n' >> "$ENV_FILE"
fi

log "modo: $MODE · puerto: $HOST_PORT · hosts: ${HOSTS:-todos}"
log "construyendo y levantando el contenedor…"
if ! compose up -d --build; then
  compose logs --tail=40 agenda || true
  fail "No se pudo levantar el contenedor."
fi

if ! wait_healthy; then
  compose logs --tail=60 agenda || true
  if [ -n "$PASSWORD_FILE" ]; then rm -f "$PASSWORD_FILE"; fi
  fail "El contenedor no quedó saludable. Revisá los logs de arriba."
fi

if [ -n "$PASSWORD_FILE" ]; then
  rm -f "$PASSWORD_FILE"
  touch data/.admin-initialized
  log "administrador creado: usuario 'admin' con la contraseña elegida."
  log "en el primer ingreso se pedirá cambiarla."
fi

log "listo: http://localhost:$HOST_PORT"
if [ -n "$DOMAIN" ]; then
  log "dominio configurado: https://$DOMAIN (requiere túnel/proxy apuntando al puerto $HOST_PORT)"
fi
log "comandos: ./install.sh backup | reset-admin | uninstall"
if [ "$MODE" = demo ]; then
  log "credenciales demo: admin / Demo1234! (se muestran bajo el login)"
fi
