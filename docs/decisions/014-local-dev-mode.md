# 014 Local development test mode

Date: 2026-12-01 · Status: accepted

## Context

The project owner wants to test the product on a laptop before Supabase, Stripe, Twilio and Expo credentials exist. Without Supabase nobody can sign in, so nothing past the landing page can be tried. The risk of a test mode is that a login bypass reaches a deployed environment.

## Decision

Add a local development test mode with a demo account, a one-click login, an in-memory outbox and a warning simulator.

### Gating

- **One predicate.** `devModeEnabled(env)` in `apps/api/src/env.ts` is true only when `APP_ENV === 'development'` and `SUPABASE_URL` is empty. Everything in the API that belongs to dev mode asks this function.
- **Not registered, not just guarded.** The routes under `/v1/dev/*` (`apps/api/src/http/routes/dev.ts`) are not registered unless dev mode is active, the same pattern as the admin route. Outside dev mode they return 404, as if they did not exist. Integration tests cover `production`, `staging`, `development` with `SUPABASE_URL` set, and `test`.
- **Hidden from OpenAPI** (`schema.hide`), so the routes never reach the generated client or the mobile app.
- **Real auth wins.** Setting `SUPABASE_URL` switches dev mode off. Production also refuses to start without `SUPABASE_URL` (`loadEnv`), so a production process cannot be in dev mode by misconfiguration.
- **One secret, defined once.** Dev tokens are HS256 tokens signed with `DEV_JWT_SECRET` (`apps/api/src/env.ts`) through the existing `signTestToken` helper, and the API verifies them with the same secret only in dev mode. They carry the fixed demo user ids and give access to the demo account only.
- **Web.** Web dev mode means `NEXT_PUBLIC_SUPABASE_URL` is empty. The dev token lives in `localStorage`. The dev login and Dev page are shown only then; with Supabase configured the app calls Supabase as before and never touches `/v1/dev`.

### What dev mode provides

- `POST /v1/dev/login` creates an idempotent demo account (fixed UUIDs, plan `familie`, fake Stripe ids), three users (owner, delegate, member) with verified fake `+47` numbers and a fake Expo token each, and four objects created through `createObject`, once.
- Push, SMS and email use an in-memory outbox (last 200 messages) when no real provider is configured. Push uses the outbox unless `PUSH_PROVIDER=expo`, which forces the real Expo service for tests on a real phone with a development build. Outside dev mode provider selection is unchanged. Phone numbers and email addresses are returned by the dev API only and never logged (rule 11).
- `POST /v1/dev/simulate` builds a polygon around an object and calls the existing `simulateAlert`, so a simulated warning runs through the same ingest, matching and notification pipeline as a real one.
- The API and worker share one process and one `createContext` in `pnpm dev`, so the in-memory outbox that the HTTP routes read is the one the worker writes to. Running the API and worker as separate processes would not share it; dev mode is for the single-process `pnpm dev`.

### Exception to working rule 8

The web app calls `/v1/dev/*` through a small typed helper (`apps/web/src/lib/dev.ts`) instead of the generated client, because these routes are hidden from OpenAPI on purpose. It is the only hand-written API call in the web app.

### Mobile

Mobile dev mode means `EXPO_PUBLIC_SUPABASE_URL` is empty (`devMode` in `apps/mobile/src/supabase.ts`). The sign-in screen then shows the three demo roles instead of the Supabase forms, the dev token is kept in `expo-secure-store`, and `accessToken()` returns it; Supabase auth methods are never called. Object pages get the same yellow, orange and red wind quick actions as on the web. `apps/mobile/src/dev.ts` is the only hand-written API call in the app, for the same reason as on the web (hidden routes). The app needs a development build and an `EXPO_PUBLIC_API_URL` that the device can reach; real push on a device needs `PUSH_PROVIDER=expo`.

## Consequences

- The spec defaults for the reminder delay and the status grace period are unchanged. For faster manual tests set `REMINDER_DELAY_MINUTES=1` and `STATUS_EXTENSION_GRACE_MINUTES=2` in `.env`.
- The Playwright e2e servers always run in dev mode, whatever the root `.env` contains.
- The public dev secret is accepted only in dev mode. Outside dev mode the API needs `SUPABASE_URL` or `SUPABASE_JWT_SECRET` and fails at startup without them (before, any non-test environment without `SUPABASE_URL` silently accepted tokens signed with the public dev secret).

## Hardening (security review)

A review of the dev mode found the following, and the code now reflects it:

- **Fail closed.** The `APP_ENV` default is `production`, so an unset variable never enables dev mode.
- **Deployed processes refuse dev mode.** `server.ts` and `worker.ts` call `assertNotDevMode` (`apps/api/src/bootstrap.ts`), which throws when `devModeEnabled` is true.
- **`pnpm dev` needs an explicit opt-in.** `dev.ts` calls `assertDevEnv`, which requires `APP_ENV=development` and fails with a message that names the value it found.
- **The outbox is scoped to the caller's account.** `GET` and `DELETE /v1/dev/outbox` (`apps/api/src/http/routes/dev.ts`) return and remove only messages whose recipient belongs to the caller's account, so one dev token cannot read another account's messages.
- **Local bind address.** The dev API listens on `localhost` unless `HOST` is set (see `apps/api/src/env.ts`). Setting `HOST=0.0.0.0` exposes it to the local network, for example to a phone.
- **Accepted risk: simulation reaches other local accounts.** `/v1/dev/simulate` creates a global alert polygon around an object, so it can notify objects of other local accounts in the same area. This is accepted for local dev only and must not run in a deployed environment, where the routes are not registered.
