import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { hashPassword } from "../lib/auth/password";
import { PERMISSIONS, ROLE_PERMISSIONS } from "../lib/admin/permissions";
import { demoSecretRef } from "../lib/providers/secret-ref";
import { mockMarketDataProvider } from "../lib/providers/market-data";

/**
 * The three demo personas, as real rows.
 *
 * They were previously a localStorage key, which meant every gate in the product
 * was decorative. Now "switching persona" means signing in as a different user,
 * and every guard, query and scope is exercised for real.
 *
 * Everything here is simulated. No real person, balance or address.
 */
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const DEMO_PASSWORD = "demo-portal-2026";
const NOW = new Date("2026-08-27T09:00:00.000Z");
const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

/** Money helper: minor units at scale 2. */
const usd = (major: number) => BigInt(Math.round(major * 100));

const KYC_STEPS = [
  { key: "personal", label: "Personal details" },
  { key: "address", label: "Residential address" },
  { key: "identity", label: "Identity document" },
  { key: "financial", label: "Financial profile" },
  { key: "suitability", label: "Suitability" },
];

/** A COMPLETE step must carry the payload that completed it, or the flow and
 *  the database disagree about what has been answered. */
const STEP_PAYLOAD: Record<string, object> = {
  personal: { givenName: "Sample", familyName: "Client", dateOfBirth: "1990-06-15", nationality: "AU", phone: "+61400000000" },
  address: { line1: "12 Harbour Street", city: "Sydney", region: "NSW", postalCode: "2000", country: "AU" },
  identity: { documentKind: "passport", documentNumber: "PA1234567", documentExpiry: "2031-01-01", frontKey: "kyc/demo/front.jpg" },
  financial: { employmentStatus: "employed", annualIncome: "100k-250k", sourceOfFunds: "salary", estimatedNetWorth: "250k-1m", isPep: "no" },
  suitability: { experience: "1-3y", instrumentsTraded: ["Forex"], riskTolerance: "medium", objective: "growth", acknowledgedRisk: true },
};

