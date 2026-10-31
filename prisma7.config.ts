import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  // A folder, not a single file — the schema is split by domain so it stays
  // readable at ~50 models. See prisma/schema/*.prisma
  schema: "prisma/schema",
  migrations: { path: "prisma/migrations" },
  // Migrations take an advisory lock, which a transaction-mode pooler (Neon's
  // pooled host) does not hold across statements. The CLI prefers the direct
  // connection when the host provides one; the app keeps the pooled URL.
  datasource: { url: process.env["DATABASE_URL_UNPOOLED"] ?? process.env["DATABASE_URL"] },
});
