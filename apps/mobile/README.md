# Flux for Android (NitroUI)

The Flux mobile app is built with
[NitroUI](https://nitro-ui.com), React and TypeScript. It includes folder and server setup, the Home carousel,
continue watching,
library browsing, search, title pages with seasons and episodes, a player
surface, watchlist, collections, episode calendar, storage and
the full settings tree.

This app is standalone and excluded from the root Bun workspace so its
NitroUI/React versions and generated native projects stay independent. It has
its own `bun.lock` and `node_modules`.

## Discovery and playback

Choose **Discover titles** without connecting a library. Search shows trending titles and metadata from TMDB when online metadata is enabled. Add your own folders or pair a Flux Server to play videos. Only paired servers can supply offline downloads. Discovery does not supply video streams or downloads.

Android tries available device decoders for local files, including MKV. A paired server can also prepare or convert incompatible tracks. Direct playback previews nearby keyframes while dragging and seeks precisely on release. Live conversions restart at the chosen position on release.

## Android transition

Flux Android releases ship as `Flux-Android-<version>.apk` on GitHub. The
production package is `app.flux.local`. It installs separately from `app.flux.android`, Flux Beta
(`com.example.fluxnitro`) or Flux Legacy (`app.flux.mobile`). The first stable
install starts with a fresh local profile because those apps use different
package IDs and signing keys. Reconnect your Flux Server or Pebbly account
and add local folders again. Existing downloads and local-only history stay
with their original app.

NitroUI is the only mobile app built from this repository. If you need data
from an earlier install, reopen that app before removing it.

## Android signing

Use a private release keystore for `app.flux.local` and keep an encrypted,
recoverable copy outside the repository. Keep using that certificate for
subsequent GitHub APKs. Store the base64-encoded keystore as the GitHub secret
`FLUX_ANDROID_KEYSTORE_BASE64` and add secrets
`FLUX_ANDROID_STORE_PASSWORD`, `FLUX_ANDROID_KEY_ALIAS`, and
`FLUX_ANDROID_KEY_PASSWORD`. Set the repository variable
`FLUX_ANDROID_CERT_SHA256` to the expected certificate SHA-256 in lowercase,
without separators. The release job checks that fingerprint and the package
ID before it stages the artifact.

For local production builds, provide the same password and alias variables
and set `FLUX_ANDROID_KEYSTORE` to the absolute keystore path. The build rejects
the checked-in Beta certificate. For a disposable device build, use
`FLUX_ANDROID_TEST_SIGNING=1 bun run build:mobile`. The test package is
`app.flux.local.test`. Debug builds use `app.flux.local.dev`.

## Offline playback and Google Cast

Download Flux Server movies from their title pages and episodes from their
episode menus. **Settings → Downloads** shows progress, cancellation, removal, and
offline playback. A transfer interrupted by Android can be retried from the
beginning.
Downloaded originals require codecs the phone supports.

Open the settings drawer while playing a local MP4 or M4V to choose a Google
Cast receiver on the same Wi-Fi network. The drawer controls playback and
seeking. Closing it ends the Cast session.

## Run

```sh
cd apps/mobile
bun install
bun run start
```

Press `a` for Android or `i` for iOS. The native projects live in `android/`
and `ios/` and are checked in. Android needs JDK 17, Android SDK 36, NDK
29.0.14206865, CMake 3.22.1 and Ninja; iOS needs Xcode 27 on an Apple Silicon
Mac.

Build without a device:

```sh
ANDROID_HOME=/path/to/android-sdk \
GRADLE_USER_HOME=/path/to/gradle-cache \
bun run nitro-ui android --build-only --abi arm64-v8a
```

## Verify

From the repository root, run `bun run build:check:mobile`.

## Source map

| Path | Purpose |
| --- | --- |
| `src/App.tsx` | Root stack, bottom tabs, native tab icons |
| `src/state.tsx` | Preferences, watchlist, progress, hidden titles |
| `src/data/catalog.ts` | Local and server library, seasons, episodes, collections, air dates |
| `src/theme.ts` | Archivo typography, dark palette, gradients |
| `src/components` | Header, pressable, posters, rails, hero carousel, settings controls |
| `src/screens` | Home, Libraries, Search, Settings, Title, Player and library tools |

Preferences, progress and collections persist through the
`FluxStorage` Nitro module (SharedPreferences / UserDefaults).

## Current scope

- All primary tabs, title pages, collections, calendar, storage,
  settings pages, onboarding and server connection screens are implemented and
  interactive.
- A paired Flux Server contributes its real catalog: Home shelves, Libraries,
  Search, title details, seasons and episodes. Pairing codes and account login
  use the server's `/api/auth` endpoints, and the session persists through
  `FluxStorage`.
- Server titles stream from `/api/stream` with the paired bearer token. Watch
  progress and watchlist changes are written back to the server. Direct
  playback is attempted first; if the codec is unsupported, the player falls
  back to the server's live 720p transcode.
- Local titles play in a native AVPlayer / ExoPlayer surface with real
  progress, seeking, speed, locking, episode switching and landscape playback.
  `Add media folder` opens the native folder picker, recursively scans video
  files (`FluxLibrary`), persists the folder and feeds the scanned paths into
  Home, Libraries, Search and the player. When metadata is enabled, scans match
  recognizable titles against TMDB and group matching movies into collections.
  Storage can delete individual videos after confirmation.
- Tabs switch with a short shift/fade instead of a hard cut, with no swipe
  gesture between them. Page headers use the tightened Archivo Black face,
  skeleton groups pulse natively, and bottom sheets slide up from the bottom
  edge.
- `bun run build:android` produces the release APK and prints its SHA-256.
  `bun run icons` regenerates the full, adaptive and monochrome Flux icons
  from `src/assets/brand`. The installed app is named **Flux** on Android.
- Android can discover Flux servers over NSD and pair with a self-signed
  server after fingerprint confirmation. Native playback can show skip buttons
  or automatically skip available intro, recap and credits markers.
- The Android app supports GitHub APK updates through Android’s installer.
