#!/usr/bin/env bash
# Build r7crypto's native libraries into the Gradle jniLibs directory.
# Kept separate from the Gradle build so the .so output has one source of truth.
set -euo pipefail

cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$PATH"
source scripts/android-env.sh

if ! command -v cargo-ndk >/dev/null 2>&1; then
  echo "cargo-ndk is required. Install it with: cargo install cargo-ndk --locked" >&2
  exit 1
fi

rm -rf android/app/src/main/jniLibs
cargo ndk \
  -t arm64-v8a -t x86_64 \
  -P 26 \
  -o android/app/src/main/jniLibs \
  build --release --no-default-features --features gui --locked
