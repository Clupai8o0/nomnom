import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Prisma 7 keeps the connection URL here rather than in schema.prisma.
 *
 * `shadowDatabaseUrl` is what lets `prisma migrate diff --from-migrations`
 * work. We need that because the pg_trgm GIN index is hand-written SQL that
 * Prisma cannot model, so it reports permanent drift and `migrate dev` offers
 * only to wipe the database. Migrations are therefore written by diffing —
 * see the `db:diff` script.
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
