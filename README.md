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
npx prisma migrate deploy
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

## Not built

Admin back-office, public marketing site, notification centre. Withdrawal stops
at asset selection.
