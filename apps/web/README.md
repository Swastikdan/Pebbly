# Pebbly

Pebbly is a full-stack movie and TV show discovery app built with TanStack Start, Cloudflare Workers, D1 (SQLite), Drizzle ORM, Valibot, Clerk, Cloudflare Workers AI, and TMDB metadata. It has media browsing, persistent watchlists, per-episode progress tracking, ranked custom collections, and conversational discovery with optional personalization.
---

[![Deploy Preview](https://github.com/Swastikdan/Pebbly/actions/workflows/preview.yml/badge.svg)](https://github.com/Swastikdan/Pebbly/actions/workflows/preview.yml)
[![Deploy Production](https://github.com/Swastikdan/Pebbly/actions/workflows/deploy.yml/badge.svg)](https://github.com/Swastikdan/Pebbly/actions/workflows/deploy.yml)

## Documentation

In-depth architecture docs live in the [`docs/`](./docs/) folder:

| Document                                                   | Covers                                                                |
| :--------------------------------------------------------- | :-------------------------------------------------------------------- |
| [Architecture](./docs/architecture.md)                     | Tech stack, layers, request flows, deployment & CI                    |
| [Server Layer](./docs/server-layer.md)                     | Nitro, server functions, auth, RBAC, AI engine                        |
| [Client Layer](./docs/client-layer.md)                     | Routing, data fetching, state, repository pattern, optimistic updates |
| [Data Model](./docs/data-model.md)                         | Every D1 table, index, constraint & migration                         |
| [Architecture Decisions](./docs/architecture-decisions.md) | ADRs, why the code is shaped the way it is                            |
| [File Reference](./docs/file-reference.md)                 | A per-file map of the entire repository                               |
| [Contributing](./docs/contributing.md)                     | How to keep the docs accurate as the code changes                     |

---

## Key features

### Media discovery and watchlist

- Browse trending, popular, top-rated, upcoming, and curated movie/TV collections.
- Cross-media search with genre, media type, and keyword filters.
- Detail pages with cast/crew info, trailers, season/episode browsers, and optional external-player redirect links.
- Watchlist statuses (`watch-later`, `watching`, `done`, `dropped`), per-episode progress, and reaction tags (`loved`, `liked`, `mixed`, `not-for-me`, `recommended`).
- Custom collections with public share pages (`/c/<id>`): choose an accent color, add or remove titles from the collection picker, and optionally rank titles with drag-to-reorder controls. Owners can edit, clone, and bulk-manage titles; visitors only see public collections. Watchlists and collections sync across devices via Cloudflare D1.
- Light/dark/system themes resolved before first paint (no flash of the wrong palette).

### Discover

- Ask for a film or show by mood, genre, language, year, runtime or a reference title. Refine results without a watchlist.
- Find similar titles from media details, a watchlist or a collection. Discover checks catalog facts with TMDB and explains each match.
- Temporary feedback stays in the current visit. Save a title to the watchlist, save a set to Past picks or explicitly remember preferences. Manage personalization and export data in Privacy center.
- Discover uses the existing `ai-recommendations` permission. Apply D1 migrations through `0018_discovery_preferences.sql` before release. The built-in parser works without AI. Set the Worker variable `DISCOVER_AI_ENABLED=true` only after reviewing the provider's retention and logging settings. This allows Workers AI to interpret additional wording.

---

## Tech stack

| Layer                | Technology                                                                                                        |
| :------------------- | :---------------------------------------------------------------------------------------------------------------- |
| **Framework**        | [TanStack Start](https://tanstack.com/start) + [TanStack Router](https://tanstack.com/router) + React 19          |
| **Host & Compute**   | [Cloudflare Workers](https://workers.cloudflare.com/) (Nitro `cloudflare_module` preset)                          |
| **Database**         | [Cloudflare D1](https://developers.cloudflare.com/d1/) (SQLite) via [Drizzle ORM](https://orm.drizzle.team/)      |
| **Validation**       | [Valibot](https://valibot.dev/) (Lightweight, modular schema validation)                                          |
| **Authentication**   | [Clerk](https://clerk.com/) (`@clerk/react` + `@clerk/backend` JWT verification)                                  |
| **AI Engine**        | Cloudflare Workers AI binding (`@cf/meta/llama-3.1-8b-instruct-fast`, JSON mode)                                  |
| **Styling**          | Tailwind CSS 4, [coss ui](https://coss.com/ui) components on Base UI (`@base-ui/react`), light/dark/system themes |
| **Data Fetching**    | TanStack Query (React Query)                                                                                      |
| **State Management** | Zustand                                                                                                           |
| **Tooling**          | Vite 8, Prettier (formatting) + Biome (linting), TypeScript, Wrangler                                             |

---

## Project structure

```text
├── drizzle/                         # Drizzle generated SQL migrations for Cloudflare D1
├── server/                          # Nitro server routes and scheduled tasks
│   └── tasks/snapshots.ts           # Daily watchlist snapshots cron task
├── src/
│   ├── server/                      # Co-located backend server functions & database layer
│   │   ├── db/                      # D1 database schema & Drizzle client
│   │   ├── helpers/                 # Shared DB logic (watch items, episode sync, snapshots)
│   │   ├── fns/                     # Type-safe TanStack Start server functions (rpc guards, watchlist, lists, recs, admin)
│   │   ├── schema/                  # Valibot schemas & typed API result contracts
│   │   ├── auth.server.ts           # Clerk server-side JWT verification & user resolution
│   │   ├── prompts.ts               # Context-aware prompt builders for AI recommendations
│   │   ├── ai.ts                    # Workers AI client
│   │   └── rbac.ts                  # Role-based access control & feature flags
│   ├── lib/                         # Core utilities, query keys, TMDB queries
│   │   ├── data/                    # Optimistic journal, op builders, watchlist queries
│   │   ├── repository/              # Remote/local mutation layer (repository pattern)
│   │   └── query/                   # TanStack Query client, provider, key factory
│   ├── components/                  # UI components (coss ui on Base UI) & domain widgets
│   │   ├── ui/                      # Base UI-based primitives + theming
│   │   ├── discovery/                  # Discover screens, session and home rail
│   │   ├── external-player-link.tsx # Play link that opens the external player
│   │   └── media-card.tsx           # Reusable media grid/carousel card
│   ├── stores/                      # Zustand guest/local stores (watchlist, lists, progress, daily pick)
│   ├── hooks/                       # Custom hooks (watchlist, watch progress, theme, recommendations, RBAC)
│   ├── routes/                      # TanStack file-based routes (incl. public /c/$id list pages)
│   ├── domain/                      # Dependency-free shared domain contracts
│   └── types.d.ts                   # Query-shape declarations
├── wrangler.toml                    # Cloudflare Workers & D1 configuration
├── wrangler.preview.toml            # Preview Worker config for cf-* branches
├── drizzle.config.ts                # Drizzle Kit migration generator config
└── drizzle.studio.config.ts         # Drizzle Studio dashboard config
```

---

## Getting started

### Prerequisites

- Node.js 22+
- `pnpm` (v10+)
- A TMDB API Read Access Token
- A Clerk Application
- A Cloudflare Account (with D1 and Workers AI enabled)
- A Google Gemini API Key (optional, local-development fallback only)
- A PostHog project (the project token is safe to expose in the browser)

### Environment setup

1. **Clone the repository:**

   ```bash
   git clone https://github.com/Swastikdan/Pebbly.git
   cd Pebbly
   ```

2. **Install dependencies:**

   ```bash
   pnpm install
   ```

3. **Configure environment variables:**
   Create a `.env` or `.dev.vars` file in the project root (see
   `.env.example`; local dev secrets live in `.dev.vars`, production secrets
   use `wrangler secret put`):

   ```env
   # Clerk Auth
   VITE_CLERK_PUBLISHABLE_KEY=pk_test_YOUR_CLERK_PUBLISHABLE_KEY
   VITE_CLERK_ISSUER_URL=https://your-app.clerk.accounts.dev

   # App URLs
   VITE_PUBLIC_APP_URL=http://localhost:3000

   # TMDB API (read-only public API key, safe for client)
   VITE_PUBLIC_TMDB_ACCESS_TOKEN=your_tmdb_read_access_token
   VITE_PUBLIC_TMDB_API_URL=https://api.themoviedb.org/3

   # PostHog (disabled locally unless VITE_PUBLIC_APP_ENV is preview/production)
   VITE_PUBLIC_POSTHOG_PROJECT_TOKEN=phc_your_project_token
   VITE_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com


   # Clerk server-side session verification (@clerk/backend)
   CLERK_SECRET_KEY=sk_test_YOUR_CLERK_SECRET_KEY
   CLERK_ISSUER_URL=https://your-app.clerk.accounts.dev

   # Cloudflare (needed for `pnpm db:studio` dashboard & GitHub Actions)
   CLOUDFLARE_API_TOKEN=your_cloudflare_api_token
   CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id
   ```

4. **Initialize the local database:**
   ```bash
   pnpm db:migrate:local
   ```

---

## Running locally

- **Run frontend dev server (Vite + Node SSR):**

  ```bash
  pnpm dev
  ```

- **Run full Cloudflare Workers + Miniflare D1 emulator locally:**

  ```bash
  pnpm preview:cf
  ```

- **Run TypeScript validation & Biome linting:**
  ```bash
  pnpm typecheck
  pnpm lint
  ```

---

## Database and migrations

- **Generate new SQL migration after editing `src/server/db/schema.ts`:**

  ```bash
  pnpm db:generate
  ```

- **Apply migrations to local database (`.wrangler` emulator):**

  ```bash
  pnpm db:migrate:local
  ```

- **Apply migrations to remote Cloudflare D1 database (Production):**

  ```bash
  pnpm db:migrate:prod
  ```

- **Open Drizzle Studio to view/edit database tables in your browser:**
  ```bash
  pnpm db:studio
  ```

---

## Deploying to Cloudflare

Before the first deploy, add these GitHub Actions secrets from your PostHog
project settings. The workflows inject them at build time for both preview and
production; local development intentionally does not send analytics.

- `VITE_PUBLIC_POSTHOG_PROJECT_TOKEN`
- `VITE_PUBLIC_POSTHOG_HOST` (normally `https://us.i.posthog.com`)

Deployment is automated via GitHub Actions:

- `ci.yml` runs typecheck, lint, and a build on every PR targeting `cloudflare`.
- On pushes to `cloudflare`, `deploy.yml` applies D1 migrations and deploys the production Worker.
- On pushes to any `cf-*` branch, `preview.yml` deploys an isolated preview Worker with its own `pebbly-preview` D1 database.

Or deploy manually:

```bash
# 1. Apply any pending migrations to production D1
pnpm db:migrate:prod

# 2. Build and publish to Cloudflare Workers
pnpm deploy:cf
```

---

## Available scripts

| Script                  | Description                                                     |
| :---------------------- | :-------------------------------------------------------------- |
| `pnpm dev`              | Run Vite development server                                     |
| `pnpm preview:cf`       | Build and run full app on local Cloudflare Worker & D1 emulator |
| `pnpm build`            | Build production bundle (Nitro Cloudflare preset)               |
| `pnpm db:generate`      | Generate SQL migrations from `src/server/db/schema.ts`          |
| `pnpm db:migrate:local` | Apply migrations to local Miniflare D1 database                 |
| `pnpm db:migrate:prod`  | Apply migrations to Cloudflare production D1 database           |
| `pnpm db:studio`        | Launch Drizzle Studio database explorer                         |
| `pnpm deploy:cf`        | Build and deploy directly to Cloudflare Workers                 |
| `pnpm typecheck`        | Run TypeScript compiler type-checking                           |
| `pnpm lint`             | Run Biome linter                                                |
| `pnpm format`           | Auto-format codebase with Prettier                              |
| `pnpm format:check`     | Verify formatting without writing (CI-friendly)                 |

---

## License and acknowledgments

- Released under the [MIT License](./LICENSE).
- Movie and TV metadata provided by [TMDB](https://www.themoviedb.org/).
- AI Recommendations powered by [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/).
- Built with TanStack Start, Cloudflare Workers, D1, Drizzle ORM, Valibot, Clerk, and Tailwind CSS.

Contributions are welcome, see [CONTRIBUTING.md](./CONTRIBUTING.md) and the
[Code of Conduct](./CODE_OF_CONDUCT.md).
