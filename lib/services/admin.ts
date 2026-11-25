import { Prisma } from "@/lib/generated/prisma/client";
import type { AdminActor, AdminStats, AdminUserDetail, AdminUserRow, ListUsersInput, ListUsersResult, ListWaitlistResult, Role } from "./admin-types";
import { invalid, notFound, ServiceError, unauthorized } from "./errors";
import { adminEmails, FEATURES, isAdmin, planForUser } from "./plans";
import { todayFor, toDateColumn } from "./time";

const DAY_MS = 86_400_000;

/** Recheck access on every service entry, including server actions. */
async function checkAdmin(admin: AdminActor)
{
  const { db } = await import("@/lib/db");
  const user = await db.user.findUnique({ where: { id: admin.userId } });
  if (!user) {
    throw unauthorized();
  }
  if (!isAdmin(user)) {
    throw new ServiceError("FORBIDDEN", "This account isn't an admin.");
  }
  return user;
}

function waitlistCounts(): Record<string, number>
{
  return Object.fromEntries(Object.entries(FEATURES).filter(([, feature]) => feature.status === "waitlist").map(([key]) => [key, 0]));
}

async function planCounts(now: Date): Promise<AdminStats["plus"]>
{
  const { db } = await import("@/lib/db");
  const emails = adminEmails();
  const emailAdmin = emails.length > 0
    ? Prisma.sql`(u."emailVerified" = true AND lower(u."email") IN (${Prisma.join(emails)}))`
    : Prisma.sql`FALSE`;
  const [counts] = await db.$queryRaw<Array<{ store: bigint; comp: bigint; admin: bigint }>>(Prisma.sql`
    WITH effective_plans AS (
      SELECT CASE WHEN u."role" = 'ADMIN' OR ${emailAdmin} THEN 'ADMIN'
        ELSE chosen."source"::text END AS source
      FROM "user" u
      LEFT JOIN LATERAL (
        SELECT e."source" FROM "entitlement" e
        WHERE e."userId" = u."id" AND e."key" = 'plus' AND e."revokedAt" IS NULL
          AND (e."expiresAt" IS NULL OR e."expiresAt" > ${now})
        ORDER BY e."expiresAt" DESC NULLS FIRST, e."source"::text COLLATE "C" ASC
        LIMIT 1
      ) chosen ON true
    )
    SELECT count(*) FILTER (WHERE source = 'STORE') AS store,
      count(*) FILTER (WHERE source = 'COMP') AS comp,
      count(*) FILTER (WHERE source = 'ADMIN') AS admin
    FROM effective_plans
  `);
  return { store: Number(counts.store), comp: Number(counts.comp), admin: Number(counts.admin) };
}

export async function adminStats(admin: AdminActor): Promise<AdminStats>
{
  const actor = await checkAdmin(admin);
  const { db } = await import("@/lib/db");
  const now = new Date();
  const since = new Date(now.getTime() - 7 * DAY_MS);
  const [total, new7d, active7d, meals7d, weighIns7d, today, last7d, failed7d, plus, waitlist] = await Promise.all([
    db.user.count(), db.user.count({ where: { createdAt: { gte: since } } }),
    db.user.count({ where: { OR: [
      { meals: { some: { deletedAt: null, occurredAt: { gte: since } } } },
      { weights: { some: { deletedAt: null, measuredAt: { gte: since } } } },
    ] } }),
    db.meal.count({ where: { deletedAt: null, occurredAt: { gte: since } } }),
    db.weightLog.count({ where: { deletedAt: null, measuredAt: { gte: since } } }),
    db.aiCall.count({ where: { localDate: toDateColumn(todayFor({ userId: actor.id, timezone: actor.timezone, dayRolloverHour: actor.dayRolloverHour })) } }),
    db.aiCall.count({ where: { createdAt: { gte: since } } }),
    db.aiCall.count({ where: { createdAt: { gte: since }, ok: false } }),
    planCounts(now),
    db.waitlistEntry.groupBy({ by: ["feature"], _count: { _all: true } }),
  ]);
  const counts = waitlistCounts();
  for (const row of waitlist) {
    counts[row.feature] = row._count._all;
  }
  return {
    users: { total, new7d, active7d },
    meals7d, weighIns7d, ai: { today, last7d, failed7d }, plus, waitlist: counts,
  };
}

function userInclude(mealTake: number)
{
  return {
    entitlements: true,
    meals: { where: { deletedAt: null }, orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: mealTake },
    weights: { where: { deletedAt: null }, orderBy: [{ measuredAt: "desc" }, { id: "desc" }], take: 1 },
    _count: { select: { meals: { where: { deletedAt: null, occurredAt: { gte: new Date(Date.now() - 30 * DAY_MS) } } } } },
  } as const satisfies Prisma.UserInclude;
}

type UserWithLogs = Prisma.UserGetPayload<{ include: ReturnType<typeof userInclude> }>;

