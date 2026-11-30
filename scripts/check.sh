#!/usr/bin/env bash
# Full local quality gate. Mirrors the CI checks, including the wasm-specific
# guard against host-only APIs that compile but panic in the browser.
set -euo pipefail

cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$PATH"

echo "== fmt =="
cargo fmt --all -- --check

echo "== clippy (native, all features) =="
cargo clippy --all-targets --all-features --locked -- -D warnings

echo "== tests =="
cargo test --all-features --locked

echo "== feature matrix =="
cargo check --all-targets --all-features --locked
cargo check --all-targets --no-default-features --features gui --locked
cargo check --all-targets --no-default-features --locked

echo "== wasm type-check =="
cargo check --lib --bins --target wasm32-unknown-unknown --all-features --locked
cargo check --lib --target wasm32-unknown-unknown --no-default-features --features gui --locked

echo "== android target check =="
./scripts/check-android.sh

echo "== store metadata =="
node --test scripts/generate-store-metadata.test.mjs
node scripts/generate-store-metadata.mjs --check

echo "== browser runtime smoke (Trunk build) =="
node scripts/wasm-smoke.mjs --self-test
trunk build --release
node scripts/wasm-smoke.mjs

echo "== wasm host-only API guard =="
CLIPPY_CONF_DIR=ci/wasm-clippy \
  cargo clippy --lib --target wasm32-unknown-unknown --no-default-features --features gui --locked -- -D warnings -D clippy::disallowed_methods

echo "All checks passed."
