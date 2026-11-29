#!/usr/bin/env bash
# Type-check and lint the Android native library.
# Kept separate so the local gate and CI use the same NDK discovery and command.
set -euo pipefail

cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$PATH"

# shellcheck source=android-env.sh
source scripts/android-env.sh

# android-activity builds its GameActivity glue with cc-rs; android-env.sh sets
# the target-scoped wrappers and the 16 KB linker flags for both ABIs.
cargo clippy --lib --target aarch64-linux-android \
    --no-default-features --features gui --locked -- -D warnings
