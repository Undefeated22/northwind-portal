import type { PlatformTool } from "@/lib/providers/trading-platform";

/**
 * Which tools an account may open.
 *
 * Kept out of the "server-only" module so the rule can be exercised by a check:
 * a demo account silently gaining the live desk is the kind of thing that
 * typechecks perfectly.
 */
export function entitlementsFor(kind: string): readonly PlatformTool[] {
  return kind === "DEMO"
    ? (["web-trader"] as const)
    : (["web-trader", "trading-central", "hubx", "acuity"] as const);
}
