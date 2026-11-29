#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
docker build --target test -t namkural-test .
docker run --rm namkural-test
docker build --target web-test .
