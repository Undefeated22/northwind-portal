"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { requireUser, requireSession } from "@/lib/auth/dal";
import { STEP_SCHEMAS, STEPS, type StepKey } from "@/lib/kyc/schema";

/**
 * KYC persistence.
 *
 * The draft previously lived in localStorage, which meant it did not survive a
 * device change, could not be reviewed by compliance, and — worse — submitting
 * moved nothing: the case stayed IN_PROGRESS forever. Each step now writes its
 * own `KycStep.payload` and `status`, which is exactly what the step state
 * machine in the schema exists for.
 */

export type SaveResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

const isStepKey = (v: string): v is StepKey => v in STEP_SCHEMAS;

async function currentCase(userId: string) {
  return db.kycCase.findFirst({
    where: { userId },
    orderBy: { cycle: "desc" },
    select: { id: true, status: true },
  });
}

/** Terminal states must not accept further edits. */
const EDITABLE = new Set(["NOT_STARTED", "IN_PROGRESS", "ACTION_REQUIRED"]);

export async function saveKycStep(stepKey: string, values: unknown): Promise<SaveResult> {
  const { userId } = await requireSession();

  if (!isStepKey(stepKey)) return { ok: false, error: "Unknown step." };

  // Validate on the SERVER against the same schema the form used. A client that
  // posts straight to the action gets the same rules.
  const parsed = STEP_SCHEMAS[stepKey].safeParse(values);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] = issue.message;
    return { ok: false, error: "Some answers need attention.", fieldErrors };
  }

  const kycCase = await currentCase(userId);
  if (!kycCase) return { ok: false, error: "No verification case is open." };
  if (!EDITABLE.has(kycCase.status)) {
    return { ok: false, error: "This case has already been submitted and cannot be edited." };
  }

  const ordinal = STEPS.findIndex((s) => s.key === stepKey);
  const h = await headers();

  await db.$transaction(async (tx) => {
    await tx.kycStep.upsert({
      where: { caseId_key: { caseId: kycCase.id, key: stepKey } },
      create: {
        caseId: kycCase.id,
        key: stepKey,
        ordinal,
        label: STEPS[ordinal].label,
        status: "COMPLETE",
        payload: parsed.data,
        completedAt: new Date(),
      },
      update: { status: "COMPLETE", payload: parsed.data, completedAt: new Date() },
    });

    // Any later step that was CURRENT stays CURRENT; the first incomplete one
    // becomes CURRENT so "resume" has somewhere to land.
    const steps = await tx.kycStep.findMany({
      where: { caseId: kycCase.id },
      orderBy: { ordinal: "asc" },
      select: { id: true, status: true },
    });
    const nextIncomplete = steps.find((s) => s.status !== "COMPLETE");
    if (nextIncomplete) {
      await tx.kycStep.update({ where: { id: nextIncomplete.id }, data: { status: "CURRENT" } });
    }

    if (kycCase.status === "NOT_STARTED") {
      await tx.kycCase.update({ where: { id: kycCase.id }, data: { status: "IN_PROGRESS" } });
    }

    // Written in the SAME transaction as the change, per the schema's contract.
    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "kyc.step.saved",
        entityType: "KycStep",
        entityId: `${kycCase.id}:${stepKey}`,
        ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      },
    });
  });

  revalidatePath("/app/verify");
  revalidatePath("/app");
  return { ok: true };
}

export async function submitKycCase(): Promise<SaveResult> {
  const user = await requireUser();
  const kycCase = await db.kycCase.findFirst({
    where: { userId: user.id },
    orderBy: { cycle: "desc" },
    select: { id: true, status: true, steps: { select: { key: true, status: true, payload: true } } },
  });

  if (!kycCase) return { ok: false, error: "No verification case is open." };
  if (!EDITABLE.has(kycCase.status)) {
    return { ok: false, error: "This case has already been submitted." };
  }

  // Every required step must actually be complete — the client's own view of
  // completeness is not the authority here.
  const complete = new Set(kycCase.steps.filter((s) => s.status === "COMPLETE").map((s) => s.key));
  const missing = STEPS.filter((s) => !complete.has(s.key));
  if (missing.length) {
    return { ok: false, error: `Still to do: ${missing.map((s) => s.label).join(", ")}.` };
  }

  const h = await headers();
  await db.$transaction(async (tx) => {
    await tx.kycCase.update({
      where: { id: kycCase.id },
      data: {
            status: "IN_REVIEW",
            submittedAt: new Date(),
            // The applicant answers this in the financial step, where it lands
            // in KycStep.payload as a string. KycCase.isPep — the field the
            // reviewer's PEP badge actually reads — was never written, so a
            // self-declared PEP arrived on the queue with no flag at all: the
            // row asserted a screening outcome nobody had computed.
            isPep:
              (kycCase.steps.find((x) => x.key === "financial")?.payload as { isPep?: string } | null)
                ?.isPep === "yes",
          },
    });
    await tx.notification.create({
      data: {
        userId: user.id,
        channel: "SYSTEM",
        title: "Verification submitted",
        body: "We are reviewing your documents. Most reviews finish within one business day.",
        actionUrl: "/app/verify",
      },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "kyc.case.submitted",
        entityType: "KycCase",
        entityId: kycCase.id,
        ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      },
    });
  });

  revalidatePath("/app/verify");
  revalidatePath("/app");
  return { ok: true };
}
