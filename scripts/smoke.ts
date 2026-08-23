/**
 * End-to-end proof that the service layer works before either front door
 * exists: search, log, read the day, correct, delete. Writes to the dev
 * database and cleans up after itself.
 */
import "dotenv/config";
import { db } from "../lib/db";
import { actorForEmail } from "../lib/server/actor";
import { ItemSource, Unit } from "../lib/generated/prisma/enums";
import {
  correctEntry,
  deleteEntry,
  getDay,
  getMyUsuals,
  joinWaitlist,
  logMeal,
  searchFoods,
  setTargets,
  todayFor,
} from "../lib/services";

async function main()
{
  const actor = await actorForEmail();
  const today = todayFor(actor);
  console.log(`actor ${actor.userId} · ${actor.timezone} · today is ${today}\n`);

  await setTargets(actor, { energyKcal: 2100, protein: 160 });

  const [chicken] = await searchFoods(actor, { query: "chicken breast raw", limit: 1 });
  const [rice] = await searchFoods(actor, { query: "rice white cooked", limit: 1 });
  console.log("search:");
  console.log(`  ${chicken.name} — ${chicken.per100g.energyKcal} kcal/100 g`);
  console.log(`  ${rice.name} — ${rice.per100g.energyKcal} kcal/100 g`);
  console.log(`  rice portions: ${rice.portions.map((p) => `${p.label} = ${p.grams} g`).slice(0, 2).join(", ") || "none"}\n`);

  const logged = await logMeal(actor, {
    rawInput: "photo of chicken and rice, about 200g chicken and a cup of rice",
    photoNote: "grilled chicken breast, white rice, side of broccoli",
    confidenceHint: "MEDIUM",
    items: [
      { foodId: chicken.foodId, quantity: 200, unit: Unit.G, source: ItemSource.VISION },
      { foodId: rice.foodId, quantity: 1, unit: Unit.CUP, source: ItemSource.VISION },
    ],
  });

  console.log("logged:");
  for (const item of logged.entry.items) {
    console.log(
      `  ${item.name} — ${item.grams?.toFixed(0)} g via ${item.conversionSource}, ` +
        `${item.nutrients.energyKcal} kcal, ${item.confidence}`,
    );
  }
  console.log(`  total ${logged.entry.totals.energyKcal} kcal, ${logged.entry.totals.protein} g protein`);
  for (const warning of logged.warnings) {
    console.log(`  ! ${warning}`);
  }

  console.log(`\nday ${logged.day.date}:`);
  console.log(`  ${logged.day.totals.energyKcal} kcal · ${logged.day.remaining?.energyKcal} left of ${logged.day.target?.energyKcal}`);
  console.log(`  7-day average ${logged.day.rolling7Kcal} kcal · ${logged.day.needsALookCount} item(s) worth a second look`);
  console.log(`  momentum: ${logged.momentum.identityLine}`);
  console.log(`  ${logged.momentum.votesCast} votes · streak ${logged.momentum.streakDays} (${logged.momentum.streakState})`);
  if (logged.momentum.milestone) {
    console.log(`  milestone: ${logged.momentum.milestone.line}`);
  }

  const corrected = await correctEntry(actor, logged.entry.id, {
    items: [{ op: "update", itemId: logged.entry.items[0].id, quantity: 260 }],
  });
  console.log(`\ncorrected chicken to 260 g -> ${corrected.entry.totals.energyKcal} kcal`);
  console.log(`  first item is now ${corrected.entry.items[0].confidence} via ${corrected.entry.items[0].source}`);

  const usuals = await getMyUsuals(actor, { limit: 3 });
  console.log(`\nusuals: ${usuals.length}`);
  for (const usual of usuals) {
    console.log(`  ${usual.label} — ${usual.timesLogged}x, usually ${usual.typicalTimeOfDay}, ${Math.round(usual.totals.energyKcal)} kcal`);
  }

  await deleteEntry(actor, logged.entry.id);
  const after = await getDay(actor, today);
  console.log(`\ndeleted; day is back to ${after.totals.energyKcal} kcal (${after.entries.length} entries)`);

  // The row is still there — a ledger does not lose rows.
  const row = await db.entry.findUnique({ where: { id: logged.entry.id }, select: { deletedAt: true } });
  console.log(`soft delete intact: deletedAt = ${row?.deletedAt?.toISOString()}`);

  // The one service with no actor behind it. Signing up twice must not be an
  // error, or the landing page leaks who is already on the list.
  const first = await joinWaitlist({ email: "  Smoke.Test@Example.COM " });
  await joinWaitlist({ email: "smoke.test@example.com" });
  const listed = await db.waitlistSignup.count({ where: { email: first.email } });
  console.log(`\nwaitlist: "${first.email}" after two signups, ${listed} row`);

  await db.waitlistSignup.deleteMany({ where: { email: first.email } });
  await db.entry.delete({ where: { id: logged.entry.id } });
  await db.target.deleteMany({ where: { userId: actor.userId } });
  console.log("cleaned up.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
