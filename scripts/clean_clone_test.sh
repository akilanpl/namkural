#!/usr/bin/env bash
set -euo pipefail

step="locate source repository"
temp_dir=""
clone=""
cleanup() {
  local status=$?
  if [[ -d "$clone" ]]; then
    if ! (cd "$clone" && docker compose down -v); then
      printf 'Failed: Docker Compose cleanup\n' >&2
      if (( status == 0 )); then
        status=1
      fi
    fi
  fi
  if [[ -n "$temp_dir" ]]; then
    rm -rf -- "$temp_dir"
  fi
  if (( status != 0 )); then
    printf 'Failed: %s\n' "$step" >&2
  else
    printf 'Clean clone check passed.\n'
  fi
  exit "$status"
}
trap cleanup EXIT

cd "$(dirname "${BASH_SOURCE[0]}")"
repo="$(git rev-parse --show-toplevel)"
step="clone committed source"
temp_dir="$(mktemp -d)"
clone="$temp_dir/repo"
git clone --quiet -- "$repo" "$clone"
cd "$clone"
unset SARVAM_API_KEY GROQ_API_KEY RESEED_ON_START ALLOW_TIME_OVERRIDE
export COMPOSE_PROJECT_NAME="namkural-clean-$$"

step="build and start Docker Compose"
docker compose up -d --build
step="wait for API health"
deadline=$((SECONDS + 120))
until curl --fail --silent --max-time 2 http://localhost:8000/api/health | grep -Eq '"status"[[:space:]]*:[[:space:]]*"ok"'; do
  if (( SECONDS >= deadline )); then
    exit 1
  fi
  sleep 1
done

step="check frontend HTML"
curl --fail --silent http://localhost:8000/ | grep NamKural

step="verify fixture F01 interpretation"
docker compose exec -T app python -c '
import json, sys, urllib.request
fixtures = json.load(sys.stdin)
fixture = next(row for row in fixtures if row["id"] == "F01")
request = urllib.request.Request(
    "http://127.0.0.1:8000/api/interpret",
    data=json.dumps({"transcript": fixture["transcript"], "language": "ta"}).encode(),
    headers={"Content-Type": "application/json"},
)
with urllib.request.urlopen(request, timeout=5) as response:
    draft, = json.load(response)["drafts"]
assert draft["beneficiary_id"] == 1
assert draft["gestation_or_age_months"] == 7
assert draft["activity"] == "follow_up"
print("F01: beneficiary_id=1, gestation_or_age_months=7, activity=follow_up")
' < backend/tests/fixtures/utterances.json
step="cleanup"
