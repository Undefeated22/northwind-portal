<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Northwind Portal (codename Helix)

Prototype trading/brokerage client portal. **Simulated data only** — no real money,
market data, or payment infrastructure is connected.

## Build decisions (settled 2026-08-26, do not re-litigate)
- **Crypto-only funding rails** — USDT / USDC / BTC / ETH. No card, bank wire, or
  regional instant-pay rails.
- **Real Postgres from phase 02** via Prisma. Everything else sits behind provider
  interfaces with mock implementations.
- **Breadth and depth together** — every route exists and is navigable; Overview
  and Funding are built for real on top of that.

## Non-negotiables
- **Money is `BigInt` minor units + currency + scale.** Never a float, never a
  `Decimal` in the UI layer. See `lib/format.ts`.
- **The ledger is append-only.** Balances are derived, never mutated in place.
- **KYC gates are server guards.** The UI gate is a consequence of the guard, never
  a substitute. A gated route does not render the catalogue behind it.
- **Never store or proxy raw platform passwords.** Sessions are brokered server-side.
- **Never fabricate** a licence, regulator, registration number, real balance, real
  deposit address, or guaranteed return. Simulated data carries the `demo` badge
  tone in the UI, not just a footnote.

## Design system
- Tokens live in `app/globals.css`. Dark mode is the `.dark` class (next-themes).
  Never declare a colour only inside a `.dark` block — define it on `:root` first.
- **Categorical chart colours are validated, not chosen by eye.** Fixed order:
  violet → teal → olive → blue → magenta (`--cat-1`…`--cat-5`), with separate
  light and dark steps. Re-run the dataviz palette validator before changing them.
- Status colours (`pos` / `neg` / `warn`) are reserved and never used as a series.
- P&L direction is never colour-alone — always a glyph plus an explicit sign.
- Fonts are self-hosted via `@fontsource*`. Do not switch to `next/font/google`;
  it adds a third-party request per pageview and fails in offline environments.
- `--row-h` / `--control-h` are driven by `[data-density]`. Tables and controls
  must derive from them rather than hard-coding heights.

## Invariants learned the hard way (phase 02 review)
- **Never author money as a float, not even in a config table.** Rail fees and
  limits are exact minor-unit `bigint` at the asset's TRUE on-chain scale
  (`Asset.decimals`: USDT/USDC 6, BTC 8, ETH 18). `Asset.precision` is display
  rounding and is a *different number*. `tsconfig` targets ES2022 so bigint
  literals are legal — do not lower it.
- **Append-only means the FK is `Restrict` or `SetNull`, never `Cascade`.** A
  cascade silently deletes audit, ledger and compliance history as a side effect
  of deleting a parent. Erasure must be an explicit anonymisation routine.
- **A ledger leg carries a composite FK** on `(accountId, currency, scale)`, so
  the database itself rejects a leg denominated in something the account cannot
  hold. Same on Deposit and Withdrawal.
- **`MovementStatus` has `REVERSED`.** FAILED/CANCELLED both mean "never
  credited"; a reorg or clawback is not that, and saying so misstates a statement.
- **Mock providers use a fixed epoch, never `Date.now()`,** and sample any price
  walk at a quantised minute. An ambient clock guarantees hydration mismatches.
- **Never combine iframe `allow-scripts` with `allow-same-origin`** for vendor
  content — the framed document can then strip its own sandbox.

## Provider layer contract (phase 02 review)
- **One shared module per cross-cutting concern**, in `lib/providers/`:
  `simulated.ts` (the `isSimulated` marker - one key, all seven providers),
  `secret-ref.ts` (the ONLY credential shape; `sref_` handles, never a secret),
  `errors.ts` (`ProviderError` with a per-provider code union - never a bare
  `Error`, a caller must be able to branch), `paging.ts` (opaque composite
  `(at, id)` cursors - a timestamp-only cursor silently drops ties forever).
- **Every user-scoped method takes a `Principal` first.** Addressing by resource
  id alone leaves a real implementation nothing to authorise against, which is
  the shape that produces IDOR.
