"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";

const schema = z.object({
  kind: z.enum(["LIVE", "DEMO"]),
  accountType: z.enum(["standard", "raw"]),
  // USD only, deliberately. FxRate holds no rates, so a EUR account would be
  // added to USD accounts at an implied 1:1 in every total on the dashboard,
  // the admin overview and the withdrawal screen. Offering a currency the system
  // cannot convert is worse than offering one currency.
  currency: z.enum(["USD"]),
  leverage: z.coerce.number().int().refine((v) => [50, 100, 200, 400, 500].includes(v), "Unsupported leverage"),
  nickname: z.string().min(1, "Give the account a name").max(40),
});

export type OpenState = { error?: string; fieldErrors?: Record<string, string> };

export async function openAccount(_prev: OpenState, formData: FormData): Promise<OpenState> {
  const user = await requireUser();
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] = i.message;
    return { fieldErrors };
  }
  const input = parsed.data;

  // A LIVE account is gated on verification; a DEMO account is not. This is the
  // same guard the funding pages use, applied where the risk actually starts.
  if (input.kind === "LIVE" && user.kycStatus !== "approved") {
    return { error: "Live accounts need verification first. You can open a demo account now." };
  }
  // Higher leverage is a risk decision, so it is capped until verification.
  if (input.kind === "LIVE" && input.leverage > 200 && user.kycStatus !== "approved") {
    return { error: "Leverage above 1:200 requires a completed suitability assessment." };
  }

  const platform = await db.tradingPlatform.findFirstOrThrow({
    where: { kind: input.kind === "DEMO" ? "MT4" : "MT5", isActive: true },
    select: { id: true },
  });

  // Sequential, human-readable, and unique — derived from the current maximum
  // rather than a random number that could collide.
  const last = await db.tradingAccount.findFirst({
    where: { number: { startsWith: "50" } },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  const number = String(Number(last?.number ?? "5042199") + 1);

  const h = await headers();
  const account = await db.$transaction(async (tx) => {
    const created = await tx.tradingAccount.create({
      data: {
        userId: user.id,
        number,
        nickname: input.nickname,
        kind: input.kind,
        status: "ACTIVE",
        currency: input.currency,
        scale: 2,
        leverage: input.leverage,
        platformId: platform.id,
        balanceMinor: 0n,
      },
      select: { id: true, number: true },
    });

    // A demo account is funded with simulated capital, through the ledger so the
    // balance is still derived rather than set.
    if (input.kind === "DEMO") {
      const txn = await tx.transaction.create({
        data: { userId: user.id, reference: `TXN-${created.number}-1`, kind: "CREDIT", status: "COMPLETED" },
      });
      await tx.ledgerEntry.create({
        data: {
          accountId: created.id, amountMinor: 1_000_000n, currency: input.currency, scale: 2,
          kind: "CREDIT", transactionId: txn.id,
        },
      });
      await tx.tradingAccount.update({ where: { id: created.id }, data: { balanceMinor: 1_000_000n } });
    }

    await tx.notification.create({
      data: {
        userId: user.id, channel: "SYSTEM",
        title: `${input.kind === "DEMO" ? "Demo" : "Live"} account opened`,
        body: `${input.nickname} · #${created.number} is ready.`,
        actionUrl: `/app/accounts/${created.id}`,
      },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: user.id, action: "account.opened",
        entityType: "TradingAccount", entityId: created.id,
        ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      },
    });
    return created;
  });

  revalidatePath("/app/accounts");
  revalidatePath("/app");
  redirect(`/app/accounts/${account.id}`);
}