function userRow(user: UserWithLogs): AdminUserRow
{
  const lastMeal = user.meals[0]?.occurredAt;
  const lastWeight = user.weights[0]?.measuredAt;
  const lastLog = lastMeal && lastWeight ? (lastMeal > lastWeight ? lastMeal : lastWeight) : lastMeal ?? lastWeight;
  return {
    id: user.id, email: user.email, name: user.name, role: user.role,
    createdAt: user.createdAt.toISOString(), lastLogAt: lastLog?.toISOString() ?? null,
    meals30d: user._count.meals, plan: planForUser(user),
  };
}

export async function listUsers(admin: AdminActor, input: ListUsersInput): Promise<ListUsersResult>
{
  await checkAdmin(admin);
  const { db } = await import("@/lib/db");
  if (input.take !== undefined && !Number.isInteger(input.take)) {
    throw invalid("Page size must be an integer.");
  }
  const take = Math.max(1, Math.min(200, input.take ?? 50));
  const q = input.q?.trim();
  const rows = await db.user.findMany({
    where: q ? { OR: [{ email: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }] } : {},
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: take + 1,
    ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}), include: userInclude(1),
  });
  return { users: rows.slice(0, take).map(userRow), nextCursor: rows.length > take ? rows[take - 1].id : null };
}

export async function getUser(admin: AdminActor, id: string): Promise<AdminUserDetail>
{
  await checkAdmin(admin);
  const { db } = await import("@/lib/db");
  const user = await db.user.findUnique({ where: { id }, include: { ...userInclude(10), profile: true, waitlistEntries: true } });
  if (!user) {
    throw notFound("User");
  }
  const target = await db.target.findFirst({
    where: { userId: id, effectiveFrom: { lte: toDateColumn(todayFor({ userId: id, timezone: user.timezone, dayRolloverHour: user.dayRolloverHour })) } },
    orderBy: { effectiveFrom: "desc" },
  });
  const p = user.profile;
  return {
    ...userRow(user),
    profile: p ? { sex: p.sex, birthYear: p.birthYear, heightCm: p.heightCm, weightKg: p.weightKg, goal: p.goal } : null,
    targetKcal: p?.goal === "TRACK" ? null : target?.energyKcal ?? null,
    recentMeals: user.meals.map(({ id, title, kcal, occurredAt }) => ({ id, title, kcal, occurredAt: occurredAt.toISOString() })),
    entitlements: user.entitlements.map(({ id, source, store, productId, expiresAt, revokedAt, note, createdAt }) => ({
      id, source, store, productId, expiresAt: expiresAt?.toISOString() ?? null,
      revokedAt: revokedAt?.toISOString() ?? null, note, createdAt: createdAt.toISOString(),
    })),
    waitlist: user.waitlistEntries.map((row) => row.feature),
  };
}

export async function grantComp(admin: AdminActor, userId: string, note: string, expiresAt?: Date | null): Promise<void>
{
  await checkAdmin(admin);
  const { db } = await import("@/lib/db");
  if (expiresAt && !Number.isFinite(expiresAt.getTime())) {
    throw invalid("Invalid expiry date.");
  }
  const data = { note, expiresAt: expiresAt ?? null, revokedAt: null, grantedById: admin.userId };
  await db.entitlement.upsert({
    where: { userId_key_source: { userId, key: "plus", source: "COMP" } },
    create: { userId, key: "plus", source: "COMP", ...data }, update: data,
  });
}

export async function revokeComp(admin: AdminActor, userId: string): Promise<void>
{
  await checkAdmin(admin);
  const { db } = await import("@/lib/db");
  await db.entitlement.updateMany({ where: { userId, key: "plus", source: "COMP" }, data: { revokedAt: new Date() } });
}

export async function setRole(admin: AdminActor, userId: string, role: Role): Promise<void>
{
  await checkAdmin(admin);
  if (userId === admin.userId && role === "USER") {
    throw new ServiceError("CONFLICT", "You can't demote yourself.");
  }
  const { db } = await import("@/lib/db");
  await db.user.update({ where: { id: userId }, data: { role } });
}

export async function listWaitlist(admin: AdminActor, input: { feature?: string }): Promise<ListWaitlistResult>
{
  await checkAdmin(admin);
  const { db } = await import("@/lib/db");
  const [entries, grouped] = await Promise.all([
    db.waitlistEntry.findMany({ where: input.feature ? { feature: input.feature } : {}, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
    db.waitlistEntry.groupBy({ by: ["feature"], _count: { _all: true } }),
  ]);
  const counts = waitlistCounts();
  for (const row of grouped) {
    counts[row.feature] = row._count._all;
  }
  return { entries: entries.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })), counts };
}

function csvCell(value: string): string
{
  // An email can begin with = or +; spreadsheet exports must treat it as text.
  const safe = /^[=+\-@\t\r\n]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export async function waitlistCsv(admin: AdminActor, feature?: string): Promise<string>
{
  const { entries } = await listWaitlist(admin, { feature });
  return ["email,feature,joined_at", ...entries.map((row) => [row.email, row.feature, row.createdAt].map(csvCell).join(","))].join("\r\n") + "\r\n";
}