- **Reads are pure and return frozen copies.** A read that advances state breaks
  under StrictMode double-invoke, SSR-then-client, and concurrent pollers.
- **Mocks use a fixed epoch and are seeded.** No `Date.now()`, no `Math.random()`.
- **A list that can grow returns a `Page`, never a silently-truncated array.**
- **Untrusted input is PARSED (zod), never cast.** Signature comparison is
  length-independent, in the mock too - the demo is what gets copied.

## Auth and data access (phase 03)
- **`lib/auth/dal.ts` is the only way user-scoped data is read.** Every function
  starts by establishing who is asking. Wrapped in React `cache()` so a layout, a
  page and three components asking in one request produce one query.
- **`proxy.ts` is an OPTIMISTIC check only** — it sees whether a cookie exists,
  nothing more. The Next docs are explicit that proxy must not do session
  management. Real authorization is `requireUser()` / `requireFundingEligible()`,
  server-side, on every protected read.
- **The gate does not render the catalogue.** A gated funding page never fetches
  the asset list, so it is absent from the HTML payload, not merely hidden.
- **Never return a Prisma row to a component.** Return a DTO with an explicit
  column list — `User` carries `passwordHash`.
- **Account ids from a URL are never trusted.** Reads are `findFirst` scoped by
  `userId`; a foreign id is a 404, not a 403 (no existence oracle).
- **Sessions are DB-backed and revocable.** The cookie holds a random token; the
  row holds only its SHA-256. Sign-out revokes rather than deletes.
- **Password hashing is scrypt from node:crypto** (OWASP N=2^16, r=8, p=2), not a
  dependency. Sign-in MUST stay rate limited — each attempt is ~64 MB of work.
- **Auth failures are indistinguishable.** Unknown email burns equivalent scrypt
  work and returns the same message; registration never says "email taken".

## The table system (phase 04)
- **A report is a column list plus a query function.** No per-report table,
  toolbar, pager, exporter, empty state or cell renderer — that is why the
  reference's four reports each behaved differently.
- **A column declares its TYPE and everything derives from it**: alignment,
  formatting, sort comparator, filter control and CSV serialisation. Add a new
  type in `lib/table/render.tsx`, once.
- **Table state lives in the URL.** A filtered, sorted, paged view is a link
  support can reproduce. Filters render as removable chips ABOVE the rows, never
  inside the header row where scrolling hides them.
- **Sort, filter and page are server-side from row one**, and every query is
  scoped by `session.userId` at the data layer.
- **`ColumnMeta` (via `toColumnMeta`) is what crosses to client components.**
  `get` is a function and cannot be serialised — passing a full `ColumnDef` to a
  client component is a runtime error.
- **Empty states distinguish "no matches" from "no records"**: the filtered one
  names the true total and offers to clear.
- **Export runs the same query as the screen** — same filters, same sort, same
  visible columns, capped at 10k rows with the truncation stated in a header.
- **The same config renders as cards under 768px** via `mobileRole`.

## Client-state rules (learned from lint + review)
- **Never `setState` inside an effect to read `localStorage`.** Use
  `lib/use-persistent-state.ts` (`useSyncExternalStore`), which has an SSR
  snapshot so there is no hydration mismatch and no extra render pass.
- **Never mutate a variable inside a render callback.** Precompute with a loop.
  React may re-run a render, and a half-advanced accumulator draws wrong output.
- **Theme-dependent icons are CSS (`hidden dark:block`), not a `mounted` flag.**
- **Do not force UI state on navigation.** Re-opening a nav group the user
  collapsed overrides what they asked for.
- **`KycStep.status` is the ONLY source of completion.** Do not re-derive it by
  validating payloads on the client — a step the database calls COMPLETE with a
  missing or older payload then reads as incomplete and sends the applicant back
  over ground they already covered.

## Third-party tools (phase 05)
- **Every vendor tool renders inside `ProviderFrame`.** Our tabs, our header, our
  theme, our error state — the reference embedded four raw iframes, one of them
  dark inside a light page, and read as four different websites.
