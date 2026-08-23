/**
 * Reads the waitlist. There is no screen for this on purpose — a page that
 * shows you a number you cannot act on is a page that trains you to refresh it.
 *
 *   pnpm waitlist
 */

import "dotenv/config";
import { db } from "@/lib/db";
import { countWaitlist } from "@/lib/services";

async function main()
{
  const total = await countWaitlist();
  const rows = await db.waitlistSignup.findMany({ orderBy: { createdAt: "asc" } });

  console.log(`${total} on the list\n`);
  for (const row of rows) {
    console.log(`${row.createdAt.toISOString().slice(0, 10)}  ${row.email}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
