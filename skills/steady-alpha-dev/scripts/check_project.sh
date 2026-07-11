#!/usr/bin/env bash
set -euo pipefail

project_root="${1:-/Users/zhouwan/Documents/Codex/股票相关}"
cd "$project_root"

git diff --check
npm run lint
./node_modules/.bin/tsc --noEmit
npm test