- **Consent resolves BEFORE any child renders.** An ungranted service produces no
  content in the HTML payload at all, not merely hidden content. The reference
  showed a modal over a frame that was already mounting.
- **Consent is per user, per integration, per TERMS VERSION.** Bumping
  `currentTermsVersion` re-prompts everyone automatically — there is no boolean
  to remember to reset. Version, timestamp, IP and user agent are recorded.
- **The table is append-only.** A revocation is a new row and is never
  overwritten by a later re-grant.
- **The vendor and what it receives stay visible while the tool is in use**, not
  only at the moment consent was given.
- **`VENDOR_SANDBOX` omits `allow-same-origin`** — with `allow-scripts` it lets
  the framed document reach the parent and strip its own sandbox.
- **No tool screen ever collects a platform password.** HUBx has no password
  field by design; sessions are brokered server-side from a `SecretRef`.

## Copy trading (phase 05)
- **Return is never shown without its drawdown**, in the same size and weight.
  The reference put a large green return beside a small grey 99% drawdown, so
  the strategy that nearly went to zero read as the best on the page.
- **The default sort is risk-adjusted quality, not return.** Sorting by raw
  return is allowed but says so in a banner — ranking a marketplace on return
  alone puts the most dangerous strategy at the top.
- **A drawdown over 30% produces a sentence**, not just a number, and it renders
  ABOVE the performance figures on the detail page.
- **Sparklines across a grid share one y-domain**, or every card looks equally
  dramatic regardless of what actually happened.

## Withdrawals
- **The fee is charged ON TOP of the amount.** The client receives what they
  typed; the account is debited amount + fee. Stating it the other way round is
  how a payout quietly arrives short.
- **"Max" leaves the fee behind**, so the max button can never produce an amount
  that then fails validation.
- **Amount and fee are separate ledger legs** (`WITHDRAWAL` and `FEE`), so a
  statement can show them apart.
- **Free margin is read inside the transaction**, from the ledger, so a
  concurrent withdrawal cannot race past the balance check.
- **The security step is checked server-side.** Accepting any non-empty value
  would make it decorative.
- Address shape is validated per network before submit — a crypto payout is
  irreversible, so an obviously-wrong address is worth catching early.

## Transfers
- **Double-entry.** One debit leg and one credit leg sharing a `transactionId`,
  and the pair must sum to zero. Anything else creates or destroys money.
- **Free margin is the ceiling, not balance** — margin behind an open position
  cannot be moved.
- **Cross-currency transfers are refused, not guessed.** Inventing a rate is a
  real loss; the rate is stored as an integer numerator/denominator when it lands.

## No control ships inert
If a button renders, it does something or says why it cannot. A control that
looks live and does nothing is worse than one that is absent — the user believes
they acted. Deliberately disabled is fine when the label explains it
("Need 13,550 more", "Unavailable"), and prototype-inert is fine when stated.

## Notifications
- **Opening the tray does not mark anything read.** That destroys the "what is
  new" signal the tray exists to carry. A row is read when you act on it, or
  explicitly.
- **`markAllRead` is scoped to the current channel.** Clearing Promotions must
  never clear Security.
- **Every mutation is `updateMany` with `userId` in the WHERE**, never
  `update({ where: { id } })` — a foreign id then matches zero rows instead of
  throwing a "not found" that confirms the row exists.

## Keep client-importable constants out of server-only modules
A client component importing `CHANNEL_LABEL` from the module that also imports
`lib/db` pulled Prisma and the `pg` driver into the browser bundle and failed the
build. TypeScript cannot see this — only the bundler can. Shared constants live
in their own module (`lib/notifications/channels.ts`); anything touching the
database stays beside the queries.

## Never pass a function across the RSC boundary
This has now bitten twice — `ColumnDef.get` into `TableToolbar`, and
`valueFormat`/`dateFormat` into `AreaChart`. It is a RUNTIME error, not a type
error, so typecheck and build both pass and the page 500s. Client components take
serialisable DESCRIPTORS: `ColumnMeta` for tables, `ValueFormat` for charts.

