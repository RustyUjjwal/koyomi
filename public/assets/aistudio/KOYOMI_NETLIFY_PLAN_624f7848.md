# Koyomi → Netlify: Migration Plan

Goal: host Koyomi (AniList calendar + webhook feed) for free on Netlify.

## 1. Why it can't be deployed as-is

| Current piece | Problem on Netlify |
|---|---|
| Express server (`server.ts`, ~900 lines) | Netlify has no long-running Node process |
| SQLite file via `better-sqlite3` (`data/koyomi.db`) | Functions have no persistent disk; native module is sync |
| `node-cron` every 15 min (`server/notifier.ts`) | Needs an always-on process |
| Vite dev middleware / static `dist/` serving | Netlify serves `dist/` itself |

## 2. Target architecture

| Piece | New home |
|---|---|
| React frontend (Vite build → `dist/`) | Netlify static hosting |
| `/api/*` and `/cal/*` routes | Netlify Function wrapping the Express app (`serverless-http`) |
| Database | **Turso** (libSQL, SQLite-compatible, free tier) |
| Webhook check (every 15 min) | Netlify **Scheduled Function** |
| Config | `netlify.toml` (build, redirects) + Netlify env vars |

## 3. Steps

### Step 1: Accounts and prep (you)
- [ ] Create a free Turso account and database (`turso db create koyomi`)
- [ ] Get the DB URL and auth token (`turso db show koyomi --url`, `turso db tokens create koyomi`)
- [ ] Create a free Netlify account and connect your GitHub
- [ ] Add a `LICENSE` and `README.md` to the repo (optional but recommended)

### Step 2: Swap the database layer (code)
Files: `server/db.ts`, `server/anilist.ts`, `server/notifier.ts`, `server.ts`
- [ ] Replace `better-sqlite3` with `@libsql/client`
- [ ] Convert `db.exec(CREATE TABLE ...)` schema setup into an async `initDb()` run once per cold start
- [ ] Convert every `db.prepare(sql).get/all/run(...)` to `await client.execute({ sql, args })`
- [ ] Convert `db.transaction(...)` to `client.batch([...], "write")`
- [ ] Remove `pragma(...)` calls (WAL is not applicable on Turso). Keep foreign keys on via `PRAGMA foreign_keys = ON` per connection if needed
- [ ] Make the helper functions that touch the DB (e.g. `serializeUser`) `async`, and `await` them in every route
- [ ] Remove `data/` directory creation
- [ ] Remove `better-sqlite3` and `@types/better-sqlite3` from `package.json`

### Step 3: Make the Express app serverless-friendly (code)
- [ ] Split `server.ts`: export `createApp()` (routes only), keep a thin `server.ts` for local dev
- [ ] Remove the `app.listen`, Vite middleware and static-serving blocks from the exported app
- [ ] Add `netlify/functions/api.ts`: `export const handler = serverless-http(createApp())`
- [ ] Add dependency `serverless-http`
- [ ] Keep `/cal/:filename` (the `.ics` feed) working through the function with correct `Content-Type: text/calendar`

### Step 3b: Scheduled cron (code)
- [ ] Add `netlify/functions/cron.ts` with `export const config = { schedule: "*/15 * * * *" }`
- [ ] Call the existing `runSmartTriggers()` from `server/notifier.ts`
- [ ] Remove `node-cron` usage from the serverless path (keep it only for local dev if wanted)
- [ ] Make sure one run finishes within the function time limit (batch the AniList calls)

### Step 4: Netlify config (code)
`netlify.toml`:
```toml
[build]
  command = "npm run build"
  publish = "dist"
  functions = "netlify/functions"

[[redirects]]
  from = "/api/*"
  to = "/.netlify/functions/api/:splat"
  status = 200

[[redirects]]
  from = "/cal/*"
  to = "/.netlify/functions/api/cal/:splat"
  status = 200

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200
```
- [ ] Set Node version (e.g. `NODE_VERSION = "22"`) in `[build.environment]`

### Step 5: Environment variables (you, in Netlify → Site settings → Environment)
| Variable | Value |
|---|---|
| `TURSO_DATABASE_URL` | from Step 1 |
| `TURSO_AUTH_TOKEN` | from Step 1 |
| `APP_URL` | your Netlify URL |
| `SHOW_CACHE_TTL_MINUTES` | `60` |
| `CRON_SCHEDULE` | `*/15 * * * *` (if the code still reads it) |

`GEMINI_API_KEY` is **not** needed; the server code doesn't use it.

### Step 6: Test locally (code)
- [ ] `npm install`
- [ ] `npm run lint` (type check)
- [ ] `npx netlify dev` to run the frontend, function and scheduled function locally
- [ ] Add a user, sync, open the `.ics` link, send a test webhook

### Step 7: Deploy (you)
- [ ] Push to GitHub
- [ ] Netlify → Add new site → Import from Git → pick `koyomi`
- [ ] Confirm the build passes and the site loads
- [ ] Subscribe to your `.ics` URL in Google Calendar / Apple Calendar
- [ ] Check Netlify → Functions → Logs for the scheduled function firing

## 4. What to expect

**Works:**
- Frontend, API, `.ics` feed and webhook alerts, all free at personal scale
- Data persists in Turso

**Differences and limits:**
- Cold starts: the first request after idle may take 1-3 s
- Scheduled runs are approximate, not to-the-second
- Functions have a time limit, so large syncs must be fast or split
- Free-tier quotas (Netlify function invocations, Turso rows/reads) apply. A personal-scale app should be well within them
- Calendar apps poll `.ics` feeds on their own schedule (often hours), which is unaffected by hosting

**Risks:**
- The DB refactor touches most of the backend (~2,400 lines across 5 files), so regressions are possible. Test each route
- Existing local `data/koyomi.db` is not migrated automatically (fresh start on Turso unless we export/import)
- Untested against your real Netlify and Turso accounts until you deploy

## 5. Fallback options (no refactor)
- **Oracle Cloud Always Free VM**: run the app unchanged, persistent disk, always on
- **Home server / Raspberry Pi + Cloudflare Tunnel**: free, but only up while the machine is on
- **Render free tier**: easy, but sleeps and has an ephemeral disk (needs Turso anyway)

## 6. Rough effort
| Step | Who | Time |
|---|---|---|
| Accounts + env vars | You | ~15 min |
| DB layer swap | Code | main chunk of the work |
| Function wrappers + config | Code | small |
| Local testing | Code + you | moderate |
| Deploy + verify | You | ~15 min |
