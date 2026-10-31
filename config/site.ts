import { BRAND } from "./brand";

/**
 * Public-site configuration.
 *
 * NOTHING here claims a licence, a regulator, a registration number or a
 * guaranteed outcome. A prototype that fabricates regulatory standing is worse
 * than one that says plainly what it is.
 */
export const SITE = {
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://northwind.example",
  name: BRAND.name,
  tagline: "Markets, without the theatre",
  description:
    "A trading platform built around what actually helps you decide: real costs stated up front, risk shown beside return, and tools that behave the same on every screen.",
  /** Shown in the footer of every public page, and never softened. */
  riskWarning:
    "Trading leveraged products carries a high level of risk and can result in losses that exceed your deposit. It is not suitable for everyone. Make sure you understand the risks and seek independent advice if necessary.",
  disclosure:
    "Northwind Markets is not authorised by any financial regulator, does not accept deposits and does not hold client funds. Prices are indicative and not executable; account figures are illustrative.",
} as const;

export const NAV = [
  { label: "Markets", href: "/markets" },
  { label: "Platforms", href: "/platforms" },
  { label: "Accounts", href: "/accounts" },
  { label: "Pricing", href: "/pricing" },
  { label: "Education", href: "/education" },
  { label: "About", href: "/about" },
] as const;

export const FOOTER = [
  {
    heading: "Product",
    links: [
      { label: "Markets", href: "/markets" },
      { label: "Platforms", href: "/platforms" },
      { label: "Account types", href: "/accounts" },
      { label: "Pricing", href: "/pricing" },
    ],
  },
  {
    heading: "Learn",
    links: [
      { label: "Education", href: "/education" },
      { label: "Frequently asked questions", href: "/faq" },
      { label: "Contact", href: "/contact" },
      { label: "About us", href: "/about" },
    ],
  },
  {
    heading: "Legal",
    links: [
      { label: "Risk disclosure", href: "/legal/risk-disclosure" },
      { label: "Terms of service", href: "/legal/terms" },
      { label: "Privacy notice", href: "/legal/privacy" },
      { label: "All documents", href: "/legal" },
    ],
  },
] as const;
