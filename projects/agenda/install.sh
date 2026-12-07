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
MIN_DOCKER="20.10.0"
MIN_COMPOSE="2.0.0"
COMPOSE_VERSION="2.29.7"
APT_UPDATED=0
DOCKER=(docker)

log() { printf '[agenda] %s\n' "$*"; }
fail() { printf '[agenda] ERROR: %s\n' "$*" >&2; exit 1; }

SUDO=()
ROOT_OK=1
if [ "$(id -u)" -ne 0 ]; then
  ROOT_OK=0
  if command -v sudo >/dev/null 2>&1; then
    SUDO=(sudo)
  fi
fi

run_root() {
  if [ "${#SUDO[@]}" -eq 0 ]; then
    if [ "$ROOT_OK" != 1 ]; then
      fail "Se necesitan permisos de root para instalar dependencias. Ejecutá con sudo o como root."
    fi
    "$@"
  else
    "${SUDO[@]}" "$@"
  fi
}

docker_installed() { command -v docker >/dev/null 2>&1; }

pkg_install() {
  if command -v apt-get >/dev/null 2>&1; then
    if [ "$APT_UPDATED" != 1 ]; then
      run_root apt-get update -qq
      APT_UPDATED=1
    fi
    run_root env DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a APT_LISTCHANGES_FRONTEND=none apt-get install -y "$@"
  elif command -v dnf >/dev/null 2>&1; then
    run_root dnf install -y "$@"
  elif command -v yum >/dev/null 2>&1; then
    run_root yum install -y "$@"
  elif command -v apk >/dev/null 2>&1; then
    run_root apk add --no-cache "$@"
  else
    fail "No reconozco el gestor de paquetes; instalá manualmente: $*"
  fi
}

ensure_curl() {
  if command -v curl >/dev/null 2>&1; then return 0; fi
  log "curl no está instalado; instalando…"
  pkg_install curl ca-certificates
  command -v curl >/dev/null 2>&1 || fail "No se pudo instalar curl."
}

# Compara versiones numéricas: devuelve 0 si $1 >= $2.
version_ge() {
  awk -v have="$1" -v need="$2" 'BEGIN {
    n = split(have, a, ".")
    m = split(need, b, ".")
    for (i = 1; i <= n || i <= m; i++) {
      av = (i <= n) ? a[i] + 0 : 0
      bv = (i <= m) ? b[i] + 0 : 0
      if (av > bv) exit 0
      if (av < bv) exit 1
    }
    exit 0
  }'
}

docker_version() {
  docker --version 2>/dev/null | sed -n 's/.*[Vv]ersion \([0-9][0-9.]*\).*/\1/p' | head -n 1
}

compose() { "${DOCKER[@]}" compose "$@"; }

compose_version() {
  compose version 2>/dev/null | sed -n 's/.*[Vv]ersion v\{0,1\}\([0-9][0-9.]*\).*/\1/p' | head -n 1
}

compose_ok() {
  local current
  current="$(compose_version)"
  [ -n "$current" ] && version_ge "$current" "$MIN_COMPOSE"
}

root_docker_info() {
  if [ "${#SUDO[@]}" -eq 0 ]; then
    docker info >/dev/null 2>&1
  else
    "${SUDO[@]}" docker info >/dev/null 2>&1
  fi
}

start_docker() {
  if root_docker_info; then return 0; fi
  log "Iniciando el daemon de Docker…"
  if command -v systemctl >/dev/null 2>&1; then
    run_root systemctl enable --now docker >/dev/null 2>&1 \
      || run_root systemctl start docker >/dev/null 2>&1 \
      || true
  elif command -v service >/dev/null 2>&1; then
    run_root service docker start >/dev/null 2>&1 || true
  fi
  local i
  for i in $(seq 1 30); do
    if root_docker_info; then return 0; fi
    sleep 1
  done
  fail "Docker está instalado pero el daemon no responde. Revisá 'systemctl status docker'."
}

select_docker() {
  if [ "${#SUDO[@]}" -eq 0 ] || docker info >/dev/null 2>&1; then
    DOCKER=(docker)
  else
    DOCKER=("${SUDO[@]}" docker)
  fi
}

