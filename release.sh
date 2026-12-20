#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
ver="$(tr -d '[:space:]' < VERSION)"
sha="$(git rev-parse --short HEAD 2>/dev/null || echo dev)"
mkdir -p dist
out="dist/sketch-${ver}.js"
{
  printf '/*! sketch.js v%s (%s) | https://github.com/oldmoe/sketch.js | MIT License */\n' "$ver" "$sha"
  cat src/sketch.js
} > "$out"
echo "wrote $out"
