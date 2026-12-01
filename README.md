# Varslingsapp

Warns property owners when official weather warnings (MET MetAlerts, NVE flood and landslide) hit their registered objects — home, cabin, boat, caravan — by push, with SMS as escalation. The full specification is in [`docs/Varslingsapp – Technical Specification.md`](docs/Varslingsapp%20%E2%80%93%20Technical%20Specification.md); deviations and open points are recorded in [`docs/decisions/`](docs/decisions).

```text
apps/api       Fastify API (src/server.ts) and pg-boss worker (src/worker.ts), PostGIS schema, pipeline
apps/web       Next.js: landing and plans, Stripe checkout, registration, full dashboard
apps/mobile    Expo (Router) app for iOS and Android: dashboard, alerts, push with "Mottatt"
packages/shared      zod contracts, level mapping, monitored set, coordinate parser, geometry, i18n (nb, en)
packages/api-client  openapi-fetch client generated from the API's OpenAPI document
config/        reference data: object types, statuses, situation types, event and level maps, plans, advice
docs/          specification, decision records, runbooks
```

## Getting started

Requires Node.js 22.15 or newer (`nvm use` reads `.nvmrc`) and pnpm 10 (`corepack enable`).

```bash
pnpm install
cp .env.example .env
docker compose up -d db              # PostGIS 16 (or any Postgres 16 with PostGIS)
pnpm db:migrate && pnpm db:seed      # fresh database ready to use
pnpm dev                             # API + worker on :4000, web on :3000
```

Without Supabase, Stripe, Twilio and Resend credentials the API runs with logging fakes for those providers. MET is never polled until `MET_USER_AGENT` is set to a value supplied by the project owner.

Try the pipeline without real weather (dev and staging only):

```bash
curl -X POST localhost:4000/v1/admin/simulate-alert -H "x-admin-key: $ADMIN_API_KEY" -H 'content-type: application/json' \
  -d '{"event":"wind","source_level":"orange","geometry":{"type":"Polygon","coordinates":[[[10.6,59.8],[10.9,59.8],[10.9,60],[10.6,60],[10.6,59.8]]]}}'
```

## Test locally without accounts (dev mode)

Dev mode lets you try everything except real third-party delivery without Supabase, Stripe, Twilio or Expo credentials: a one-click demo login, an in-memory outbox that shows the push, SMS and email messages that would have been sent, and a Dev page that simulates weather warnings over your objects. It is active only when `APP_ENV=development` and `SUPABASE_URL` is empty, and it cannot be switched on in staging or production (see [decision 014](docs/decisions/014-local-dev-mode.md)).

The `.env` must contain `APP_ENV=development`. An unset `APP_ENV` means production, and `pnpm dev` refuses to start and says so. If your `.env` was copied before this check was added, look for that line and add it.

1. `cp .env.example .env` (if port 5432 is taken, set `DB_PORT=5433` and use 5433 in `DATABASE_URL` and `TEST_DATABASE_URL`). Leave `SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_URL` empty.
2. `docker compose up -d db`
3. `pnpm db:migrate && pnpm db:seed`
4. `pnpm dev` (API and worker on :4000, web on :3000)
5. Open <http://localhost:3000/nb/login> and choose a demo role under "Utviklingsmodus": owner (Kari Nordmann), delegate (Ola) or member (Nina). The demo account and four demo objects are created on the first login.
6. Open **Dev** in the top menu to simulate warnings (pick object, event, level, message type; then "Oppdater (Update)" or "Avlys (Cancel)" on the last simulation) and watch the outbox (refreshes every 3 seconds). `/v1/health/ingest` is linked from there. On an object's page there are quick buttons for yellow, orange and red wind warnings.

If demo login fails, the login page shows what went wrong. Check, in this order:

- The terminal running `pnpm dev`: API errors and startup failures are printed there.
- <http://localhost:4000/v1/health> in the browser. It should answer `ok`. The login card also shows "API: tilkoblet" or "API: ikke tilgjengelig".
- `.env` has `APP_ENV=development`, and the port in `DATABASE_URL` matches `DB_PORT` (5432 or 5433).
- The database is running: `docker compose up -d db`.

In dev mode the API accepts requests from any `localhost`, `127.0.0.1` or `[::1]` origin on any port, so the web app also works on :3001 when :3000 is busy.

The same `.env` is read by the API, the web app (`apps/web/next.config.ts`) and the mobile app (`apps/mobile/app.config.ts`). Real values set in your shell win over `.env`. To speed up testing, add `REMINDER_DELAY_MINUTES=1` (default 15) and `STATUS_EXTENSION_GRACE_MINUTES=2` (default 120) to `.env`; the defaults in code follow the specification and are not changed.

Push goes to the outbox in dev mode. To send real push to a phone with a development build, set `PUSH_PROVIDER=expo` (and `EXPO_ACCESS_TOKEN` if you use one). SMS and email go to the outbox unless you configure Twilio or Resend.

### Mobile app in dev mode

The Expo app runs in dev mode when `EXPO_PUBLIC_SUPABASE_URL` is empty. Sign-in then shows "Utviklingsmodus" with the three demo roles, and object pages get buttons for yellow, orange and red wind warnings.