install_docker() {
  ensure_curl
  log "Instalando Docker Engine + Compose…"
  if command -v apk >/dev/null 2>&1; then
    pkg_install docker docker-cli-compose
    run_root rc-update add docker default >/dev/null 2>&1 || true
    run_root service docker start >/dev/null 2>&1 || true
    hash -r
    return 0
  fi

  local script
  script="$(mktemp)"
  if ! curl -fsSL https://get.docker.com -o "$script"; then
    rm -f "$script"
    fail "No se pudo descargar el instalador de Docker. Revisá la conexión o instalá Docker manualmente."
  fi
  if ! run_root sh "$script"; then
    rm -f "$script"
    fail "Falló la instalación de Docker. Instalalo manualmente y volvé a ejecutar."
  fi
  rm -f "$script"
  hash -r
}

install_compose() {
  log "Instalando el plugin Docker Compose…"
  if command -v apt-get >/dev/null 2>&1; then
    run_root apt-get update -qq || true
    run_root env DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a APT_LISTCHANGES_FRONTEND=none apt-get install -y docker-compose-plugin >/dev/null 2>&1 || true
  elif command -v dnf >/dev/null 2>&1; then
    run_root dnf install -y docker-compose-plugin >/dev/null 2>&1 || true
  elif command -v yum >/dev/null 2>&1; then
    run_root yum install -y docker-compose-plugin >/dev/null 2>&1 || true
  elif command -v apk >/dev/null 2>&1; then
    run_root apk add --no-cache docker-cli-compose >/dev/null 2>&1 || true
  fi
  if compose_ok; then return 0; fi

  ensure_curl
  local arch dir
  case "$(uname -m)" in
    x86_64 | amd64) arch="x86_64" ;;
    aarch64 | arm64) arch="aarch64" ;;
    armv7l) arch="armv7" ;;
    *) fail "Arquitectura no soportada para Docker Compose: $(uname -m)" ;;
  esac
  dir="/usr/local/lib/docker/cli-plugins"
  run_root mkdir -p "$dir"
  log "Descargando Docker Compose v$COMPOSE_VERSION…"
  if ! run_root curl -fsSL \
    "https://github.com/docker/compose/releases/download/v$COMPOSE_VERSION/docker-compose-linux-$arch" \
    -o "$dir/docker-compose"; then
    fail "No se pudo descargar Docker Compose."
  fi
  run_root chmod +x "$dir/docker-compose"
  hash -r
  compose_ok || fail "Docker Compose no quedó disponible."
}

# Instala lo que falte. Si Docker ya existe y es compatible, no lo toca.
ensure_docker() {
  local current
  if ! docker_installed; then
    install_docker
  else
    current="$(docker_version)"
    if [ -n "$current" ] && ! version_ge "$current" "$MIN_DOCKER"; then
      log "Docker $current no cumple el mínimo $MIN_DOCKER."
      if [ "$ASSUME_YES" != 1 ]; then
        printf '¿Actualizar Docker ahora? [s/N] '
        read -r reply
        case "$reply" in
          s | S | si | Si | SI) ;;
          *) fail "Docker $current no cumple el requisito mínimo $MIN_DOCKER." ;;
        esac
      fi
      install_docker
    fi
  fi

  start_docker
  select_docker

  if ! compose_ok; then
    install_compose
  fi
  compose_ok || fail "Docker Compose no cumple el requisito mínimo $MIN_COMPOSE."
  log "Docker $(docker_version) · Compose $(compose_version)"
}

# Para backup/reset-admin: no instala Docker, solo lo exige.
require_docker() {
  docker_installed || fail "Docker no está instalado; no hay una instalación para gestionar."
  start_docker
  select_docker
  compose_ok || fail "Docker Compose no está disponible; ejecutá ./install.sh para reparar la instalación."
}

check_disk() {
  local avail
  avail="$(df -Pk "$DIR" 2>/dev/null | awk 'NR==2 {print $4}')"
  if [ -n "$avail" ] && [ "$avail" -lt 2097152 ]; then
    fail "Espacio libre insuficiente en $DIR: se necesitan al menos 2 GB para construir la imagen."
  fi
}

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

# IPv4 de las interfaces locales, sin loopback; la del route default primero.
detect_ips() {
  local primary
  primary="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i <= NF; i++) if ($i == "src") { print $(i + 1); exit }}')"
  { [ -z "$primary" ] || printf '%s\n' "$primary"
    hostname -I 2>/dev/null || true
    ip -4 -o addr show scope global 2>/dev/null | awk '{print $4}' | cut -d/ -f1
  } | tr ' ' '\n' | awk '/^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ && $0 !~ /^127\./ && !seen[$0]++'
}