async function main() {
  console.log("Resetting seeded data…");
  // Order matters: append-only tables are Restrict, so children go first.
  await db.$executeRawUnsafe(`
    TRUNCATE TABLE
      "LedgerEntry","Deposit","Withdrawal","InternalTransfer","Transaction",
      "Trade","Order","Position","FundingAddress",
      "PointsEntry","RewardRedemption","Notification","SecurityEvent",
      "KycProviderCheckResult","KycProviderCheck","Document","KycStep","KycCase",
      "PlatformCredentialRef","LeverageRequest","TradingAccount",
      "Session","TwoFactorMethod","TrustedDevice","RecoveryCode","VerificationToken",
      "UserRole","AdminUser","Address","Profile","User",
      "AdminUser","SupportMessage","SupportTicket","DownloadRelease","Download",
      "LeaderboardSnapshot","CompetitionParticipant","CompetitionPrize","Competition",
      "PromotionEnrollment","Promotion","RewardRedemption","Reward","RewardCategory",
      "CopyAllocation","CopyFollower","ProviderPerformance","CopyProvider",
      "ThirdPartyConsent","ThirdPartyIntegration","AuditLog",
      "RolePermission","Permission","Role",
      "AccountGroup","TradingPlatform","Instrument"
    RESTART IDENTITY CASCADE
  `);

  // ── roles ──────────────────────────────────────────────────────────────
  const roles = await Promise.all(
    [
      ["CLIENT", "Portal client"],
      ["SUPPORT", "Support agent"],
      ["COMPLIANCE", "Compliance officer"],
      ["ADMIN", "Administrator"],
    ].map(([key, description]) => db.role.create({ data: { key, description } })),
  );
  const clientRole = roles[0];

  // ── permissions, granted to roles ───────────────────────────────────────
  const permissionRows = await Promise.all(
    Object.entries(PERMISSIONS).map(([key, description]) =>
      db.permission.create({ data: { key, description } })),
  );
  const permByKey = Object.fromEntries(permissionRows.map((p) => [p.key, p.id]));
  const roleByKey = Object.fromEntries(roles.map((r) => [r.key, r.id]));

  await db.rolePermission.createMany({
    data: Object.entries(ROLE_PERMISSIONS).flatMap(([roleKey, keys]) =>
      keys.map((k) => ({ roleId: roleByKey[roleKey], permissionId: permByKey[k] }))),
  });

  // ── platforms ──────────────────────────────────────────────────────────
  const mt5 = await db.tradingPlatform.create({
    data: { kind: "MT5", server: "Northwind-Live", label: "MetaTrader 5", isActive: true },
  });
  const mt4 = await db.tradingPlatform.create({
    data: { kind: "MT4", server: "Northwind-Demo", label: "MetaTrader 4", isActive: true },
  });
  const group = await db.accountGroup.create({
    data: { name: "Standard", profileLabel: "Standard spread" },
  });

  // Rails the seeded deposits arrived on. Crypto only, matching the build
  // decision — there are no card or bank rails anywhere in this system.
  const DEPOSIT_RAILS = [
    { asset: "USDT", network: "TRC20", confirmations: 20 },
    { asset: "USDC", network: "ARBITRUM", confirmations: 20 },
    { asset: "BTC", network: "BITCOIN", confirmations: 2 },
  ] as const;

  // ── instruments ────────────────────────────────────────────────────────
  // Instruments are taken from the market data feed itself, not typed out again.
  //
  // They were a second hand-written table, and it had drifted: US500 was seeded
  // at priceScale 2 / contractSize 10 while the feed quotes it at 1 digit with a
  // contract size of 1. The order ticket then estimated margin from the database
  // against a price from the feed and was wrong by a factor of ten, and the
  // server refused the order on the scale mismatch. Deriving both from one
  // source means they cannot disagree again.
  const CLASS: Record<string, string> = {
    fx: "FX", metals: "METALS", indices: "INDICES", crypto: "CRYPTO", energy: "ENERGY",
  };
  const OFFERED = ["EURUSD", "XAUUSD", "US500", "BTCUSD", "UKOIL"];
  const feed = await mockMarketDataProvider.getInstruments();
  const instruments = await Promise.all(
    feed
      .filter((f) => OFFERED.includes(f.symbol))
      .map((f) =>
        db.instrument.create({
          data: {
            symbol: f.symbol,
            displayName: f.name,
            assetClass: (CLASS[f.assetClass] ?? "FX") as never,
            baseCurrency: f.baseCurrency,
            quoteCurrency: f.quoteCurrency,
            priceScale: f.digits,
            volumeScale: 2,
            contractSize: BigInt(f.contractSize),
            minVolumeMinor: BigInt(Math.round(f.minVolume * 100)),
            maxVolumeMinor: BigInt(Math.round(f.maxVolume * 100)),
            stepVolumeMinor: BigInt(Math.round(f.volumeStep * 100)),
            isActive: true,
          },
        }),
      ),
  );

  const passwordHash = await hashPassword(DEMO_PASSWORD);

  // ── staff ───────────────────────────────────────────────────────────────
  // Three accounts so the permission split is demonstrable: an admin who can do
  // everything, a compliance officer who decides KYC but cannot move money, and
  // a support agent who can read and reply but not much else.
  for (const [email, given, family, roleKey, ref] of [
    ["admin@northwind.test", "Dana", "Whitlock", "ADMIN", "EMP-0001"],
    ["compliance@northwind.test", "Ravi", "Menon", "COMPLIANCE", "EMP-0042"],
    ["support@northwind.test", "Iris", "Bakker", "SUPPORT", "EMP-0117"],
  ] as const) {
    const staff = await db.user.create({
      data: {
        email, passwordHash, status: "ACTIVE",
        profile: { create: { givenName: given, familyName: family, displayName: `${given} ${family}` } },
        roles: { create: [{ roleId: roleByKey[roleKey] }, { roleId: clientRole.id }] },
      },
    });
    await db.adminUser.create({ data: { userId: staff.id, employeeRef: ref, lastActiveAt: day(1) } });
  }

  // ── persona 1: brand new, unverified ───────────────────────────────────
  await db.user.create({
    data: {
      email: "new@northwind.test",
      passwordHash,
      status: "PENDING",
      profile: { create: { givenName: "Alex", familyName: "Renner", displayName: "Alex Renner" } },
      roles: { create: { roleId: clientRole.id } },
      kycCases: {
        create: {
          status: "IN_PROGRESS",
          level: "NONE",
          cycle: 1,
          steps: {
            create: KYC_STEPS.map((s, i) => ({
              key: s.key,
              ordinal: i,
              label: s.label,
              status: i === 0 ? "COMPLETE" : i === 1 ? "CURRENT" : "PENDING",
              payload: (i === 0 ? STEP_PAYLOAD[s.key] : undefined) as never,
              completedAt: i === 0 ? day(2) : null,
            })),
          },
        },
      },
      notifications: {
        create: [
          { channel: "SYSTEM", title: "Welcome to Northwind", body: "Finish verification to unlock funding." },
          { channel: "SECURITY", title: "New sign-in", body: "A new device signed in to your account." },
        ],
      },
    },
  });

  // ── persona 2: verified, funded, no positions ──────────────────────────
  const mira = await db.user.create({
    data: {
      email: "verified@northwind.test",
      passwordHash,
      status: "ACTIVE",
      profile: { create: { givenName: "Mira", familyName: "Sandoval", displayName: "Mira Sandoval" } },
      roles: { create: { roleId: clientRole.id } },
      kycCases: {
        create: {
          status: "APPROVED",
          level: "FULL",
          cycle: 1,
          submittedAt: day(4),
          decidedAt: day(3),
          nextReviewDueAt: new Date(NOW.getTime() + 365 * 86_400_000),
          riskRating: 22,
          sanctionsResult: "CLEAR",
          screenedAt: day(3),
          steps: {
            create: KYC_STEPS.map((s, i) => ({
              key: s.key, ordinal: i, label: s.label, status: "COMPLETE",
              payload: STEP_PAYLOAD[s.key] as never, completedAt: day(4),
            })),
          },
        },
      },
      pointsEntries: {
        create: [{ delta: 4_820n, reason: "EARNED_PROMOTION", sourceRef: "welcome" }],
      },
    },
  });

  // ── persona 3: active trader ───────────────────────────────────────────
  const tobias = await db.user.create({
    data: {
      email: "trader@northwind.test",
      passwordHash,
      status: "ACTIVE",
      profile: { create: { givenName: "Tobias", familyName: "Lindqvist", displayName: "Tobias Lindqvist" } },
      roles: { create: { roleId: clientRole.id } },
      kycCases: {
        create: {
          status: "APPROVED",
          level: "FULL",
          cycle: 1,
          submittedAt: day(120),
          decidedAt: day(119),
          nextReviewDueAt: new Date(NOW.getTime() + 200 * 86_400_000),
          riskRating: 35,
          sanctionsResult: "CLEAR",
          screenedAt: day(119),
          steps: {
            create: KYC_STEPS.map((s, i) => ({
              key: s.key, ordinal: i, label: s.label, status: "COMPLETE",
              payload: STEP_PAYLOAD[s.key] as never, completedAt: day(120),
            })),
          },
        },
      },
      pointsEntries: {
        create: [
          { delta: 25_000n, reason: "EARNED_DEPOSIT", sourceRef: "dp-1" },
          { delta: 8_450n, reason: "EARNED_TRADE", sourceRef: "trades" },
          { delta: -2_000n, reason: "REDEEMED", sourceRef: "rw-1" },
        ],
      },
    },
  });

  // ── accounts + ledger ──────────────────────────────────────────────────
  async function account(opts: {
    userId: string; number: string; nickname: string; kind: "LIVE" | "DEMO";
    platformId: string; leverage: number; deposits: number[]; pnl?: number;
  }) {
    const acct = await db.tradingAccount.create({
      data: {
        userId: opts.userId,
        number: opts.number,
        nickname: opts.nickname,
        kind: opts.kind,
        status: "ACTIVE",
        currency: "USD",
        scale: 2,
        leverage: opts.leverage,
        platformId: opts.platformId,
        groupId: group.id,
        balanceMinor: 0n,
      },
    });

    let balance = 0n;
    for (const [i, amount] of opts.deposits.entries()) {
      const at = day(60 - i * 10);
      const rail = DEPOSIT_RAILS[i % DEPOSIT_RAILS.length];
      const tx = await db.transaction.create({
        data: {
          userId: opts.userId,
          reference: `TXN-${opts.number}-${i + 1}`,
          kind: "DEPOSIT",
          status: "COMPLETED",
          // Dated with its legs. Left at the seed's run time, a statement showed
          // every historic deposit arriving in the same minute today.
          createdAt: at,
        },
      });
      await db.ledgerEntry.create({
        data: {
          accountId: acct.id,
          amountMinor: usd(amount),
          currency: "USD",
          scale: 2,
          kind: "DEPOSIT",
          transactionId: tx.id,
          createdAt: at,
        },
      });
      // The rail record for the same movement. Its amountMinor is the credited
      // figure, so it agrees with the ledger leg rather than restating it.
      await db.deposit.create({
        data: {
          userId: opts.userId,
          accountId: acct.id,
          transactionId: tx.id,
          asset: rail.asset,
          network: rail.network,
          // Marked DEMO on purpose. A hash that looked real would be a
          // fabricated on-chain record someone could try to look up.
          txHash: `DEMO${opts.number}${i}${rail.network}`.toLowerCase(),
          confirmations: rail.confirmations,
          requiredConfirmations: rail.confirmations,
          amountMinor: usd(amount),
          currency: "USD",
          scale: 2,
          feeMinor: 0n,
          status: "COMPLETED",
          creditedAt: at,
          createdAt: at,
        },
      });
      balance += usd(amount);
    }

    if (opts.pnl) {
      await db.ledgerEntry.create({
        data: {
          accountId: acct.id,
          amountMinor: usd(opts.pnl),
          currency: "USD",
          scale: 2,
          kind: "PNL",
          createdAt: day(5),
        },
      });
      balance += usd(opts.pnl);
    }

    // The cache is derived from the append-only entries, never set independently.
    await db.tradingAccount.update({ where: { id: acct.id }, data: { balanceMinor: balance } });

    // The handle the platform vendor is configured with for this account. It is
    // an opaque secret-store reference, not a credential and not derived from
    // one — nothing in this system ever holds a trading password.
    await db.platformCredentialRef.create({
      data: {
        accountId: acct.id,
        secretRef: demoSecretRef(opts.kind === "DEMO" ? "mt4" : "mt5", opts.number),
        rotatedAt: day(45),
      },
    });
    return acct;
  }

  await account({ userId: mira.id, number: "5041882", nickname: "Main", kind: "LIVE", platformId: mt5.id, leverage: 200, deposits: [5000] });

  const core = await account({ userId: tobias.id, number: "5042100", nickname: "Core", kind: "LIVE", platformId: mt5.id, leverage: 200, deposits: [50_000, 25_000], pnl: 9_210.5 });
  const swing = await account({ userId: tobias.id, number: "5042101", nickname: "Swing", kind: "LIVE", platformId: mt5.id, leverage: 100, deposits: [30_000], pnl: 1_004.9 });
  await account({ userId: tobias.id, number: "5042102", nickname: "Systems test", kind: "DEMO", platformId: mt4.id, leverage: 500, deposits: [10_000] });

  // a couple of positions so the trader has live exposure
  const eur = instruments[0];
  const gold = instruments[1];
  await db.position.createMany({
    data: [
      {
        accountId: core.id, instrumentId: eur.id, netVolumeMinor: 200n,
        averagePriceMinor: 108_430n, unrealisedPnlMinor: usd(412.5),
        marginMinor: usd(5_421), currency: "USD", scale: 2, openedAt: day(3),
      },
      {
        accountId: core.id, instrumentId: gold.id, netVolumeMinor: 120n,
        averagePriceMinor: 241_800n, unrealisedPnlMinor: usd(-118.2),
        marginMinor: usd(2_901), currency: "USD", scale: 2, openedAt: day(1),
      },
    ],
  });

  // ── third-party integrations ────────────────────────────────────────────
  // `dataShared` is semicolon-separated and rendered verbatim in the consent
  // dialog, so it must read as plain language, not as a policy extract.
  await db.thirdPartyIntegration.createMany({
    data: [
      {
        key: "web-trader",
        displayName: "Web Trader",
        vendor: "Northwind Execution",
        dataShared:
          "Your trading account number; Your open positions and orders; The instruments you view",
        currentTermsVersion: "2026.08",
      },
      {
        key: "trading-central",
        displayName: "Trading Central",
        vendor: "Trading Central",
        dataShared:
          "Your account tier and region; The symbols you search for; No name, email or address",
        currentTermsVersion: "2026.08",
      },
      {
        key: "hubx",
        displayName: "HUBx",
        vendor: "HUBx Technologies",
        dataShared:
          "Your trading account number; A short-lived session token; No password ever leaves this portal",
        currentTermsVersion: "2026.05",
      },
      {
        key: "acuity",
        displayName: "Acuity",
        vendor: "Acuity Trading",
        dataShared:
          "Your account tier and region; The instruments and news topics you open; No name, email or address",
        currentTermsVersion: "2026.08",
      },
    ],
  });

  // Tobias has already agreed to two of them, so the demo shows both states.
  const tcIntegration = await db.thirdPartyIntegration.findFirstOrThrow({ where: { key: "trading-central" } });
  const wtIntegration = await db.thirdPartyIntegration.findFirstOrThrow({ where: { key: "web-trader" } });
  await db.thirdPartyConsent.createMany({
    data: [
      { integrationId: tcIntegration.id, userId: tobias.id, action: "GRANTED", termsVersion: "2026.08", acceptedAt: day(30) },
      { integrationId: wtIntegration.id, userId: tobias.id, action: "GRANTED", termsVersion: "2026.08", acceptedAt: day(30) },
    ],
  });

  // ── orders: enough rows that paging, sorting and filtering are real ─────
  const SIDES = ["BUY", "SELL"] as const;
  const TYPES = ["MARKET", "LIMIT", "STOP"] as const;
  const STATUSES = ["FILLED", "FILLED", "FILLED", "WORKING", "CANCELLED", "REJECTED", "EXPIRED"] as const;

  // Deterministic pseudo-random so the seed is reproducible.
  let s0 = 20260827;
  const rnd = () => ((s0 = (s0 * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];

  type OrderSeed = NonNullable<Parameters<typeof db.order.createMany>[0]>["data"];
  const orderData: Extract<OrderSeed, readonly unknown[]>[number][] = [];
  for (let i = 0; i < 84; i++) {
    const inst = pick(instruments);
    const status = pick(STATUSES);
    const volume = BigInt(Math.max(1, Math.round(rnd() * 500)));
    const placed = day(Math.floor(rnd() * 90));
    const isMarket = pick(TYPES) === "MARKET";
    orderData.push({
      accountId: pick([core.id]),
      instrumentId: inst.id,
      side: pick(SIDES),
      type: (isMarket ? "MARKET" : pick(["LIMIT", "STOP"] as const)) as never,
      status,
      timeInForce: "GTC" as const,
      requestedVolumeMinor: volume,
      filledVolumeMinor: status === "FILLED" ? volume : 0n,
      limitPriceMinor: isMarket ? null : BigInt(Math.round((1 + rnd()) * 10 ** inst.priceScale)),
      placedAt: placed,
      closedAt: status === "WORKING" ? null : new Date(placed.getTime() + 3_600_000),
    });
  }
  await db.order.createMany({ data: orderData });

  // ── leverage requests, including one that raised risk ───────────────────
  await db.leverageRequest.createMany({
    data: [
      { userId: tobias.id, accountId: core.id, originalLeverage: 100, requestedLeverage: 200,
        status: "COMPLETED", submittedAt: day(60), processedAt: day(59), reason: "Requested higher leverage" },
      { userId: tobias.id, accountId: core.id, originalLeverage: 200, requestedLeverage: 100,
        status: "COMPLETED", submittedAt: day(20), processedAt: day(19), reason: "Reducing risk after drawdown" },
      { userId: tobias.id, accountId: core.id, originalLeverage: 100, requestedLeverage: 500,
        status: "IN_REVIEW", submittedAt: day(2), reason: "Awaiting suitability review" },
      { userId: mira.id, accountId: (await db.tradingAccount.findFirstOrThrow({ where: { userId: mira.id } })).id,
        originalLeverage: 200, requestedLeverage: 400, status: "REJECTED", submittedAt: day(6),
        processedAt: day(5), reason: "Experience does not support this leverage" },
    ],
  });

  // ── copy trading providers ──────────────────────────────────────────────
  // Deliberately varied risk profiles, including one that looks spectacular on
  // return alone and is ruinous once drawdown is shown beside it. That pairing
  // is the whole point of the redesign.
  const PROVIDERS = [
    { slug: "steady-carry",     name: "Steady Carry",        risk: 18, ret: 4_200,   dd: 620,   win: 6_400, cons: 8_100, days: 640, followers: 1_284, fee: 2000, bio: "Low-leverage carry on major pairs. Position sizing capped at 2% risk per trade." },
    { slug: "atlas-macro",      name: "Atlas Macro",         risk: 31, ret: 8_900,   dd: 1_480, win: 5_800, cons: 7_200, days: 512, followers: 942,  fee: 2000, bio: "Discretionary macro across FX and indices, held days to weeks." },
    { slug: "nordic-trend",     name: "Nordic Trend",        risk: 44, ret: 15_600,  dd: 2_910, win: 4_900, cons: 6_100, days: 388, followers: 611,  fee: 2500, bio: "Systematic trend following. Loses small often, wins large occasionally." },
    { slug: "meridian-swing",   name: "Meridian Swing",      risk: 39, ret: 11_200,  dd: 2_240, win: 5_500, cons: 6_800, days: 425, followers: 508,  fee: 2000, bio: "Swing trades on metals and energy around scheduled events." },
    { slug: "kestrel-scalp",    name: "Kestrel Scalping",    risk: 67, ret: 24_800,  dd: 4_820, win: 7_100, cons: 4_200, days: 260, followers: 337,  fee: 3000, bio: "High-frequency intraday scalping. Large position turnover." },
    { slug: "vertex-momentum",  name: "Vertex Momentum",     risk: 72, ret: 31_500,  dd: 5_640, win: 4_100, cons: 3_800, days: 198, followers: 289,  fee: 3000, bio: "Momentum breakouts on crypto and index CFDs." },
    { slug: "quantum-leverage", name: "Quantum Leverage",    risk: 94, ret: 182_400, dd: 9_120, win: 3_200, cons: 1_100, days: 141, followers: 156,  fee: 3500, bio: "Maximum leverage, no stop losses, martingale sizing on drawdown." },
    { slug: "harbour-income",   name: "Harbour Income",      risk: 12, ret: 2_600,   dd: 340,   win: 6_900, cons: 8_800, days: 720, followers: 1_640, fee: 1500, bio: "Conservative income strategy. Prioritises capital preservation over return." },
  ];

  const providerRoleId = clientRole.id;
  for (const [i, spec] of PROVIDERS.entries()) {
    const owner = await db.user.create({
      data: {
        email: `provider-${spec.slug}@northwind.test`,
        passwordHash,
        status: "ACTIVE",
        profile: { create: { givenName: spec.name.split(" ")[0], familyName: "Strategy", displayName: spec.name } },
        roles: { create: { roleId: providerRoleId } },
      },
    });
    const acct = await db.tradingAccount.create({
      data: {
        userId: owner.id, number: `9${String(100000 + i)}`, nickname: spec.name,
        kind: "LIVE", status: "ACTIVE", currency: "USD", scale: 2,
        leverage: 200, platformId: mt5.id, groupId: group.id, balanceMinor: 0n,
      },
    });

    const provider = await db.copyProvider.create({
      data: {
        userId: owner.id, accountId: acct.id,
        displayName: spec.name, slug: spec.slug, bio: spec.bio,
        status: "ACTIVE", feeBps: spec.fee, minAllocationMinor: 50_000n,
        currency: "USD", scale: 2,
        startedAt: day(spec.days), followerCount: spec.followers,
      },
    });

    // 90 daily performance rows, converging on the headline figures.
    const perf = [];
    let equity = 100_000;
    for (let d = 89; d >= 0; d--) {
      const progress = (90 - d) / 90;
      const drift = (spec.ret / 10_000) * progress * 0.012;
      const wobble = Math.sin(d * (spec.risk / 18)) * (spec.dd / 10_000) * 0.09;
      equity = Math.max(5_000, equity * (1 + drift + wobble));
      perf.push({
        providerId: provider.id,
        asOf: day(d),
        equityMinor: BigInt(Math.round(equity * 100)),
        floatingPnlMinor: BigInt(Math.round(equity * wobble * 100)),
        currency: "USD", scale: 2,
        returnBps: Math.round(spec.ret * progress),
        maxDrawdownBps: Math.round(spec.dd * Math.min(1, progress * 1.15)),
        tradeCount: Math.round(spec.days * progress * (spec.risk / 8)),
        winRateBps: spec.win,
        riskScore: spec.risk,
        consistencyBps: spec.cons,
      });
    }
    await db.providerPerformance.createMany({ data: perf });
  }

  // Tobias already follows two of them.
  const followed = await db.copyProvider.findMany({
    where: { slug: { in: ["steady-carry", "nordic-trend"] } },
    select: { id: true, slug: true },
  });
  await db.copyFollower.createMany({
    data: followed.map((p, i) => ({
      providerId: p.id, userId: tobias.id, accountId: i === 0 ? core.id : core.id,
      status: "ACTIVE" as const,
      allocationMode: i === 0 ? ("PROPORTIONAL" as const) : ("RISK_SCALED" as const),
      startedAt: day(45 - i * 20),
      maxDrawdownStopBps: i === 0 ? 1_500 : 3_000,
    })).filter((_, i) => i === 0),
  });
  await db.copyFollower.create({
    data: {
      providerId: followed[1].id, userId: tobias.id, accountId: swing.id,
      status: "ACTIVE", allocationMode: "RISK_SCALED", startedAt: day(25), maxDrawdownStopBps: 3_000,
    },
  });

  // ── rewards ─────────────────────────────────────────────────────────────
  const categories = await Promise.all(
    [["Promotions","promotions",0],["Deposit gifts","deposit-gifts",1],["Cashback","cashback",2],
     ["Electronics","electronics",3],["Experiences","experiences",4]].map(([name, slug, ordinal]) =>
      db.rewardCategory.create({ data: { name: name as string, slug: slug as string, ordinal: ordinal as number } })),
  );
  const catBySlug = Object.fromEntries(categories.map((c) => [c.slug, c.id]));

  await db.reward.createMany({
    data: [
      { title: "5% deposit bonus", slug: "deposit-bonus-5", kind: "DEPOSIT_GIFT", pointsCost: 2_500, status: "ACTIVE", categoryId: catBySlug["deposit-gifts"], description: "Credited on your next deposit of 1,000 USD or more." },
      { title: "Spread rebate — 30 days", slug: "spread-rebate-30", kind: "CASHBACK", pointsCost: 4_000, status: "ACTIVE", categoryId: catBySlug["cashback"], description: "0.2 pips returned on every major-pair round turn for a month." },
      { title: "Commission-free week", slug: "commission-free-week", kind: "PROMO", pointsCost: 1_500, status: "ACTIVE", categoryId: catBySlug["promotions"], description: "No commission on Raw ECN accounts for seven days." },
      { title: "Noise-cancelling headphones", slug: "headphones", kind: "MERCHANDISE", pointsCost: 18_000, stock: 12, status: "ACTIVE", categoryId: catBySlug["electronics"], description: "Over-ear, wireless. Shipped within ten business days." },
      { title: "Mechanical keyboard", slug: "keyboard", kind: "MERCHANDISE", pointsCost: 12_000, stock: 0, status: "OUT_OF_STOCK", categoryId: catBySlug["electronics"], description: "Currently out of stock. Restock expected next month." },
      { title: "Trading floor day pass", slug: "floor-pass", kind: "EXPERIENCE", pointsCost: 45_000, stock: 3, status: "ACTIVE", categoryId: catBySlug["experiences"], description: "A day alongside the desk, including lunch. Simulated." },
      { title: "Platform fee coupon", slug: "platform-fee-coupon", kind: "COUPON", pointsCost: 800, status: "ACTIVE", categoryId: catBySlug["promotions"], description: "Waives one month of platform fees." },
    ],
  });
  const rebate = await db.reward.findFirstOrThrow({ where: { slug: "spread-rebate-30" } });
  await db.rewardRedemption.create({
    data: { userId: tobias.id, rewardId: rebate.id, pointsSpent: 2_000, status: "COMPLETED", fulfilledAt: day(12) },
  });

  // ── promotions ──────────────────────────────────────────────────────────
  await db.promotion.createMany({
    data: [
      { title: "Autumn deposit match", slug: "autumn-deposit-match", status: "LIVE",
        summary: "Deposit 5,000 USD or more and receive a 20% credit, up to 2,000 USD.",
        terms: "Credit is released after 10 standard lots are traded. Withdrawal of the deposit before the volume requirement forfeits the credit. Simulated promotion.",
        startsAt: day(20), endsAt: new Date(NOW.getTime() + 25 * 86_400_000) },
      { title: "Refer a colleague", slug: "refer-a-colleague", status: "LIVE",
        summary: "Both of you receive 5,000 points when they fund their first account.",
        terms: "The referred client must complete verification and deposit at least 500 USD. Simulated promotion.",
        startsAt: day(90) },
      { title: "Zero-commission January", slug: "zero-commission-january", status: "SCHEDULED",
        summary: "Commission waived on all Raw ECN accounts for the month.",
        terms: "Applies to accounts opened before the start date. Simulated promotion.",
        startsAt: new Date(NOW.getTime() + 120 * 86_400_000), endsAt: new Date(NOW.getTime() + 151 * 86_400_000) },
      { title: "Summer volume rebate", slug: "summer-volume-rebate", status: "ENDED",
        summary: "Up to 3 USD per lot returned on qualifying volume.",
        terms: "Ended. Rebates were paid within five business days of month end. Simulated promotion.",
        startsAt: day(180), endsAt: day(30) },
    ],
  });
  const autumn = await db.promotion.findFirstOrThrow({ where: { slug: "autumn-deposit-match" } });
  await db.promotionEnrollment.create({ data: { promotionId: autumn.id, userId: tobias.id, status: "ENROLLED", enrolledAt: day(14) } });

  // ── competitions ────────────────────────────────────────────────────────
  const live = await db.competition.create({
    data: {
      name: "Autumn Trading Cup", slug: "autumn-trading-cup", status: "LIVE",
      startsAt: day(18), endsAt: new Date(NOW.getTime() + 12 * 86_400_000),
      prizePoolMinor: 5_000_000n, currency: "USD", scale: 2,
      scoringMethod: "RISK_ADJUSTED_RETURN", rulesUrl: "/app/competitions",
      prizes: { create: [
        { tier: 1, label: "First place", amountMinor: 2_000_000n, currency: "USD", description: "Plus a featured strategy listing." },
        { tier: 2, label: "Second place", amountMinor: 1_250_000n, currency: "USD" },
        { tier: 3, label: "Third place", amountMinor: 750_000n, currency: "USD" },
        { tier: 4, label: "Places 4-10", amountMinor: 100_000n, currency: "USD", description: "Each." },
      ] },
    },
  });
  // A concluded one, so the ENDED state is demonstrable rather than a countdown at zero.
  await db.competition.create({
    data: {
      name: "Midyear Challenge", slug: "midyear-challenge", status: "SETTLED",
      startsAt: day(150), endsAt: day(60), prizePoolMinor: 3_000_000n, currency: "USD", scale: 2,
      scoringMethod: "RETURN",
    },
  });

  const NAMES = ["K. Alvarez","M. Okonkwo","S. Bergström","R. Iyer","T. Nakamura","L. Dubois","A. Haddad","P. Novak","J. Whitfield"];
  const entrants = [];
  for (const [i, n] of NAMES.entries()) {
    const u = await db.user.create({
      data: { email: `entrant-${i}@northwind.test`, passwordHash, status: "ACTIVE",
              profile: { create: { givenName: n.split(" ")[1], familyName: n.split(" ")[0], displayName: n } },
              roles: { create: { roleId: clientRole.id } } },
    });
    const a = await db.tradingAccount.create({
      data: { userId: u.id, number: `8${String(200000 + i)}`, nickname: "Competition",
              kind: "LIVE", status: "ACTIVE", currency: "USD", scale: 2, leverage: 200,
              platformId: mt5.id, groupId: group.id, balanceMinor: 0n },
    });
    entrants.push({ competitionId: live.id, userId: u.id, accountId: a.id,
      rank: i + 1, scoreBps: 4_800 - i * 380, pnlMinor: BigInt((48_000 - i * 4_100) * 100),
      volumeMinor: BigInt((900 - i * 60) * 100), currency: "USD", scale: 2,
      tradeCount: 240 - i * 14, joinedAt: day(17) });
  }
  // Tobias sits mid-table so "highlight the current user" is visible.
  entrants.splice(4, 0, { competitionId: live.id, userId: tobias.id, accountId: core.id,
    rank: 5, scoreBps: 3_100, pnlMinor: 2_940_000n, volumeMinor: 68_000n,
    currency: "USD", scale: 2, tradeCount: 186, joinedAt: day(16) });
  // Rank follows the score, not array position. Tobias is spliced in at a fixed
  // index, so assigning rank from position produced a leaderboard whose rank
  // column contradicted the score column it claims to rank.
  entrants.sort((a, b) => b.scoreBps - a.scoreBps);
  entrants.forEach((e, i) => { e.rank = i + 1; });
  await db.competitionParticipant.createMany({ data: entrants });

  // ── downloads ───────────────────────────────────────────────────────────
  for (const [slug, name, kind, version, notes, size] of [
    ["mobile", "Northwind Mobile", "WEB", "3.8.7", "Watchlist sync, faster charts, and a redesigned order ticket.", 78_400_000],
    ["desktop", "Northwind Desktop", "DESKTOP", "2.4.1", "Multi-monitor layouts and a new depth-of-market panel.", 142_000_000],
    ["mt4", "MetaTrader 4", "MT4", "4.0.1420", "Latest stable build for the Northwind-Live server.", 41_200_000],
    ["mt5", "MetaTrader 5", "MT5", "5.0.4620", "Latest stable build. Required for hedging accounts.", 96_800_000],
  ] as const) {
    const d = await db.download.create({ data: { slug, name, platformKind: kind as never } });
    await db.downloadRelease.createMany({
      data: [
        { downloadId: d.id, version, releaseNotes: notes, fileKey: `downloads/${slug}/${version}`,
          sizeBytes: BigInt(size), checksum: `sha256-demo-${slug}`, releasedAt: day(9), isCurrent: true },
        { downloadId: d.id, version: `${version.split(".").slice(0, -1).join(".")}.0`,
          releaseNotes: "Previous stable release.", fileKey: `downloads/${slug}/prev`,
          sizeBytes: BigInt(Math.round(size * 0.97)), checksum: `sha256-demo-${slug}-prev`,
          releasedAt: day(48), isCurrent: false },
      ],
    });
  }

  // ── support ─────────────────────────────────────────────────────────────
  const ticket = await db.supportTicket.create({
    data: {
      userId: tobias.id, reference: "SUP-104822", subject: "Withdrawal still showing as processing",
      category: "Funding", priority: "HIGH", status: "IN_PROGRESS",
      messages: { create: [
        { body: "My USDT withdrawal from Tuesday still shows as processing. Can you check?", isStaff: false, authorUserId: tobias.id },
        { body: "Thanks for flagging. The transaction is queued behind a network congestion backlog. I have escalated it and will update you within the hour.", isStaff: true },
      ] },
    },
  });
  await db.supportTicket.create({
    data: {
      userId: tobias.id, reference: "SUP-103977", subject: "How is swap calculated on XAUUSD?",
      category: "Trading", priority: "LOW", status: "RESOLVED", closedAt: day(21),
      messages: { create: [
        { body: "Could you explain how the overnight swap on gold is worked out?", isStaff: false, authorUserId: tobias.id },
        { body: "Swap is charged per lot held past 22:00 UTC, at the rate shown in the contract specification. Triple swap applies on Wednesdays.", isStaff: true },
      ] },
    },
  });

  // A withdrawal awaiting approval, deliberately above the four-eyes threshold.
  const wTx = await db.transaction.create({
    data: { userId: tobias.id, reference: "TXN-5042100-W1", kind: "WITHDRAWAL", status: "PENDING" },
  });
  await db.withdrawal.create({
    data: {
      userId: tobias.id, accountId: core.id, transactionId: wTx.id,
      asset: "USDT", network: "TRC20", destinationAddress: "TDEMOe058a87f7854017b17e5c3a168d02",
      amountMinor: 2_500_000n, currency: "USD", scale: 2, feeMinor: 100n,
      requiredConfirmations: 20, status: "PENDING", securityConfirmedAt: day(1),
    },
  });
  // And a small one that only needs a single approval.
  const wTx2 = await db.transaction.create({
    data: { userId: tobias.id, reference: "TXN-5042101-W2", kind: "WITHDRAWAL", status: "PENDING" },
  });
  await db.withdrawal.create({
    data: {
      userId: tobias.id, accountId: swing.id, transactionId: wTx2.id,
      asset: "USDC", network: "ARBITRUM", destinationAddress: "0xDEMO0faf91b9495cc7ceb240e22587271931c1d4",
      amountMinor: 45_000n, currency: "USD", scale: 2, feeMinor: 50n,
      requiredConfirmations: 20, status: "PENDING", securityConfirmedAt: day(1),
    },
  });

  // ── analytics: metric definitions and the charts built from them ────────
  // Every sourceKey here exists in the whitelist in lib/analytics/sources.ts.
  const metricSpecs = [
    ["deposits.daily",      "Deposits",              "INTERNAL",      "internal.deposits.daily",          "MONEY_MINOR", 300],
    ["withdrawals.daily",   "Withdrawals",           "INTERNAL",      "internal.withdrawals.daily",       "MONEY_MINOR", 300],
    ["registrations.daily", "Registrations",         "INTERNAL",      "internal.registrations.daily",     "COUNT",       600],
    ["orders.daily",        "Orders placed",         "INTERNAL",      "internal.orders.daily",            "COUNT",       300],
    ["equity.total",        "Total client equity",   "INTERNAL",      "internal.equity.total",            "MONEY_MINOR", 120],
    ["kyc.completion",      "Verification rate",     "INTERNAL",      "internal.kyc.completion",          "PERCENT_BPS", 600],
    ["exposure.by_class",   "Exposure by asset class","INTERNAL",     "internal.exposure.by_asset_class", "MONEY_MINOR", 120],
    ["payouts.pending",     "Payouts awaiting approval","INTERNAL",   "internal.withdrawals.pending",     "COUNT",        60],
    ["market.eurusd",       "EURUSD close",          "MARKET_FEED",   "market.eurusd.close",              "RATIO",       300],
    ["market.xauusd",       "Gold close",            "MARKET_FEED",   "market.xauusd.close",              "RATIO",       300],
    ["market.spreads",      "Spread on majors",      "MARKET_FEED",   "market.spread.majors",             "COUNT",        60],
    ["research.directions", "Ideas by direction",    "RESEARCH_FEED", "research.ideas.by_direction",      "COUNT",       900],
  ] as const;

  for (const [key, label, source, sourceKey, unit, refresh] of metricSpecs) {
    await db.metricDefinition.create({
      data: {
        key, label, source: source as never, sourceKey, unit: unit as never,
        currency: unit === "MONEY_MINOR" ? "USD" : null,
        scale: unit === "MONEY_MINOR" ? 2 : unit === "PERCENT_BPS" ? 4 : 0,
        refreshSeconds: refresh, isActive: true,
      },
    });
  }
  const metricByKey = Object.fromEntries(
    (await db.metricDefinition.findMany({ select: { id: true, key: true } })).map((m) => [m.key, m.id]),
  );

  const chartSpecs = [
    { key: "admin.funding-flow", title: "Funding flow", subtitle: "Deposits against withdrawals, by day",
      kind: "AREA", surface: "ADMIN_OVERVIEW", ordinal: 0, span: 2, windowDays: 90,
      series: [["deposits.daily", "Deposits", 2], ["withdrawals.daily", "Withdrawals", 5]] },
    { key: "admin.registrations", title: "Registrations", subtitle: "New clients per day",
      kind: "BAR", surface: "ADMIN_OVERVIEW", ordinal: 1, span: 2, windowDays: 30,
      series: [["registrations.daily", "Registrations", 4]] },
    { key: "admin.equity", title: "Total client equity", subtitle: "Balance plus floating P&L",
      kind: "STAT", surface: "ADMIN_OVERVIEW", ordinal: 2, span: 1, windowDays: 1,
      series: [["equity.total", "Equity", 1]] },
    { key: "admin.payouts", title: "Payouts awaiting approval", subtitle: null,
      kind: "STAT", surface: "ADMIN_OVERVIEW", ordinal: 3, span: 1, windowDays: 1,
      thresholds: { warn: 3, critical: 8 },
      series: [["payouts.pending", "Pending", 3]] },
    { key: "admin.exposure", title: "Exposure by asset class", subtitle: "Share of used margin",
      kind: "DONUT", surface: "ADMIN_TRADING", ordinal: 0, span: 2, windowDays: 1,
      series: [["exposure.by_class", "Margin", 1]] },
    { key: "admin.orders", title: "Orders placed", subtitle: "Per day across all clients",
      kind: "BAR", surface: "ADMIN_TRADING", ordinal: 1, span: 2, windowDays: 30,
      series: [["orders.daily", "Orders", 3]] },
    { key: "admin.spreads", title: "Spread on majors", subtitle: "Live from the market feed, in points",
      kind: "BAR", surface: "ADMIN_TRADING", ordinal: 2, span: 2, windowDays: 1,
      series: [["market.spreads", "Spread", 2]] },
    { key: "client.eurusd", title: "EURUSD", subtitle: "Daily close",
      kind: "LINE", surface: "CLIENT_DASHBOARD", ordinal: 0, span: 2, windowDays: 30,
      series: [["market.eurusd", "EURUSD", 4]] },
  ] as const;

  for (const c of chartSpecs) {
    await db.chartDefinition.create({
      data: {
        key: c.key, title: c.title, subtitle: c.subtitle ?? null,
        kind: c.kind as never, surface: c.surface as never,
        ordinal: c.ordinal, span: c.span, windowDays: c.windowDays,
        thresholds: ("thresholds" in c ? c.thresholds : undefined) as never,
        series: {
          create: c.series.map(([metricKey, label, colorSlot], i) => ({
            metricId: metricByKey[metricKey], label, colorSlot, ordinal: i,
          })),
        },
      },
    });
  }

  await db.notification.createMany({
    data: [
      // Every channel represented, and a mix of read and unread, so the tray and
      // its filters are demonstrable rather than theoretical.
      { userId: tobias.id, channel: "TRADING", title: "XAUUSD position opened", body: "1.20 lots at 2,418.00 on Core.", actionUrl: "/app/reports/positions", createdAt: day(0) },
      { userId: tobias.id, channel: "TRADING", title: "EURUSD order filled", body: "2.00 lots sold at 1.08430.", actionUrl: "/app/reports/orders", createdAt: day(1) },
      { userId: tobias.id, channel: "FUNDING", title: "Deposit settled", body: "25,000.00 USD credited to Core after 20 confirmations.", actionUrl: "/app/funding/history", createdAt: day(2) },
      { userId: tobias.id, channel: "FUNDING", title: "Withdrawal under review", body: "Your 25,000.00 USD withdrawal needs a second approval before release.", actionUrl: "/app/funding/history", createdAt: day(1) },
      { userId: tobias.id, channel: "SECURITY", title: "New sign-in", body: "Chrome on Linux signed in from a new device.", actionUrl: "/app/security", createdAt: day(3) },
      { userId: tobias.id, channel: "SECURITY", title: "Two-factor still not set up", body: "Without it, a stolen password is enough to reach your funds.", actionUrl: "/app/security", createdAt: day(6) },
      { userId: tobias.id, channel: "PROMOTION", title: "Autumn deposit match is live", body: "Deposit 5,000 USD or more for a 20% credit, up to 2,000 USD.", actionUrl: "/app/promotions", createdAt: day(4), readAt: day(3) },
      { userId: tobias.id, channel: "COMPETITION", title: "You are 5th in the Autumn Trading Cup", body: "12 days left. Ranked on risk-adjusted return.", actionUrl: "/app/competitions", createdAt: day(1) },
      { userId: tobias.id, channel: "REWARD", title: "8,450 points earned", body: "Credited for trading volume this month.", actionUrl: "/app/rewards", createdAt: day(5), readAt: day(4) },
      { userId: tobias.id, channel: "REWARD", title: "Spread rebate redeemed", body: "2,000 points spent. Active for 30 days.", actionUrl: "/app/rewards", createdAt: day(12), readAt: day(12) },
      { userId: tobias.id, channel: "SYSTEM", title: "Platform update 3.8.7", body: "Faster charts and a redesigned order ticket.", actionUrl: "/app/downloads", createdAt: day(9), readAt: day(8) },
      { userId: mira.id, channel: "SYSTEM", title: "Verification approved", body: "All platform features are unlocked.", actionUrl: "/app/verify", createdAt: day(3) },
      { userId: mira.id, channel: "REWARD", title: "4,820 welcome points", body: "Credited to your rewards balance.", actionUrl: "/app/rewards", createdAt: day(3) },
    ],
  });

  const counts = {
    users: await db.user.count(),
    accounts: await db.tradingAccount.count(),
    ledgerEntries: await db.ledgerEntry.count(),
    kycSteps: await db.kycStep.count(),
    positions: await db.position.count(),
    orders: await db.order.count(),
    leverageRequests: await db.leverageRequest.count(),
    integrations: await db.thirdPartyIntegration.count(),
    consents: await db.thirdPartyConsent.count(),
    copyProviders: await db.copyProvider.count(),
    performanceRows: await db.providerPerformance.count(),
    following: await db.copyFollower.count(),
    rewards: await db.reward.count(),
    promotions: await db.promotion.count(),
    competitionEntrants: await db.competitionParticipant.count(),
    downloads: await db.downloadRelease.count(),
    tickets: await db.supportTicket.count(),
    permissions: await db.permission.count(),
    staff: await db.adminUser.count(),
    pendingWithdrawals: await db.withdrawal.count({ where: { status: "PENDING" } }),
    metrics: await db.metricDefinition.count(),
    charts: await db.chartDefinition.count(),
  };
  console.log("Seeded:", counts);
  console.log(`\nSign in with any of:\n  new@northwind.test\n  verified@northwind.test\n  trader@northwind.test\nPassword: ${DEMO_PASSWORD}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => db.$disconnect());
