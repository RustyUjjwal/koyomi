<p align="center">
  <img src="./public/favicon.svg" alt="Koyomi logo" width="128" height="128" />
</p>

<h1 align="center">Koyomi</h1>

<p align="center">
  <strong>An iCalendar feed and finale-alert webhooks for your AniList watchlist.</strong>
</p>

Koyomi (暦, "calendar") turns the anime on your public AniList `CURRENT` and `PLANNING` lists into:

- a **live `.ics` calendar subscription** you can add to Google Calendar, Apple Calendar, or Outlook, and
- **Discord / ntfy alerts** that fire when the *finale* of a show on your Planning list airs, so you know a series is ready to binge.

No OAuth and no AniList login. Any public AniList username, numeric user ID, or profile URL works.

---

## Table of contents

- [Features](#features)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Using the app](#using-the-app)
- [API reference](#api-reference)
- [Data model](#data-model)
- [Security and privacy](#security-and-privacy)
- [Deployment (Netlify & Vercel + Turso)](#deployment-netlify--vercel--turso)
- [Scripts](#scripts)
- [Theming](#theming)
- [License](#license)

---

## Features

- **Schedule view**: upcoming episode air times grouped by day with horizontal day jump pills, live search filtering, and a list of binge candidates (Planning shows whose finale has aired or is about to).
- **Private `.ics` feed per profile**: a tokenized URL (`/cal/<username>.ics?token=...`) that calendar apps can poll. Tokens can be rotated at any time.
- **Configurable feed contents**: choose whether the calendar includes your Current shows, Planning-list finales, or every Planning episode.
- **Finale webhooks**: Discord webhook or [ntfy](https://ntfy.sh) topic. Alerts are deduplicated so each show triggers at most one finale notification per profile.
- **Test webhook button**: verify delivery before relying on it.
- **Shared per-show cache**: airing schedules are stored once per AniList media ID so profiles watching the same seasonal show share one API call. Entries expire after a configurable TTL (default 60 minutes).
- **Shared Cache view**: shows cache size, hit rates, and recent sync runs.
- **Browser-private workspaces**: each browser gets its own isolated set of profiles with no accounts required.
- **Washi & Ink light/dark theme**: semantic light and dark themes persisted in `localStorage`, paired with a theme-adaptive logo and favicon.
- **Responsive across mobile, tablet, and desktop**: bottom tab bar + slide-over drawer on mobile, compact icon rail with blurred overlay drawer on tablet, and full sidebar on desktop.

## How it works

1. You add an AniList profile. Koyomi resolves it through AniList's GraphQL API and fetches your `CURRENT` and `PLANNING` anime.
2. For each show, Koyomi checks the shared cache for its airing schedule. Only missing or stale entries are fetched from AniList.
3. The schedule is exposed three ways:
   - the in-app **Schedule** view,
   - a tokenized **iCalendar** endpoint, and
   - the **smart trigger** job.
4. A scheduled job refreshes stale shared shows, then checks each profile's Planning list. When a show's final episode (`episode === totalEpisodes`) has aired recently (within a 7-day lookback), it sends one webhook. A `sent_notifications` row prevents duplicates.

```
 AniList GraphQL ──► shared media/airing cache (SQLite / Turso) ──┬─► React UI (schedule, cache stats)
                                                                  ├─► /cal/<user>.ics?token=…  (calendar apps)
                          cron (scheduled) ───────────────────────┴─► Discord / ntfy finale alerts
```

## Tech stack

| Layer | Tech |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS v4, `lucide-react` |
| Typography | Fraunces (display), DM Sans (UI/body), IBM Plex Mono (URLs/data) |
| Backend | Express 4 (`server/app.ts`), `ical-generator`, `node-cron` |
| Database | Local SQLite file in dev, [Turso](https://turso.tech) (libSQL) in production via `@libsql/client` |
| Hosting | Local Node server, Netlify (Functions + Scheduled Functions), or Vercel (Serverless Functions + Cron Jobs) |

## Project structure

```
koyomi/
├── api/
│   ├── index.ts               # Vercel serverless handler wrapping the Express app
│   └── cron.ts                # Vercel cron route (CRON_SECRET protected)
├── netlify/functions/
│   ├── api.ts                 # Netlify serverless handler (serverless-http)
│   └── cron.ts                # Netlify scheduled function (every 15 minutes)
├── public/
│   └── favicon.svg            # Theme-adaptive SVG logo & favicon
├── server/
│   ├── app.ts                 # Express app: all /api/* routes and /cal/*.ics endpoint
│   ├── anilist.ts             # AniList GraphQL client, shared show cache, profile sync
│   ├── calendar.ts            # iCalendar (.ics) generation
│   ├── notifier.ts            # Finale trigger logic and Discord/ntfy delivery
│   ├── db.ts                  # libSQL client, schema creation, query helpers
│   └── security.ts            # Input validation, tokens, CSRF check, workspace cookie, SSRF guard
├── src/
│   ├── App.tsx                # Shell: responsive nav rail/drawer/tab bar, header, theme toggle, footer
│   ├── index.css              # Tailwind v4 setup + Washi & Ink light/dark design tokens
│   ├── main.tsx               # React entry point
│   ├── types.ts               # Types shared by client and server
│   ├── lib/
│   │   ├── api.ts             # Typed fetch client
│   │   └── format.ts          # Date/time formatting helpers
│   └── components/
│       ├── AddProfileForm.tsx
│       ├── CalendarFeedView.tsx
│       ├── PrivacyInfoModal.tsx
│       ├── ScheduleView.tsx
│       ├── SharedCacheView.tsx
│       ├── ShowCover.tsx
│       └── WebhooksView.tsx
├── server.ts                  # Local dev/prod server: Express + Vite middleware + node-cron
├── netlify.toml               # Netlify build settings and redirects
├── vercel.json                # Vercel build settings, rewrites, and cron schedule
├── .env.example               # Environment variable template
├── index.html                 # HTML entry point & metadata
├── vite.config.ts
├── tsconfig.json
├── package.json
└── LICENSE                    # MIT License
```

## Getting started

### Prerequisites

- **Node.js 20+** (Netlify builds use Node 22)
- npm

### Run locally

```bash
git clone https://github.com/RustyUjjwal/koyomi.git
cd koyomi
npm install
npm run dev
```

Open **http://localhost:3000**.

`npm run dev` starts one process that serves the API, the Vite frontend, and the background cron scheduler. You don't need a separate frontend command.

With no environment variables set, Koyomi stores everything in a local SQLite file at `./data/koyomi.db`, created on first run.

### Production build (self-hosted)

```bash
npm run build                      # builds the frontend into dist/
NODE_ENV=production npm run dev    # serves dist/ + API with the cron scheduler
```

The server listens on port `3000`. Put it behind a reverse proxy (nginx, Caddy) for HTTPS. `trust proxy` is already enabled.

## Configuration

Copy `.env.example` to `.env` and edit as needed.

| Variable | Default | Description |
| --- | --- | --- |
| `TURSO_DATABASE_URL` | *(unset)* | Remote libSQL URL, e.g. `libsql://koyomi-<org>.turso.io`. **Required on Netlify & Vercel.** Leave unset locally to use `./data/koyomi.db`. |
| `TURSO_AUTH_TOKEN` | *(unset)* | Token from `turso db tokens create koyomi`. |
| `APP_URL` | *(unset)* | Your public site URL, e.g. `https://koyomi.netlify.app` or `https://your-app.vercel.app`. |
| `SHOW_CACHE_TTL_MINUTES` | `60` | How long a show's airing schedule stays cached before it is refetched. |
| `CRON_SCHEDULE` | `*/15 * * * *` | Cron expression for the local scheduler (`server.ts`). On Netlify edit `config.schedule` in `netlify/functions/cron.ts`; on Vercel edit `crons[].schedule` in `vercel.json`. |
| `CRON_SECRET` | *(unset)* | Bearer secret required by the Vercel cron endpoint (`GET /api/cron`). |

## Using the app

1. **Add a profile**: click *Add profile* and enter an AniList username, numeric user ID, or a profile URL such as `https://anilist.co/user/<name>`. Koyomi syncs your lists immediately.
2. **Schedule**: browse upcoming episodes by day and review binge candidates. *Sync* refreshes the profile (cache-aware).
3. **Calendar Feed**: copy your private feed URL and subscribe to it.
   - *Google Calendar*: Other calendars → From URL.
   - *Apple Calendar*: File → New Calendar Subscription.
   - *Outlook*: Add calendar → Subscribe from web.

   Set auto-refresh to about one hour. Use the toggles to choose what the feed contains, and rotate the token if the URL leaks.
4. **Webhooks**: pick Discord or ntfy and paste the webhook URL or topic. Use *Send test* to verify, then let the scheduled job send finale alerts.
   - Discord: `https://discord.com/api/webhooks/<id>/<token>`
   - ntfy: a bare topic name such as `my-anime-alerts`, or `https://ntfy.sh/<topic>`
5. **Schedule Cache**: inspect cache statistics and recent sync runs.
6. **Theme**: use the Sun/Moon button in the top bar to switch between light and dark mode.

## API reference

All `/api/*` routes are scoped to the caller's browser workspace (except `/api/health` and `/api/cron`).

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Public health check; returns cron schedule and cache TTL |
| `GET` | `/api/cron` | Vercel Cron trigger (requires `Authorization: Bearer <CRON_SECRET>`) |
| `GET` | `/api/users` | List this workspace's tracked profiles |
| `POST` | `/api/users` | Add a profile (username, ID, or URL) and sync it |
| `POST` | `/api/users/:id/sync` | Re-sync a profile (optional force refresh) |
| `PATCH` | `/api/users/:id/settings` | Update feed options and webhook configuration |
| `POST` | `/api/users/:id/rotate-token` | Generate a new calendar token |
| `DELETE` | `/api/users/:id` | Remove a profile |
| `GET` | `/api/users/:id/schedule` | Upcoming episodes and binge candidates |
| `GET` | `/api/users/:id/calendar-preview` | Preview of the generated `.ics` content |
| `POST` | `/api/users/:id/test-webhook` | Send a test notification |
| `POST` | `/api/triggers/run` | Manually run the finale trigger check |
| `GET` | `/api/notifications` | Recent notification history |
| `GET` | `/api/cache/overview` | Shared cache statistics |
| `GET` | `/cal/:username.ics?token=…` | **Public** iCalendar feed, authenticated only by the token |

## Data model

Created automatically on startup (`server/db.ts`):

- `users`: tracked profiles (per workspace), calendar token, webhook settings, feed options
- `media_cache`: one row per AniList media ID (titles, cover, episode count, status, format, season)
- `airing_episodes`: per-show episode air times (shared by all profiles)
- `user_media`: which shows each profile has on `CURRENT` / `PLANNING`, plus progress
- `sent_notifications`: one row per `(user, media, event)`, which guarantees deduplication
- `sync_runs`: sync history used by the Schedule Cache view

## Security and privacy

- **No accounts.** Each browser receives a random workspace secret (cookie or header) hashed server-side. You can only see and modify profiles created in your own workspace.
- **CSRF protection.** State-changing `/api/*` requests must be same-origin or carry a custom `X-Requested-With` header.
- **Unguessable feed tokens.** Calendar tokens are 24 random bytes (hex) and compared in constant time. Rotating a token invalidates the old URL.
- **Strict webhook validation.** Discord webhooks must match Discord's official hosts and path format. ntfy must be `ntfy.sh`. Hostnames are DNS-resolved and rejected if they point at private, loopback, link-local, or otherwise reserved addresses (SSRF guard).
- **Input validation.** AniList usernames are restricted to `[A-Za-z0-9_-]{1,50}`, and request bodies are capped at 100 KB.
- **Masked secrets.** Webhook URLs are masked when returned to the UI.
- **Cron protection.** On Vercel, `/api/cron` fails closed if `CRON_SECRET` is unset and verifies the bearer token with `crypto.timingSafeEqual`.
- Responses from `/api/*` are sent with `Cache-Control: no-store`.

Koyomi reads only **public** AniList data.

## Deployment (Netlify & Vercel + Turso)

Both Netlify and Vercel configurations live side by side without conflicting.

### 1. Create a Turso database

```bash
turso db create koyomi
turso db show koyomi --url
turso db tokens create koyomi
```

Serverless functions have no persistent disk, so a remote Turso database is required in production. The schema is created automatically on first request.

### 2. Deploy on Netlify

`netlify.toml` handles building `dist/`, bundling `netlify/functions/api.ts`, routing `/api/*` and `/cal/*`, and scheduling `netlify/functions/cron.ts` (`*/15 * * * *`).

Set environment variables in Netlify: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `APP_URL`, and optionally `SHOW_CACHE_TTL_MINUTES`.

### 3. Deploy on Vercel

`vercel.json` handles building `dist/`, rewriting `/api/*` and `/cal/*` to `api/index.ts`, serving the SPA fallback (excluding `/api`, `/cal`, `/assets`, and `/favicon.svg`), and scheduling `/api/cron` (`0 0 * * *` for Hobby plans; Pro plans can change this to `*/15 * * * *`).

Set environment variables in Vercel: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `CRON_SECRET`, `APP_URL`, and optionally `SHOW_CACHE_TTL_MINUTES`.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the dev server (API + Vite + cron) on port 3000 |
| `npm run build` | Build the frontend into `dist/` |
| `npm run preview` | Preview the built frontend with Vite only (no API) |
| `npm start` | Run `server.ts` with Node |
| `npm run lint` | Type-check with `tsc --noEmit` |
| `npm run clean` | Remove `dist/` |

## Theming

Koyomi uses a **Washi & Ink** palette defined as semantic CSS custom properties in `src/index.css` (`:root` for light mode and `.dark` for dark mode, enabled with Tailwind v4's `@custom-variant dark`). The Sun/Moon button in the top bar toggles the theme and stores the choice in `localStorage` under `koyomi-theme`.

Both the in-app logo mark and the browser favicon adapt automatically between vermilion (`#b3392b`) with warm white lines in light mode and softer coral (`#e06d5c`) with dark ink lines in dark mode.

## License

[MIT](./LICENSE) © 2026 Ujjwal Keshri

Data and artwork are provided by [AniList](https://anilist.co). Koyomi is an unofficial, fan-made tool and is not affiliated with AniList.