## Engagement surfaces (phase 06)
- **Rewards shows a points LEDGER**, and the balance is the sum of it. The
  reference's rewards page was a category picker with no balance, no history and
  no expiry. A reward you cannot afford says how many points short you are.
- **The countdown has real states** — upcoming / live / ending-soon / ended. The
  reference's had none and rendered 00:00:00:00 after the competition finished.
  It also seeds from the start time so SSR and hydration agree.
- **The leaderboard highlights the signed-in user.** The reference made you scan
  a list of strangers for your own name.
- **Downloads state version, size, release date, changelog, requirements and
  checksum.** The reference answered none of those.
- **Opening a LIVE account is gated server-side**, not by a disabled radio.
  Demo accounts are funded through the ledger so the balance stays derived.
- **Raising leverage states what it costs** in distance-to-stop-out terms.

## Back office (/admin)
- **404, never 403, for non-staff.** The back office does not confirm its own
  existence to a client who guesses the URL.
- **Permissions are rows, not an enum** — 17 of them, granted to roles. The rail
  hides what a role cannot reach, but hiding is a courtesy: the server refuses.
- **`checkPermission` for pages, `requirePermission` for actions.** The throwing
  one in a Server Component becomes a 500, and "you lack this permission" is not
  a server fault — pages render a refusal instead.
- **Four-eyes above 10,000 USD.** Two DIFFERENT approvers, and the first cannot
  give the second. Enforced in the transaction, not by a disabled button.
- **Every mutation writes an AuditLog row inside its own transaction**, so a
  change that cannot be audited never commits.
- **Suspending a user revokes their sessions in the same transaction.**
- **A points debit that would go below zero is refused** — the ledger cannot go
  negative.

## Charts and metrics
The portal graphs *configuration*, not code. `/admin/analytics` is the whole
control surface; `ADMIN_OVERVIEW`, `ADMIN_TRADING` and `CLIENT_DASHBOARD` render
whatever is switched on for them, in the order set there.

- **`lib/analytics/sources.ts` is a whitelist and must stay one.** A metric's
  `sourceKey` is a key into a fixed `Map` and nothing else. Configuration never
  carries a query, a table name, a column or a URL. If a settings form could
  carry a query, it would become read access to every row in the database —
  password hashes and the audit trail included. `checks/analytics.mts` fails if
  a raw-query call appears in that file or if `getSource` stops being a Map
  lookup.
- **A source failure renders as a failure, never as zero.** A zero on a funding
  chart is a number someone acts on.
- **Samples are append-only per `(metricId, at, bucket)`.** `bucket` is
  `String @default("")`, never nullable: Postgres treats NULLs as distinct
  inside a unique index, so a nullable bucket would silently duplicate every
  refresh instead of deduping it.
- **A manual pull uses the widest window any chart on that metric asks for.** A
  fixed 30 would leave a 90-day chart permanently short of its own history.
- **Money formatting stays integer-in, string-out** (`lib/analytics/format.ts`,
  kept out of the server-only module so a check can exercise it). A balance past
  2^53 must still print exactly.

## Live market data
`lib/providers/live-market-data.ts` is the provider the APP runs on (`marketData`).
It prices a symbol from a real venue when `LIVE_SOURCES` has a row for it
(BTC/ETH from Coinbase, EUR/USD, GBP/USD and gold-via-PAXG from Kraken — public
data, no key), prices EVERY other listed coin from Coinbase's public product list,
and falls back to the generated model for the rest (US500, UKOIL). Checks keep
importing the mock and stay deterministic.

- **The venue supplies the mid; the platform spread is applied around it.** The
  costs /pricing and /markets publish must stay true.
- **A quote older than 60s is never served as current** — the call throws
  `feed_unavailable` and the UI shows a failure. Never fall back to a generated
  price for a live symbol.
- Venue decimals become integer points through `decimalToPoints`, never a float.
- Admin price shaping (lib/market/feed.ts) only ever moves generated symbols.
- **The crypto catalogue is synced, not hand-written.** `prisma/sync-crypto.ts`
  creates an Instrument row for each tradable USD coin (dry run by default,
  `--apply` to write), deactivates delisted ones, and never rewrites an existing
  row's scales. Terms come from `lib/market/crypto-spec.ts`, which the provider
  uses too — `checks/crypto-spec.mts` covers it.
