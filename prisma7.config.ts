import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  // A folder, not a single file — the schema is split by domain so it stays
  // readable at ~50 models. See prisma/schema/*.prisma
  schema: "prisma/schema",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env["DATABASE_URL"] },
});
