#!/usr/bin/env bash
# Shared Android environment for target checks and native builds.
# Sourced by scripts/check-android.sh and scripts/build-android.sh.

# Keep this in sync with ndkVersion in android/app/build.gradle.kts.
pinned_ndk="28.2.13676358"
android_sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
android_ndk=""
# Prefer the pinned SDK path. CI runners set ANDROID_NDK_HOME to their
# preinstalled NDK (often r27), which would silently override the installed
# r28 and fail the 16 KB check.
if [[ -n "$android_sdk" && -d "$android_sdk/ndk/$pinned_ndk" ]]; then
  android_ndk="$android_sdk/ndk/$pinned_ndk"
elif [[ -n "${ANDROID_NDK_HOME:-}" && -d "$ANDROID_NDK_HOME" ]]; then
  android_ndk="$ANDROID_NDK_HOME"
elif [[ -n "$android_sdk" ]]; then
  android_ndk="$(find "$android_sdk/ndk" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | sort -V | tail -n 1)"
fi
if [[ -z "$android_ndk" || ! -d "$android_ndk" ]]; then
  echo "Android NDK not found. Set ANDROID_NDK_HOME or install NDK r28+." >&2
  return 1 2>/dev/null || exit 1
fi

# SDK manager writes `Pkg.Revision = 28.2...` with spaces on some hosts.
revision="$(grep '^Pkg\.Revision[[:space:]]*=' "$android_ndk/source.properties" 2>/dev/null | cut -d= -f2 | tr -d '[:space:]' || true)"
revision_major="${revision%%.*}"
if [[ -z "$revision_major" || "$revision_major" -lt 28 ]]; then
  echo "Android NDK $android_ndk is older than r28; 16 KB alignment needs r28+." >&2
  return 1 2>/dev/null || exit 1
fi

case "$(uname -s)" in
  Linux) android_os=linux ;;
  Darwin) android_os=darwin ;;
  *)
    echo "Unsupported host OS for Android builds: $(uname -s)" >&2
    return 1 2>/dev/null || exit 1
    ;;
esac
case "$(uname -m)" in
  x86_64) android_arch=x86_64 ;;
  arm64|aarch64) android_arch=aarch64 ;;
  *)
    echo "Unsupported host architecture for Android builds: $(uname -m)" >&2
    return 1 2>/dev/null || exit 1
    ;;
esac

android_bin="$android_ndk/toolchains/llvm/prebuilt/$android_os-$android_arch/bin"
for abi in aarch64 x86_64; do
  clang="$android_bin/${abi}-linux-android26-clang"
  clangxx="$android_bin/${abi}-linux-android26-clang++"
  llvm_ar="$android_bin/llvm-ar"
  if [[ ! -x "$clang" || ! -x "$clangxx" || ! -x "$llvm_ar" ]]; then
    echo "NDK at $android_ndk is missing the $abi toolchain ($android_os-$android_arch)." >&2
    return 1 2>/dev/null || exit 1
  fi
  env_prefix="CC_${abi}_linux_android"
  export "$env_prefix=$clang"
  env_prefix="CXX_${abi}_linux_android"
  export "$env_prefix=$clangxx"
  env_prefix="AR_${abi}_linux_android"
  export "$env_prefix=$llvm_ar"
done

export ANDROID_NDK_HOME="$android_ndk"
# NDK r28 aligns native libraries by default. Keeping the explicit flags means
# an accidentally older NDK cannot silently produce a non-16 KB library.
export RUSTFLAGS="${RUSTFLAGS:-} -C link-arg=-Wl,-z,max-page-size=16384 -C link-arg=-Wl,-z,common-page-size=16384"