- **One request prices all ~400 coins.** Never quote the catalogue symbol by
  symbol; a per-coin request blows through the venue's rate limit.
- **The homepage FEATURES a selection** (non-crypto + top coins by 24h volume).
  It must never chart every instrument — /markets carries the full list.
- Adding indices / energy needs a licensed data source and key;
  add its adapter beside the Coinbase one and a row per symbol in `LIVE_SOURCES`.

## Conventions
- `lib/nav.ts` is the single source of truth for the side rail, command palette and
  mobile sheet. Add a route there, in one place.
- Never nest `<Button>` around `<Link>` — use `LinkButton`.
- Empty states distinguish *no records* from *no matches* and always offer a next step.

## Order placement
`lib/trading/margin.ts` and `lib/trading/position.ts` are pure and hold every
number that matters; `lib/trading/actions.ts` only persists what they decide.
That split is why `checks/order.mts` can exercise the money path without a
database.

- **Netting, not hedging.** One position per instrument per account, signed
  volume. Adding weights the average by size; a partial close keeps the original
  basis on the remainder, because re-averaging there would rewrite the cost of
  volume that never traded; crossing through flat realises only the part that
  actually closed.
- **Margin rounds away from zero, P&L truncates toward it.** The book is never
  short a cent and the client is never credited one that was not earned.
- **Buy fills at the ask, sell at the bid.** Quoting both at the mid would
  understate every entry by half the spread.
- **Ownership, size and margin are re-checked inside the transaction.** An
  accountId from the browser is never assumed to be the caller's, and a margin
  check made before the transaction can be raced by a concurrent order.
- **Only orders that increase exposure face the margin test.** Closing or
  reducing frees margin; refusing those would trap a client in a position.
- **A pending order is recorded WORKING and filled only by the engine**, when the
  live quote reaches its level — never at placement, and never on a closed
  session's frozen quote. See "The order engine" below.
- **Every fill goes through `lib/trading/execute.ts`** (`persistFill`) — client
  market orders and every engine execution alike. Never write a trade, a
  position or a PNL ledger leg anywhere else.
- **No FX.** An instrument whose quote currency is not the account's is refused
  rather than converted — `FxRate` is empty and an invented rate is a real loss.
  A quote whose scale disagrees with the instrument is refused too; assuming one
  is a ten-fold mispricing.
- `contractSize` is per asset class, not a constant. It was 100,000 for every
  instrument, which made one lot of gold 100,000 ounces and put the minimum
  order beyond any account's margin, so every non-FX order was refused.

## Mark-to-market
- **Floating P&L is marked LIVE** (`lib/trading/mark.ts` pure, `live-marks.ts`
  I/O). `Position.unrealisedPnlMinor` is only the mark at the last fill — a
  fallback for display when a venue is silent, never an input to a money check.
- **Longs mark at the bid, shorts at the ask**, truncated toward zero.
- **Money checks refuse when a position is unpriced.** Withdrawal, transfer and
  any order that ADDS margin take marks before the transaction and apply them
  with `floatingFromMarks`, which returns null on a missing or resized position.
  Reducing or closing never needs a mark, so a feed outage cannot trap a client.

## The order engine
`lib/trading/engine.ts` decides (pure, `checks/engine.mts`, mutation-tested);
`lib/trading/engine-run.ts` persists. One pass: expire → trigger → protect →
stop out.

- **Triggers are judged on the side the order trades**: LIMIT BUY when the ask ≤
  limit, LIMIT SELL when the bid ≥ limit, STOP BUY when the ask ≥ stop, STOP
  SELL when the bid ≤ stop. A triggered order fills at the prevailing price
  (a limit gets its level or better), and an order that adds exposure faces the
  same live free-margin test as a client's — failing it REJECTS with a reason.
- **Stop loss / take profit live on the Position**, set by the order that opens
  or adds to it, cleared on a reversal. A long is judged on the bid, a short on
  the ask; if both are through, the stop loss wins.
