/**
 * Legal documents.
 *
 * These are written for a PROTOTYPE and say so. They deliberately do not
 * imitate a real brokerage's terms: a convincing-looking agreement that names no
 * real entity, regulator or jurisdiction is worse than no agreement, because it
 * invites a reader to believe protections exist that do not.
 *
 * Real documents must be drafted by a qualified lawyer for the actual operating
 * entity and its licence. Nothing here is a substitute for that.
 */

export type LegalDoc = {
  title: string;
  summary: string;
  version: string;
  effective: string;
  sections: { heading: string; paragraphs: string[] }[];
};

export const LEGAL_DOCS = {
  "risk-disclosure": {
    title: "Risk disclosure",
    summary: "What can go wrong when trading leveraged products, stated without softening.",
    version: "2026.08",
    effective: "28 August 2026",
    sections: [
      {
        heading: "This is a prototype",
        paragraphs: [
          "This site is a design prototype. It is not a live brokerage, holds no client money, executes no orders, and is not authorised or regulated by any financial authority. Every price, balance, position and performance figure shown is generated for demonstration.",
          "Nothing here constitutes an offer, a solicitation, financial advice, or a recommendation to trade.",
        ],
      },
      {
        heading: "Losses can exceed your deposit",
        paragraphs: [
          "Leveraged products let you control a position far larger than the money backing it. That multiplies gains and losses equally. A position can lose more than the margin behind it, and in a fast-moving or gapping market an automatic stop-out may execute at a materially worse price than intended.",
          "You should never trade with money you cannot afford to lose entirely.",
        ],
      },
      {
        heading: "The arithmetic of leverage",
        paragraphs: [
          "At 1:200, a 0.50% move against a fully-margined position removes the entire margin behind it. At 1:500, that distance is 0.20%. Increasing leverage does not increase expected return; it reduces the adverse move required to close you out.",
          "Recovery is not symmetric. A 50% loss requires a 100% gain to return to where you started. A 90% loss requires 900%.",
        ],
      },
      {
        heading: "Most retail accounts lose money",
        paragraphs: [
          "Across the industry, the majority of retail investor accounts trading leveraged products lose money. This is a structural characteristic of the product, not a reflection on any particular platform or interface.",
          "Better tooling can help you understand a decision. It cannot change the distribution of outcomes.",
        ],
      },
      {
        heading: "Past performance",
        paragraphs: [
          "Any historical return shown on this site — including strategy performance in the copy-trading marketplace — is simulated and does not predict future results. A strategy's worst historical drawdown is shown alongside its return precisely because the return alone is misleading.",
          "Copying a strategy exposes your own capital to that strategy's losses as well as its gains.",
        ],
      },
      {
        heading: "Other risks",
        paragraphs: [
          "Market risk, liquidity risk, counterparty risk, technology and connectivity failure, and the risk of loss or theft of the crypto assets used to fund an account all apply. Blockchain transactions are irreversible: an asset sent on the wrong network cannot be recovered.",
          "If any of this is unclear, seek independent advice from someone qualified to give it before trading.",
        ],
      },
    ],
  },

  terms: {
    title: "Terms of service",
    summary: "The basis on which this prototype is made available.",
    version: "2026.08",
    effective: "28 August 2026",
    sections: [
      {
        heading: "What you are agreeing to",
        paragraphs: [
          "These terms cover access to a demonstration website and application. They are not a client agreement, a brokerage contract, or a custody arrangement, because no such relationship is being offered.",
          "A production deployment would require a client agreement drafted for the operating entity, its licence and its jurisdiction. This document does not attempt to stand in for one.",
        ],
      },
      {
        heading: "No service, no funds, no execution",
        paragraphs: [
          "No real money is accepted, held, transmitted or returned. Deposit addresses shown in the application are placeholders and are not monitored. No order placed here reaches a venue.",
          "Accounts, balances, positions and transactions exist only within the prototype's own database.",
        ],
      },
      {
        heading: "Availability",
        paragraphs: [
          "The prototype is provided as-is and as-available, without warranty of any kind. It may change, break or be withdrawn without notice, and data within it may be reset at any time.",
        ],
      },
      {
        heading: "Acceptable use",
        paragraphs: [
          "Do not use this prototype to represent a real financial service to anyone, to collect personal information from third parties, or in any way that implies regulatory authorisation that does not exist.",
        ],
      },
      {
        heading: "Placeholder identity",
        paragraphs: [
          "The brand shown throughout is a deliberate placeholder and does not refer to any real company. Any resemblance to an existing firm is unintended.",
        ],
      },
    ],
  },

  privacy: {
    title: "Privacy notice",
    summary: "What this prototype stores, why, and what it deliberately does not collect.",
    version: "2026.08",
    effective: "28 August 2026",
    sections: [
      {
        heading: "What is stored",
        paragraphs: [
          "If you create an account in the prototype: your email address, a password hash, the name you enter, and whatever you type into the verification steps. Session records include an IP address and browser user-agent so that active sessions can be listed and revoked.",
          "Passwords are stored only as a salted scrypt hash. The plain password is never written to the database or to logs.",
        ],
      },
      {
        heading: "What is not collected",
        paragraphs: [
          "There is no analytics, no advertising, no third-party tracking and no cookie beyond the one that holds your session. The public site sets no cookie at all until you sign in.",
          "The contact page has no form, because a form here would gather personal details with nowhere legitimate to send them.",
        ],
      },
      {
        heading: "Do not enter real personal data",
        paragraphs: [
          "This is a demonstration environment with no compliance controls, no data-protection officer and no retention policy. Do not enter a real identity document, a real address, a real phone number, or any information you would not publish.",
          "Use the seeded demo accounts, or invented details, for anything you try here.",
        ],
      },
      {
        heading: "Third parties",
        paragraphs: [
          "Where the application shows an integration with an outside service, consent is recorded against a specific version of a disclosure, and nothing is sent to that service before consent is given. In this prototype those services are simulated and no data leaves the application.",
        ],
      },
      {
        heading: "Deletion",
        paragraphs: [
          "The prototype's database may be reset at any time without notice, which removes everything in it. There is no formal deletion request process because there is no production data to delete.",
        ],
      },
    ],
  },
} satisfies Record<string, LegalDoc>;

export type LegalSlug = keyof typeof LEGAL_DOCS;
