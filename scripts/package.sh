#!/bin/sh
# Builds dist/context-bar-for-claude-<version>.zip, ready to load or upload to a store.
set -e
cd "$(dirname "$0")/.."
version=$(node -p "require('./manifest.json').version")
out="dist/context-bar-for-claude-$version.zip"
mkdir -p dist
rm -f "$out"
zip -qr "$out" manifest.json src icons LICENSE -x '*.svg'
echo "$out"