# Primer host que no sea localhost, loopback ni IP.
first_domain() {
  awk 'NF && $0 != "localhost" && $0 !~ /^127\./ && $0 !~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/ { print; exit }'
}

wait_healthy() {
  local cid status
  cid="$(compose ps -q agenda 2>/dev/null || true)"
  [ -n "$cid" ] || return 1
  for _ in $(seq 1 45); do
    status="$("${DOCKER[@]}" inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid" 2>/dev/null || echo unknown)"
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
MODE_EXPLICIT=0
HOST_PORT=""
HOSTS=""
DOMAIN=""
DOMAIN_DECIDED=0
ASSUME_YES=0
PURGE=0

while [ $# -gt 0 ]; do
  case "$1" in
    --demo) MODE="demo"; MODE_EXPLICIT=1 ;;
    --real) MODE="real"; MODE_EXPLICIT=1 ;;
    --port) HOST_PORT="${2:-}"; shift ;;
    --hosts) HOSTS="${2:-}"; shift ;;
    --domain) DOMAIN="${2:-}"; DOMAIN_DECIDED=1; shift ;;
    --yes) ASSUME_YES=1 ;;
    --purge) PURGE=1 ;;
    -h | --help) usage; exit 0 ;;
    *) fail "Opción desconocida: $1 (ver --help)" ;;
  esac
  shift
done

case "$COMMAND" in
  demo | real) MODE="$COMMAND"; MODE_EXPLICIT=1 ;;
  install) ;;
  backup | reset-admin | uninstall) ;;
  -h | --help) usage; exit 0 ;;
  *) fail "Comando desconocido: $COMMAND (usá install, demo, real, backup, reset-admin o uninstall)" ;;
esac

if [ "$COMMAND" != install ] && [ "$COMMAND" != demo ] && [ "$COMMAND" != real ] && [ ! -f "$ENV_FILE" ]; then
  fail "No hay una instalación previa en $DIR (.env ausente)."
fi

if [ "$COMMAND" = backup ]; then
  require_docker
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
  require_docker
  if [ -n "$(compose ps -q agenda 2>/dev/null || true)" ]; then
    compose exec -T agenda node --import tsx server/reset-admin.ts
  else
    compose run --rm --no-deps agenda node --import tsx server/reset-admin.ts
  fi
  exit 0
fi

if [ "$COMMAND" = uninstall ]; then
  if docker_installed; then
    select_docker
    compose down --remove-orphans 2>/dev/null || log "No se pudo detener el contenedor (Docker no responde); se continúa."
  else
    log "Docker no está instalado; no hay contenedor que detener."
  fi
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

if [ "$MODE_EXPLICIT" = 1 ] && [ -f "$ENV_FILE" ] && [ -s data/agenda.db ]; then
  EXISTING_MODE="real"
  if [ "$(env_get DEMO_MODE)" = "1" ]; then EXISTING_MODE="demo"; fi
  if [ "$MODE" != "$EXISTING_MODE" ]; then
    fail "Ya hay una instalación en modo $EXISTING_MODE. Para cambiarla, hacé backup y ejecutá ./install.sh uninstall --purge (se pierden los datos)."
  fi
fi

EXISTING_HOSTS="$(env_get ALLOWED_HOSTS || true)"
[ -n "$HOSTS" ] || HOSTS="$EXISTING_HOSTS"

EXISTING_DOMAIN="$(env_get PUBLIC_DOMAIN || true)"
if [ -z "$EXISTING_DOMAIN" ]; then
  EXISTING_DOMAIN="$(printf '%s' "$EXISTING_HOSTS" | tr ',' '\n' | first_domain)"
fi

# El dominio se pregunta al instalar y se confirma al actualizar.
if [ -z "$DOMAIN" ] && [ -t 0 ] && [ "$ASSUME_YES" != 1 ]; then
  DOMAIN_DECIDED=1
  if [ -n "$EXISTING_DOMAIN" ]; then
    printf 'Dominio público actual: %s. ¿Mantenerlo? [S/n] ' "$EXISTING_DOMAIN"
    read -r REPLY_DOMAIN
    case "$REPLY_DOMAIN" in
      n | N | no | No | NO)
        printf 'Nuevo dominio (vacío = sin dominio): '
        read -r DOMAIN
        ;;
      *) DOMAIN="$EXISTING_DOMAIN" ;;
    esac
  else
    printf 'Dominio público [agenda.jscompany.com.ar]: '
    read -r DOMAIN
    [ -n "$DOMAIN" ] || DOMAIN="agenda.jscompany.com.ar"
  fi
