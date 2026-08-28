import type { NextConfig } from "next";

/**
 * Server Actions carry a CSRF check: the request Origin must match the Host.
 * Behind a tunnel the Host is the tunnel's domain, so sign-in would be rejected
 * without an explicit allowance.
 *
 * A NAMED tunnel serves one stable hostname, so name it — `TUNNEL_HOSTNAME`
 * allows exactly that host and nothing else.
 *
 * `ALLOW_TUNNEL_ORIGIN=1` is the looser quick-tunnel escape hatch: it trusts a
 * whole wildcard of shared, publicly-issued subdomains. Fine for a throwaway
 * demo link, wrong for anything that stays up.
 */
const named = process.env.TUNNEL_HOSTNAME?.trim();

const allowedOrigins = [
  ...(named ? [named] : []),
  ...(process.env.ALLOW_TUNNEL_ORIGIN === "1"
    ? ["*.trycloudflare.com", "*.ngrok-free.app", "*.ngrok.io"]
    : []),
];

const nextConfig: NextConfig = {
  experimental: {
    serverActions: { allowedOrigins },
  },
};

export default nextConfig;
