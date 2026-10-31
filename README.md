# Northwind Markets — client portal

A prototype trading / brokerage client portal. **Simulated data only** — no real
money, market data, or payment infrastructure is connected.

`Northwind Markets` is a deliberately obvious placeholder brand so it cannot ship
by accident. Swap the values in `config/brand.ts`, not the components.

## Running it

```bash
docker compose up -d          # Postgres 17 on :5433
cp .env.example .env
npm install
npx prisma migrate deploy --config prisma7.config.ts
npx tsx prisma/seed.ts
npm run dev                   # http://localhost:3000
```

Sign in with any of these — the password is `demo-portal-2026`:

| Account | State |
|---|---|
| `new@northwind.test` | Unverified — funding is gated |
| `verified@northwind.test` | Verified and funded, no positions |
| `trader@northwind.test` | Three accounts, live exposure, 84 orders |

Switching between them means signing in as a different user, so every gate,
scope and permission is exercised for real.

## Checks

```bash
npm run check                 # invariant checks
npm run build                 # typecheck + production build
npx eslint .
```

`checks/` holds one runnable assertion per invariant that has bitten before —
money precision at 18 decimals, keyset paging across timestamp ties, quote
determinism, consent re-prompting on a version bump, and the risk-adjusted
ranking inverting raw return. Each fails if its specific defect returns.

## Where things are

| Path | |
|---|---|
| `app/app/` | the portal, never indexed |
| `app/(auth)/` | sign-in and registration |
| `lib/auth/dal.ts` | the only way user-scoped data is read |
| `lib/providers/` | one interface per external system, with mocks |
| `lib/table/` | the column-type system behind every report |
| `prisma/schema/` | 71 models, split by domain |

**Read `AGENTS.md` before changing anything** — it carries the non-negotiables
(money as `BigInt` minor units, append-only ledger, server-side gates, no
functions across the RSC boundary).

## Deployment

Hosted on Vercel with a Neon Postgres attached through the Vercel Marketplace,
which injects `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED`.

- `npm run vercel-build` applies pending migrations before building, so a schema
  change ships with the deploy that needs it. `/markets` and `/platforms` read
  the database at prerender, so the build fails against an empty database.
- Seeding is a one-off, run from a machine with the unpooled URL:
  `DATABASE_URL=<unpooled> npx tsx prisma/seed.ts`. It resets the seeded data
  first, so a re-run returns the demo to its starting state — and discards
  anything a visitor did.
- The crypto catalogue (~400 coins) is synced from Coinbase with
  `DATABASE_URL=<unpooled> npx tsx prisma/sync-crypto.ts --apply`. Re-run it to pick
  up newly listed coins; it is a dry run without `--apply`.
- The order engine (limit/stop triggers, stop loss / take profit, 50% stop-out)
  runs from the live quote stream, from `/api/cron/engine` (bearer `CRON_SECRET`),
  from a daily Vercel cron and from `.github/workflows/order-engine.yml` every
  five minutes. The workflow needs the repository secret `ENGINE_CRON_SECRET`
  to equal `CRON_SECRET`, and only runs once this branch is on `main`.
- Production sets `SECRET_STORE_KEY` (random, never the demo fallback),
  `NEXT_PUBLIC_SITE_URL`, and `NOINDEX=1` so the demo never appears in
  search results as though it were a real broker.
- The seeded staff accounts share the demo password. Anyone who has it can reach
  `/admin` on the hosted demo.

## Not built

Real market data, payment rails, KYC vendors and brokerage connectivity — every
one sits behind a provider interface in `lib/providers/` with a mock.
