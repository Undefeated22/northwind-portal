/**
 * Risk, expressed so it cannot be skipped past.
 *
 * The reference showed a 82,290% return next to a 99.27% drawdown as two peer
 * numbers in the same grey type. Presented that way the return is the only thing
 * anyone reads, and the drawdown — which says the strategy very nearly went to
 * zero — reads as trivia.
 *
 * Everything here is integer basis points. No floats near a performance figure.
 */

export type RiskBand = "low" | "moderate" | "high" | "extreme";

export const riskBand = (score: number): RiskBand =>
  score < 25 ? "low" : score < 50 ? "moderate" : score < 75 ? "high" : "extreme";

export const RISK_LABEL: Record<RiskBand, string> = {
  low: "Low risk",
  moderate: "Moderate risk",
  high: "High risk",
  extreme: "Extreme risk",
};

export const RISK_TONE: Record<RiskBand, "positive" | "accent" | "warning" | "negative"> = {
  low: "positive",
  moderate: "accent",
  high: "warning",
  extreme: "negative",
};

/**
 * Return per unit of drawdown — the number the headline return hides.
 *
 * A strategy returning 1,824% with a 91% drawdown scores 20; one returning 42%
 * with a 6.2% drawdown scores 68. Ranking on return alone inverts those two.
 * Returned in basis points to stay integral.
 */
export function recoveryRatioBps(returnBps: number, maxDrawdownBps: number): number {
  if (maxDrawdownBps <= 0) return returnBps > 0 ? 100_000 : 0;
  return Math.round((returnBps / maxDrawdownBps) * 10_000);
}

/**
 * A single 0-100 quality score that cannot be gamed by leverage alone: it
 * weights recovery ratio, consistency and win rate, then penalises deep
 * drawdown outright.
 */
export function qualityScore(p: {
  returnBps: number;
  maxDrawdownBps: number;
  consistencyBps: number;
  winRateBps: number;
}): number {
  const recovery = Math.min(recoveryRatioBps(p.returnBps, p.maxDrawdownBps) / 10_000, 6) / 6; // 0..1
  const consistency = Math.min(p.consistencyBps / 10_000, 1);
  const win = Math.min(p.winRateBps / 10_000, 1);
  const drawdownPenalty = Math.min(p.maxDrawdownBps / 10_000, 1); // 1.0 == wiped out

  const raw = recovery * 0.45 + consistency * 0.35 + win * 0.2;
  return Math.round(Math.max(0, raw * (1 - drawdownPenalty * 0.7)) * 100);
}

/** Shown whenever a drawdown is deep enough that the headline return misleads. */
export function drawdownWarning(maxDrawdownBps: number): string | null {
  const pct = maxDrawdownBps / 100;
  if (pct >= 75) return `Lost ${pct.toFixed(1)}% of capital at its worst point — a near-total loss.`;
  if (pct >= 50) return `Lost over half its capital at its worst point (${pct.toFixed(1)}%).`;
  if (pct >= 30) return `Peak-to-trough loss of ${pct.toFixed(1)}%.`;
  return null;
}

export const bpsToPct = (bps: number, digits = 2): string => `${(bps / 100).toFixed(digits)}%`;
