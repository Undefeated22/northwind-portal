import type { NextConfig } from "next";

/**
 * Server Actions carry a CSRF check: the request Origin must match the Host.
 * Behind a tunnel the Host is the tunnel's domain, so sign-in would be rejected
 * without this. It is gated on an explicit env var so the allowance exists only
 * while a demo tunnel is running, and never in a normal deployment.
 */
const tunnelOrigins = process.env.ALLOW_TUNNEL_ORIGIN === "1"
  ? ["*.trycloudflare.com", "*.ngrok-free.app", "*.ngrok.io"]
  : [];

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      allowedOrigins: tunnelOrigins,
    },
  },
};

export default nextConfig;
