/**
 * The permission catalogue.
 *
 * "Admin controls everything" is a statement about REACH, not about bypassing
 * controls. Every back-office capability is a named permission granted to a
 * role, so a support agent can read a case without being able to release a
 * payout, and every use of one is audited.
 *
 * Stored as rows (Permission / RolePermission) rather than an enum, so a role
 * can be re-scoped without a migration.
 */
export const PERMISSIONS = {
  // read
  "users.read": "View client profiles and their accounts",
  "kyc.read": "View verification cases and documents",
  "funding.read": "View deposits, withdrawals and transfers",
  "trading.read": "View orders, positions and instruments",
  "support.read": "View support tickets",
  "content.read": "View rewards, promotions, competitions and downloads",
  "audit.read": "View the audit log",
  "analytics.read": "View back-office analytics",

  // write — each of these changes a client's position or money
  "users.suspend": "Suspend or reactivate a client account",
  "kyc.decide": "Approve, reject or request more information on a case",
  "withdrawals.approve": "Release a withdrawal to the network",
  "withdrawals.second_approve": "Provide the second approval above the four-eyes threshold",
  "accounts.leverage": "Decide leverage change requests",
  "points.adjust": "Credit or debit reward points",
  "content.write": "Create and edit rewards, promotions, competitions and downloads",
  "support.reply": "Reply to and close support tickets",
  "roles.manage": "Grant and revoke staff roles",
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;

/**
 * Role templates. COMPLIANCE decides verification but cannot touch money;
 * SUPPORT reads widely but changes little. Only ADMIN can grant roles — and
 * notably, no role can approve a withdrawal twice.
 */
export const ROLE_PERMISSIONS: Record<string, PermissionKey[]> = {
  CLIENT: [],
  SUPPORT: [
    "users.read", "kyc.read", "funding.read", "trading.read",
    "support.read", "support.reply", "content.read",
  ],
  COMPLIANCE: [
    "users.read", "kyc.read", "kyc.decide", "users.suspend",
    "funding.read", "trading.read", "audit.read", "analytics.read",
    "accounts.leverage", "support.read",
  ],
  ADMIN: Object.keys(PERMISSIONS) as PermissionKey[],
};

/** Above this, a payout needs a second, different approver. */
export const FOUR_EYES_THRESHOLD_MINOR = 1_000_000n; // 10,000.00 USD

export const ADMIN_ROLES = ["ADMIN", "COMPLIANCE", "SUPPORT"] as const;
