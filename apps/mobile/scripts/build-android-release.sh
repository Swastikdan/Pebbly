#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"
if [[ -z "${JAVA_HOME:-}" ]] && [[ -x /usr/libexec/java_home ]] && /usr/libexec/java_home -v 17 >/dev/null 2>&1; then
  export JAVA_HOME="$(/usr/libexec/java_home -v 17)"
fi
export PATH="$ANDROID_HOME/platform-tools:$PATH"
if [[ -n "${JAVA_HOME:-}" ]]; then
  export PATH="$JAVA_HOME/bin:$PATH"
fi

if [[ ! -d "$ANDROID_HOME" ]]; then
  echo "Android SDK not found at $ANDROID_HOME" >&2
  echo "Set ANDROID_HOME or install the Android SDK." >&2
  exit 1
fi

if [[ "${FLUX_ANDROID_TEST_SIGNING:-}" != 1 ]]; then
  : "${FLUX_ANDROID_KEYSTORE:?Set FLUX_ANDROID_KEYSTORE to an absolute release keystore path}"
  : "${FLUX_ANDROID_STORE_PASSWORD:?Set FLUX_ANDROID_STORE_PASSWORD}"
  : "${FLUX_ANDROID_KEY_ALIAS:?Set FLUX_ANDROID_KEY_ALIAS}"
  : "${FLUX_ANDROID_KEY_PASSWORD:?Set FLUX_ANDROID_KEY_PASSWORD}"
  [[ "$FLUX_ANDROID_KEYSTORE" = /* && -f "$FLUX_ANDROID_KEYSTORE" ]] || {
    echo "Release keystore must be an existing file at an absolute path." >&2
    exit 1
  }
  signature="$(keytool -exportcert -keystore "$FLUX_ANDROID_KEYSTORE" \
    -alias "$FLUX_ANDROID_KEY_ALIAS" -storepass:env FLUX_ANDROID_STORE_PASSWORD | openssl dgst -sha256)"
  if [[ "$signature" == *fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c ]]; then
    echo "The public Beta key cannot sign production Flux." >&2
    exit 1
  fi
fi

gradle_home="${GRADLE_USER_HOME:-$HOME/.gradle}"
init_dir="$gradle_home/init.d"
init_script=""
cleanup() {
  if [[ -n "$init_script" ]]; then
    rm -f "$init_script"
  fi
}
trap cleanup EXIT

mkdir -p "$init_dir"
init_base="$(mktemp "$init_dir/flux-maven-mirror.XXXXXX")"
init_script="${init_base}.gradle"
mv "$init_base" "$init_script"
cat > "$init_script" <<'GRADLE'
import org.gradle.api.artifacts.repositories.MavenArtifactRepository

def mirrorUrl = "https://maven-central.storage-download.googleapis.com/maven2/"
def insertMirror = { repos ->
  if (repos == null) return
  int idx = repos.findIndexOf {
    it instanceof MavenArtifactRepository && it.url?.toString()?.contains("repo.maven.apache.org")
  }
  if (idx < 0) return
  if (repos.any {
    it instanceof MavenArtifactRepository && it.url?.toString()?.startsWith(mirrorUrl)
  }) return
  def mirror = repos.maven { url = mirrorUrl }
  repos.remove(mirror)
  repos.add(idx, mirror)
}

gradle.settingsEvaluated { settings ->
  insertMirror(settings.pluginManagement.repositories)
  insertMirror(settings.dependencyResolutionManagement.repositories)
}

gradle.allprojects { project ->
  // Included builds declare their repositories after this callback runs.
  // Observe additions so Nitro's Gradle plugin also uses the mirror.
  project.buildscript.repositories.all { insertMirror(project.buildscript.repositories) }
  project.repositories.all { insertMirror(project.repositories) }
}
GRADLE

bun run typecheck

build_android() {
  local attempt
  for attempt in 1 2 3; do
    if bun run nitro-ui android --build-only --release --abi "${FLUX_ANDROID_ABI:-arm64-v8a}"; then
      return 0
    fi
    if [[ "$attempt" -eq 3 ]]; then
      return 1
    fi
    echo "::warning::Android build failed on attempt ${attempt}; retrying in 15s." >&2
    sleep 15
  done
}
build_android

APK="android/app/build/outputs/apk/release/app-release.apk"
echo
echo "Flux Android APK: $PWD/$APK"
if command -v sha256sum >/dev/null; then
  sha256sum "$APK"
else
  shasum -a 256 "$APK"
fi