- **Stop-out at 50% margin level** closes the largest LOSS first and stops as
  soon as the account is back above the level. An account with any unpriced
  position is not judged.
- **Every action claims its row inside its own transaction** (order still
  WORKING; position still open at the judged size). Concurrent passes, client
  cancels and the engine cannot double-fill or double-close.
- **Engine-raised orders carry `origin`** (STOP_LOSS / TAKE_PROFIT / STOP_OUT)
  and a `statusReason`, and every fill, rejection, expiry and close notifies
  the client on the TRADING channel.
- **What runs it:** the quote stream (throttled to one pass per 5s per instance,
  while anyone is watching), `/api/cron/engine` (bearer `CRON_SECRET`, timing-
  safe compare, refuses everything when the variable is unset), the daily Vercel
  cron (Hobby plan limit) and `.github/workflows/order-engine.yml` every five
  minutes (secret `ENGINE_CRON_SECRET`; schedules run from `main` only).

## Checks must be mutation-tested
A check that passes while the property it names is violated is worse than no
check: it certifies an invariant it is blind to. Six checks were mutation-tested
by breaking the code they guard and observing. Four caught NOTHING — 0 of 4 real
defects each, including a deleted same-person approval guard, an inverted
transfer credit leg that destroyed money, and a dropped `userId` that made any
notification writable by id.

The cause was uniform: each declared its own copy of the logic and asserted
against that. `Mirrors <production file>` in a header is not a mechanism; the
mirror drifts and nothing reports it.

The rule: **a check must import the code it certifies.** Where that code is
inside a transaction or a `server-only` module, extract the DECISION into a plain
module beside it — `lib/trading/margin.ts`, `lib/admin/four-eyes.ts`,
`lib/funding/transfer.ts`, `lib/integrations/consent-resolve.ts` — and let the
action persist what it decides. Where the property lives in a query shape
(a WHERE clause, an orderBy), assert on the source text, scoped to the clause
rather than the whole function; a whole-body match for `userId` passes on the
`const { userId } = await requireSession()` above it.

Two further rules earned the hard way: an oracle must not be the code under test
(paging compared a walk against another call to the same function, so uniform row
loss cancelled out), and a check asserting equality needs a case that MUST
differ, or it is asserting a constant.

## Restarting the app
Use `./ops/restart-app.sh`, never a hand-rolled kill-and-start. `kill` returns
before the port is released, so starting immediately gives EADDRINUSE: the new
process dies, the OLD one keeps serving, and it serves HTML naming chunks the
rebuild already replaced. The page renders unstyled while every health check
still reports 200. That failure has been self-inflicted twice. The script waits
for the listener to disappear and then proves the stylesheet the page names
actually resolves.

## The demo link
`ops/tunnel-watch.sh` keeps a public link alive against a Cloudflare **quick**
tunnel. Quick tunnels get a random hostname and die on their own — one lasted
about six hours — so the watchdog replaces the tunnel when the link stops
serving and writes the new address to `ops/.tunnel-url`, appending to
`ops/tunnel-watch.log`. **The URL changes on every replacement.** That is the
cost of not owning a domain, not a bug.

- It restarts the app on :3300 too, with `ALLOW_TUNNEL_ORIGIN=1`. Without that
  env var, Server Actions fail the Origin check and sign-in breaks behind any
  tunnel.
- It never announces a URL it has not fetched a page from — a tunnel can connect
  and still not route.
- The container is recreated rather than restarted, so the URL parsed out of
  `docker logs` cannot be a stale one from a previous run.
- `ops/tunnel.sh` sets up a **named** tunnel instead, which keeps one stable
  hostname across restarts. It needs a domain on Cloudflare and a browser login
  on that account, so it is parked until there is one. With a named tunnel, set
  `TUNNEL_HOSTNAME` rather than `ALLOW_TUNNEL_ORIGIN` — it allows exactly that
  host instead of a wildcard over shared public subdomains.

## Running it
`npm run dev` (port 3200 via the parent project's `.claude/launch.json`).
