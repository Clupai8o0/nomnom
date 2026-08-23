import "dotenv/config";
import { randomBytes } from "node:crypto";
import { db } from "../lib/db";
import { createLocalAccountIssuer } from "@better-auth/core/db";
import { auth } from "../lib/auth";

/**
 * Creates the one account. Sign-up is disabled in lib/auth.ts, so this is the
 * only way in — by design, for a single-user app on the open internet.
 *
 * Set NOMNOM_PASSWORD to choose your own; otherwise one is generated and
 * printed once. Re-running is safe: an existing password is left alone.
 */
async function main()
{
  const email = process.env.NOMNOM_USER_EMAIL;
  if (!email) {
    throw new Error("NOMNOM_USER_EMAIL is not set");
  }

  const user = await db.user.upsert({
    where: { email },
    create: { email, emailVerified: true, name: "clupa" },
    update: {},
  });

  // Better Auth namespaces locally-issued credentials; sign-in matches on it.
  const issuer = createLocalAccountIssuer("credential");
  const existing = await db.account.findFirst({
    where: { userId: user.id, providerId: "credential", issuer },
  });

  if (existing?.password) {
    console.log(`account ready: ${user.email} (${user.id}) — password unchanged`);
  } else {
    const password = process.env.NOMNOM_PASSWORD ?? randomBytes(12).toString("base64url");
    const ctx = await auth.$context;
    const hash = await ctx.password.hash(password);
    await db.account.upsert({
      where: { id: existing?.id ?? "" },
      create: {
        userId: user.id,
        accountId: user.id,
        providerId: "credential",
        issuer,
        password: hash,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      update: { password: hash, updatedAt: new Date() },
    });
    console.log(`account ready: ${user.email} (${user.id})`);
    if (!process.env.NOMNOM_PASSWORD) {
      console.log(`password (shown once): ${password}`);
    }
  }

  console.log(`timezone ${user.timezone}, day rolls over at ${user.dayRolloverHour}:00`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
