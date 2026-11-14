import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Prisma 7 keeps the connection URL here rather than in schema.prisma.
 *
 * `db:diff` compares this datasource with the schema. V2 removes pg_trgm and
 * its unmodelled index, so the old permanent drift is gone. Use reviewed SQL
 * migrations and migrate deploy; migrate dev can still offer a destructive reset.
 *
 * `DIRECT_URL` exists for Neon. The app runs through Neon's connection pooler,
 * which is right for serverless and wrong for migrations: the pooler is in
 * transaction mode, and advisory locks and prepared statements do not survive
 * it. Migrations take the unpooled endpoint. It is deliberately not in the
 * local .env — set it and `pnpm db:deploy` would quietly target production.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
});
