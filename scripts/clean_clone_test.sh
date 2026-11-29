#!/usr/bin/env bash
set -euo pipefail

port="${NAMKURAL_PORT:-8000}"
step="preflight Docker and port $port"
docker --version
docker compose version
docker info >/dev/null
if command -v lsof >/dev/null && lsof -nP -iTCP:"$port" -sTCP:LISTEN; then
  printf 'Failed: port %s already has a listener.\n' "$port" >&2
  exit 1
fi

repo="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
temp_dir="$(mktemp -d)"
clone="$temp_dir/repo"
project="namkural-clean-$$-$(date +%s)"
started=false
unset SARVAM_API_KEY GROQ_API_KEY RESEED_ON_START ALLOW_TIME_OVERRIDE

compose() {
  docker compose --env-file /dev/null -p "$project" "$@"
}

cleanup() {
  local status=$?
  if [[ "$started" == true ]]; then
    if ! (cd "$clone" && compose down -v); then
      printf 'Failed: cleanup of %s\n' "$project" >&2
      status=1
    fi
  fi
  rm -rf -- "$temp_dir"
  if (( status != 0 )); then
    printf 'Failed: %s\n' "$step" >&2
  else
    printf 'Clean clone check passed.\n'
  fi
  exit "$status"
}
trap cleanup EXIT

step="clone committed source"
git clone --quiet -- "$repo" "$clone"
cd "$clone"
test ! -e .env
git rev-parse --short HEAD

step="validate Compose defaults"
compose config -q
step="build and wait for container health"
started=true
compose up -d --build --wait --wait-timeout 120

step="verify static assets, F01 and confirmation"
smoke="$(cat scripts/release_smoke.py)"
visit_id="$(compose exec -T app python -c "$smoke" --fixture - < backend/tests/fixtures/utterances.json)"

step="restart without removing the data volume"
compose restart app
compose up -d --no-recreate --wait --wait-timeout 120
step="verify persisted visit after restart"
compose exec -T app python -c "$smoke" --persisted-id "$visit_id"
step="cleanup"