1. A development build is required. MapLibre and notifications are native modules, so Expo Go does not work. Build with `pnpm --filter @varsling/mobile ios` or `pnpm --filter @varsling/mobile android` (needs Xcode or Android Studio), or with `eas build --profile development`.
2. In the root `.env`, set `EXPO_PUBLIC_API_URL` to the Mac's LAN IP, for example `EXPO_PUBLIC_API_URL=http://192.168.1.20:4000`. A phone cannot reach `localhost`; in the iOS simulator `http://localhost:4000` works. Phone and Mac must be on the same network. The dev API listens on `localhost` only, so for a physical phone also set `HOST=0.0.0.0` in `.env` and restart `pnpm dev`.
3. `pnpm --filter @varsling/mobile start`, then open the development build and choose a demo role.
4. Push goes to the outbox by default. To receive real pushes on a device, set `PUSH_PROVIDER=expo` in `.env` and restart `pnpm dev`, then allow notifications in the app so the device token is registered.

Native apps are not subject to CORS, so `CORS_ORIGINS` needs no change for the mobile app.

Dev routes (`/v1/dev/login`, `/v1/dev/outbox`, `/v1/dev/simulate`) are not registered at all outside dev mode and are hidden from the OpenAPI document.

### Acceptance tests in dev mode

| Test | What to do |
| --- | --- |
| A1 | Log in as owner, open "Bjørnvika", click "Simuler gult vindvarsel". The light turns yellow; the outbox shows a push per user with "Tiltak må vurderes" and no SMS. |
| A2 | Open "Hjemme der vi bor" (status "Utvendig arbeid", wind high). Simulate a yellow wind warning: yellow push. On the Dev page simulate `rain` too: precipitation is monitored because of the status. |
| A3 | Set the wind sensitivity of an object to low on its page, then simulate yellow (no push) and orange (a red push). |
| A4 | "Uten plassering" shows "Varsling er ikke mulig" and cannot be simulated (the Dev page says why; the API answers 422). |
| A5 | On the Dev page: yellow, then "Oppdater (Update)" with level orange, then Update again with orange. Exactly two pushes, yellow then red. |
| A6 | Simulate red, then "Avlys (Cancel)": one "Varsel avlyst" push. |
| A7 | Simulate red and leave it unacknowledged; with `REMINDER_DELAY_MINUTES=1` the outbox shows a reminder after a minute. Acknowledge another alert (alert page) and it gets none. |
| A8 | Set "Utvendig arbeid" for a short time on an object; others get a notice naming you. With `STATUS_EXTENSION_GRACE_MINUTES=2` the status returns to normal two minutes after the end time if nobody extends. |
| A9 | Log in as member (Nina) in a private window, send an object proposal under "Forslag", then approve it as owner. |
| A10 | The demo plan is "familie" (5 users). Invite users under "Brukere" until the plus button dims; the API refuses the next one. |
| A11 | As owner, remove Ola or Nina under "Brukere". The outbox shows the notice; devices are disabled and the session is revoked. |

## Checks

```bash
pnpm lint && pnpm typecheck
pnpm test          # unit + integration against real PostGIS (TEST_DATABASE_URL, or Testcontainers when unset)
pnpm api-client:generate   # after changing API schemas
```

### Web end-to-end tests (Playwright)

```bash
pnpm test:e2e:setup          # once: downloads Chromium for Playwright
docker compose up -d db      # the database must be running
pnpm test:e2e                # builds the web app, starts the API (:4100) and web (:3100), runs the tests
```

`pnpm test:e2e` runs only the web tests. It reads `DATABASE_URL` from the repo-root `.env` (so a custom `DB_PORT` such as 5433 works as long as `DATABASE_URL` uses it); `E2E_DATABASE_URL` overrides it. Do not point it at a database you care about: the e2e API migrates and seeds it.

### Mobile end-to-end flow (Maestro)

Not part of `pnpm test:e2e`. It needs:

- the [Maestro CLI](https://maestro.mobile.dev) installed,
- a development build (`eas build --profile development`, or `pnpm --filter @varsling/mobile ios` / `android`) installed on a running device or emulator,
- a seeded test account, passed as `MAESTRO_EMAIL` and `MAESTRO_PASSWORD`.

```bash
MAESTRO_EMAIL=you@example.com MAESTRO_PASSWORD=... pnpm test:e2e:mobile
```

## Status

| Milestone | State |
| --- | --- |
| M0 Foundations | Done: monorepo, CI, Docker Compose, schema and migrations, seed, provider interfaces with fakes, health endpoints, Sentry. |
| M1 Accounts and billing | Done in code and tests with fakes. Needs real Supabase and Stripe test-mode keys to run end to end. |
| M2 Users and objects | Done. Every permission-table row and cross-account access is tested; all coordinate formats parse. |
| M3 Ingest and matching | Done against synthetic fixtures. Real MET/NVE fixtures pending (decision 006). |
| M4 Notifications | Done with fakes (A1–A7 tested). Staging run with real phones and SMS pending credentials. |
| M5 Workflows | Temporary status, proposals, removal notice, deletion, erasure and retention jobs, runbooks done. Beta, store submission and accessibility audit are operational steps. |
| M6 Forecast alerts | Not started (after MVP). Hooks: thresholds table, `wave_height`/`thaw`/`frost` hidden, forecast endpoint returns 501. |

Data: warnings from the Norwegian Meteorological Institute (CC BY 4.0) and NVE/varsom.no. varsom.no and yr.no remain authoritative; this service is best effort and not an emergency service.
