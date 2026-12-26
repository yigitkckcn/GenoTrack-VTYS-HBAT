#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

MODE="auto"
REBUILD_FRONTEND=false

for arg in "$@"; do
  case "$arg" in
    --docker)
      MODE="docker"
      ;;
    --local)
      MODE="local"
      ;;
    --rebuild)
      REBUILD_FRONTEND=true
      ;;
    -h|--help)
      cat <<'EOF'
Kullanım: ./run.sh [--docker | --local] [--rebuild]

Seçenekler:
  --docker    Docker Compose ile db + app yığınını derleyip başlatır
  --local     Yerel .venv + Vite dist + PostgreSQL ile başlatır
  --rebuild   Yerel modda ön yüzü (src/frontend/dist) yeniden derler
EOF
      exit 0
      ;;
    *)
      echo "Bilinmeyen parametre: $arg (yardım için --help)" >&2
      exit 1
      ;;
  esac
done

if [[ -d "/home/linuxbrew/.linuxbrew/bin" ]]; then
  export PATH="/home/linuxbrew/.linuxbrew/bin:$PATH"
fi
if [[ -d "$HOME/.local/bin" ]]; then
  export PATH="$HOME/.local/bin:$PATH"
fi

if [[ -f ".env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source ".env"
  set +a
fi

if [[ "$MODE" == "auto" ]]; then
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    MODE="docker"
  else
    MODE="local"
  fi
fi

if [[ "$MODE" == "docker" ]]; then
  echo "[GenoTrack] Docker Compose başlatılıyor..."
  exec docker compose up --build
fi

echo "[GenoTrack] Yerel mod hazırlanıyor..."

# 1. Python .venv kurulumu
if [[ ! -x ".venv/bin/uvicorn" ]]; then
  echo "[GenoTrack] Python sanal ortamı (.venv) kuruluyor..."
  if command -v uv >/dev/null 2>&1; then
    uv venv --python 3.12 .venv
    uv pip install --python .venv/bin/python -e ".[dev]"
  else
    python3 -m venv .venv
    .venv/bin/pip install -e ".[dev]"
  fi
fi

# 2. Frontend dist/ kurulumu
if [[ "$REBUILD_FRONTEND" == true || ! -f "src/frontend/dist/index.html" ]]; then
  echo "[GenoTrack] Ön yüz derleniyor (src/frontend/dist)..."
  (
    cd src/frontend
    if [[ ! -d "node_modules" ]]; then
      npm ci
    fi
    npm run build
  )
fi

# 3. Yerel PostgreSQL (DATABASE_URL verilmemişse .pgdata başlat)
STARTED_LOCAL_PG=false
PGDATA_DIR="$ROOT_DIR/.pgdata"
UVICORN_PID=""

cleanup() {
  if [[ -n "$UVICORN_PID" ]] && kill -0 "$UVICORN_PID" 2>/dev/null; then
    kill -TERM "$UVICORN_PID" 2>/dev/null || true
    wait "$UVICORN_PID" 2>/dev/null || true
  fi
  if [[ "$STARTED_LOCAL_PG" == true && -d "$PGDATA_DIR" ]]; then
    STARTED_LOCAL_PG=false
    echo "[GenoTrack] Yerel PostgreSQL (.pgdata) durduruluyor..."
    pg_ctl -D "$PGDATA_DIR" stop -m fast >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT INT TERM

if [[ -z "${DATABASE_URL:-}" ]]; then
  if ! command -v initdb >/dev/null 2>&1 || ! command -v pg_ctl >/dev/null 2>&1; then
    echo "Hata: DATABASE_URL tanımlı değil ve yerel PostgreSQL (initdb/pg_ctl) bulunamadı." >&2
    exit 1
  fi

  LOCAL_PG_PORT="${LOCAL_PG_PORT:-5439}"
  LOCAL_PG_USER="${USER:-postgres}"
  LOCAL_PG_DB="${POSTGRES_DB:-genotrack_dev}"

  if [[ ! -f "$PGDATA_DIR/PG_VERSION" ]]; then
    echo "[GenoTrack] Yerel PostgreSQL veri dizini oluşturuluyor (.pgdata)..."
    initdb -D "$PGDATA_DIR" -A trust --encoding=UTF8 --locale=C.UTF-8 >/dev/null
  fi

  if ! pg_ctl -D "$PGDATA_DIR" status >/dev/null 2>&1; then
    echo "[GenoTrack] Yerel PostgreSQL başlatılıyor (127.0.0.1:${LOCAL_PG_PORT})..."
    pg_ctl -D "$PGDATA_DIR" -l "$PGDATA_DIR/postgres.log" \
      -o "-p ${LOCAL_PG_PORT} -h 127.0.0.1 -k ${PGDATA_DIR}" start >/dev/null
    STARTED_LOCAL_PG=true
  fi

  if ! psql -h 127.0.0.1 -p "$LOCAL_PG_PORT" -U "$LOCAL_PG_USER" -d postgres -tAc \
    "SELECT 1 FROM pg_database WHERE datname='${LOCAL_PG_DB}'" | grep -q 1; then
    createdb -h 127.0.0.1 -p "$LOCAL_PG_PORT" -U "$LOCAL_PG_USER" "$LOCAL_PG_DB"
  fi

  export DATABASE_URL="postgresql://${LOCAL_PG_USER}@127.0.0.1:${LOCAL_PG_PORT}/${LOCAL_PG_DB}"
fi

# 4. Yerel çalışma değişkenleri
if [[ -z "${JWT_SECRET_KEY:-}" ]]; then
  JWT_SECRET_KEY="$(.venv/bin/python -c 'import secrets; print(secrets.token_hex(24))')"
  export JWT_SECRET_KEY
fi
export STATIC_DIR="${STATIC_DIR:-src/frontend/dist}"
export AUTO_INIT_DB="${AUTO_INIT_DB:-true}"
export SEED_DEMO_PASSWORD="${SEED_DEMO_PASSWORD:-ChangeMeDemo123!}"
APP_PORT="${PORT:-8000}"

echo "[GenoTrack] Uygulama açılıyor: http://127.0.0.1:${APP_PORT}"
echo "[GenoTrack] Demo hesaplar (parola: ${SEED_DEMO_PASSWORD}):"
echo "  - admin@genotrack.local"
echo "  - tech@genotrack.local"
echo "  - researcher@genotrack.local"

.venv/bin/uvicorn src.backend.main:app --host 0.0.0.0 --port "$APP_PORT" &
UVICORN_PID=$!
wait "$UVICORN_PID"