fi

if [ -z "$DOMAIN" ] && [ -n "$EXISTING_DOMAIN" ] && { [ "$ASSUME_YES" = 1 ] || [ ! -t 0 ]; }; then
  DOMAIN="$EXISTING_DOMAIN"
fi

if [ -n "$DOMAIN" ]; then
  DOMAIN="$(printf '%s' "$DOMAIN" | tr -d ' ' | tr 'A-Z' 'a-z')"
fi

if [ "$DOMAIN_DECIDED" = 1 ] && [ -n "$EXISTING_DOMAIN" ] && [ "$DOMAIN" != "$EXISTING_DOMAIN" ]; then
  HOSTS="$(printf '%s' "$HOSTS" | tr ',' '\n' | awk -v d="$EXISTING_DOMAIN" 'NF && $0 != d' | paste -sd, -)"
fi
if [ -n "$DOMAIN" ]; then
  HOSTS="$HOSTS,$DOMAIN"
fi
LOCAL_IPS="$(detect_ips | paste -sd, -)"
HOSTS="$HOSTS,localhost,127.0.0.1,$LOCAL_IPS"
HOSTS="$(printf '%s' "$HOSTS" | tr -d ' ' | tr ',' '\n' | awk 'NF && !seen[$0]++' | paste -sd, -)"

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

if [ "$(id -u)" -eq 0 ]; then
  APP_UID=1000
  APP_GID=1000
else
  APP_UID="$(id -u)"
  APP_GID="$(id -g)"
fi

TRUST_PROXY="$(env_get TRUST_PROXY || true)"
[ -n "$TRUST_PROXY" ] || TRUST_PROXY="loopback"

APP_VERSION="$(cat VERSION 2>/dev/null || true)"
[ -n "$APP_VERSION" ] || APP_VERSION="dev"
GIT_COMMIT="$(git rev-parse --short HEAD 2>/dev/null || true)"
[ -n "$GIT_COMMIT" ] || GIT_COMMIT="local"

ensure_docker
check_disk

mkdir -p data
if [ "$(id -u)" -eq 0 ]; then
  chown -R "$APP_UID:$APP_GID" data || fail "No se pudo asignar el volumen ./data al UID $APP_UID."
fi

if [ "$MODE" = real ] && [ ! -s data/agenda.db ]; then
  rm -f data/.admin-initialized
fi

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
APP_UID=$APP_UID
APP_GID=$APP_GID
ALLOWED_HOSTS=$HOSTS
PUBLIC_DOMAIN=$DOMAIN
ADMIN_TOKEN=$ADMIN_TOKEN
TZ_NAME=$TZ_NAME
TRUST_PROXY=$TRUST_PROXY
APP_VERSION=$APP_VERSION
GIT_COMMIT=$GIT_COMMIT
EOF
if [ -n "$PASSWORD_FILE" ]; then
  printf 'ADMIN_PASSWORD_FILE=/data/.admin-password\n' >> "$ENV_FILE"
fi

compose config -q >/dev/null || fail "docker-compose.yml no es válido."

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
  : > data/.admin-initialized
  log "administrador creado: usuario 'admin' con la contraseña elegida."
  log "en el primer ingreso se pedirá cambiarla."
fi

log "listo: http://localhost:$HOST_PORT"
if [ -n "$LOCAL_IPS" ]; then
  log "red local: http://$(printf '%s' "$LOCAL_IPS" | cut -d, -f1):$HOST_PORT (IPs permitidas: $LOCAL_IPS)"
fi
if [ -n "$DOMAIN" ]; then
  log "dominio configurado: https://$DOMAIN (requiere túnel/proxy apuntando al puerto $HOST_PORT)"
fi
log "comandos: ./install.sh backup | reset-admin | uninstall · ./update.sh (clon git)"
if [ "$MODE" = demo ]; then
  log "credenciales demo: admin / Demo1234! (se muestran bajo el login)"
fi
