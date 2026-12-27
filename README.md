# Pebbly + Flux

Use Pebbly on the web and Flux on your phone. Both use the same Pebbly account, watchlist, episode history, collections and recommendations. Flux still works offline with local media and can connect to an existing Flux Server.

## Repository

| Directory | Contents |
| --- | --- |
| [apps/web](apps/web) | Pebbly website, Clerk sign-in, Nitro API, Cloudflare Worker, D1 schema and migrations |
| [apps/mobile](apps/mobile) | Flux NitroUI app, Kotlin and Swift modules, native player, downloads, Cast and tracking tools |
| [packages](packages) | Only the Flux media parser, metadata rules and server contracts needed by the mobile app |

The web and phone projects keep their original lockfiles. The Flux desktop apps, web player and media server are excluded. A separate Flux Server remains optional for LAN playback and necessary for server downloads.

## Run locally

Use Node 24, pnpm 12.9.1 and Bun 1.5.0. From the root, run the following once.

```sh
bun run setup
cd apps/web
cp .env.example .env.local
pnpm db:migrate:local
```

Fill in the public Clerk and TMDB settings in the web environment and put the private Clerk credentials in the ignored local Worker secrets file, following [Pebbly setup](apps/web/README.md). Use two terminals at the root for `bun run web` and `bun run mobile`. The [mobile guide](apps/mobile/README.md) lists the Android SDK, NDK and iOS prerequisites.

## Connect a phone

1. Deploy the combined Worker for the environment you intend to test. The inherited Wrangler files refer to the original Pebbly production and preview resources. Review the Worker name, D1 binding and secrets before any remote command. For a separate installation use its own database, apply the migrations in order and update the HTTPS origin and handoff allowlist in [pebbly.ts](apps/mobile/src/pebbly.ts). The existing production URL remains the default.
2. On the phone, open **Settings → Pebbly sync**. Follow the device link, sign in on the website and approve the matching code. Previously issued tokens retain basic sync only. Disconnect and pair again after the updated Worker is live to approve the new permissions.
3. Use **Watchlist → Pebbly** for activity, undo, backups, releases, notifications, yearly insights, account preferences and JSON file transfer. A backup restore replaces watchlist membership across devices. JSON imports merge matching items and add watched episodes. The native file picker accepts up to 16 MiB.
4. Open **Search → Discover** for private or personalized picks. Choose a reference from your watchlist, a collection, or the title menu. The account needs Pebbly's AI recommendations permission. Catalog browsing by genre, keyword and upcoming date also works without linking. Optional external playback follows the website's feature permissions.
5. Open a synced collection and choose **Manage in Pebbly** for visibility, sharing, description, ranking, color, cloning and bulk actions. Shared pages open on the website.

The website handles Clerk authorization, device revocation, full account export, deletion and administration. The mobile app keeps Flux's existing theme and navigation. It uses native components for tracking. Mobile updates use this project's release feed. GitHub's anonymous updater needs publicly accessible signed release assets and cannot download private releases. Distribute private test builds separately. Do not publish the repository or include signing keys to enable updates.

## Sync behavior

The native client pairs through the existing device-code flow. The actions endpoint accepts a new tracking token, validates requests against the same schemas as the web handlers and derives the account from the token. Device tokens have no administrative access. Revoke access from the website's **Connect Flux** page.

Watchlist changes, collections, watched episodes and viewing sessions queue in local storage while offline. The foreground refresh runs every minute. Movies send percentage changes in five-point increments. Episodes count as watched at 95% or by manual selection. Watch time counts active playback and is flushed on pause, episode changes, exit and periodic checkpoints. Seeking does not contribute the skipped duration. Exact playback offsets remain with Flux. Discover, alerts, insights, restores and file transfers need a connection.

## Verification

```sh
bun run check
```

The command type-checks both apps, tests the mobile code, bundles Android JavaScript, lints and tests the website, builds the production Worker, then runs [the device API smoke test](apps/web/scripts/device-smoke.cjs) against a disposable local D1 database. No live account or production credentials are needed for those checks. The root CI workflow also requests a native Android debug build. The original nested web deployment workflows are inactive at this repository level. No automatic deployment is configured.

For device testing, verify that a title saved on the website appears on the phone, mark one episode offline, reconnect, and verify the same episode on the website. Test JSON import and export in the system file picker. Revoke the device on the website, then check that further sync requests are rejected.

## Source snapshots

- Pebbly web and backend from Swastikdan/Pebbly at a3c09f48ad0a5ec7a41d4eaf68965d1a983bffbf. See [web license](apps/web/LICENSE).
- Flux mobile and shared TypeScript from Swastikdan/Flux at da9e0e942a47a6a0f0843b73bcd552179ecdf650. The original [third-party notices](apps/mobile/src/data/open-source-licenses.json) are included. The web license only covers the Pebbly portion.
