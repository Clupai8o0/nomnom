import { createCipheriv, createDecipheriv, randomBytes, randomInt } from "node:crypto";
import type { Meal, WeightLog } from "@/lib/generated/prisma/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import { ConnectGlowupRequest, type GlowupStatus } from "@/lib/contract";
import { invalid, notFound } from "./errors";
import type { Actor } from "./types";

const CLAIM_TIMEOUT_MS = 5_000;
const INGEST_TIMEOUT_MS = 3_000;
export const FLUSH_BUDGET_MS = 20_000;
const BATCH_SIZE = 100;
const BACKFILL_DAYS = 30;
const TOKEN_PATTERN = /glu_[A-Za-z0-9_-]+/g;

const glowupClock = { now: (): number => Date.now() };
export function glowupNow(): number
{
  return glowupClock.now();
}
export function setGlowupClockForTests(now: () => number): void
{
  glowupClock.now = now;
}
export function resetGlowupClockForTests(): void
{
  glowupClock.now = (): number => Date.now();
}

export type GlowupWireEvent = {
  type: "meal.upsert" | "meal.delete" | "weight.upsert" | "weight.delete";
  external_id: string;
  updated_at: string;
  data?: Record<string, unknown>;
};

type Tx = Prisma.TransactionClient;
type GlowupLinkRow = {
  userId: string;
  tokenCiphertext: string;
  brokenAt: Date | null;
  memberLabel: string | null;
  generation: number;
};

function glowupBaseUrl(): string
{
  return (process.env.GLOWUP_URL || "https://glowup.clupai.com").replace(/\/$/, "");
}

function encryptionKey(): Buffer | null
{
  const raw = process.env.GLOWUP_TOKEN_KEY;
  if (!raw?.trim()) {
    return null;
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    return null;
  }
  return key;
}

function requireEncryptionKey(): Buffer
{
  const key = encryptionKey();
  if (!key) {
    throw invalid("Glow Up is not configured on this server.");
  }
  return key;
}

export function encryptToken(token: string): string
{
  const key = requireEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64");
}

export function decryptToken(ciphertext: string): string
{
  const key = requireEncryptionKey();
  const bytes = Buffer.from(ciphertext, "base64");
  const iv = bytes.subarray(0, 12);
  const tag = bytes.subarray(12, 28);
  const data = bytes.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

function eventUpdatedAt(writtenAt: Date): string
{
  return writtenAt.toISOString();
}

function sanitizeError(message: string): string
{
  return message.replace(TOKEN_PATTERN, "[token]");
}

async function linkForEnqueue(tx: Tx, userId: string): Promise<GlowupLinkRow | null>
{
  const link = await tx.glowupLink.findUnique({ where: { userId } });
  if (!link) {
    return null;
  }
  return link;
}

async function insertOutbox(tx: Tx, userId: string, event: Omit<GlowupWireEvent, "updated_at">, writtenAt: Date): Promise<void>
{
  if (!encryptionKey()) {
    return;
  }
  const link = await linkForEnqueue(tx, userId);
  if (!link) {
    return;
  }
  const wire: GlowupWireEvent = { ...event, updated_at: eventUpdatedAt(writtenAt) };
  await tx.glowupOutbox.create({
    data: {
      userId,
      generation: link.generation,
      event: wire as Prisma.InputJsonValue,
      createdAt: writtenAt,
    },
  });
}

function mealUpsertData(meal: Meal): GlowupWireEvent["data"]
{
  return {
    time: meal.occurredAt.toISOString(),
    description: meal.title.slice(0, 2000) || "Meal",
    kcal: Math.max(0, Math.min(100_000, meal.kcal)),
  };
}

function weightUpsertData(row: WeightLog): GlowupWireEvent["data"]
{
  const kg = Math.max(0.1, Math.min(1000, row.kg));
  return { time: row.measuredAt.toISOString(), weight_kg: kg };
}

export async function enqueueMealUpsert(tx: Tx, userId: string, meal: Meal): Promise<void>
{
  await insertOutbox(tx, userId, { type: "meal.upsert", external_id: meal.id, data: mealUpsertData(meal) }, new Date());
}

export async function enqueueMealDelete(tx: Tx, userId: string, mealId: string): Promise<void>
{
  await insertOutbox(tx, userId, { type: "meal.delete", external_id: mealId }, new Date());
}

export async function enqueueWeightUpsert(tx: Tx, userId: string, row: WeightLog): Promise<void>
{
  await insertOutbox(tx, userId, { type: "weight.upsert", external_id: row.id, data: weightUpsertData(row) }, new Date());
}

export async function enqueueWeightDelete(tx: Tx, userId: string, weightId: string): Promise<void>
{
  await insertOutbox(tx, userId, { type: "weight.delete", external_id: weightId }, new Date());
}

async function snapshotRecent(
  tx: Tx,
  userId: string,
  generation: number,
  pending: { meal: string[]; weight: string[] } = { meal: [], weight: [] },
): Promise<void>
{
  if (!encryptionKey()) {
    return;
  }
  const since = new Date(glowupNow() - BACKFILL_DAYS * 86_400_000);
  // Logs from the window, older logs edited or deleted inside it (a change made while
  // disconnected queues nothing), and every record a dropped unsent row was about.
  const mealIds = { id: { in: pending.meal } };
  const weightIds = { id: { in: pending.weight } };
  const [meals, deletedMeals, weights, deletedWeights] = await Promise.all([
    tx.meal.findMany({
      where: { userId, deletedAt: null, OR: [{ occurredAt: { gte: since } }, { updatedAt: { gte: since } }, mealIds] },
      orderBy: { occurredAt: "asc" },
    }),
    tx.meal.findMany({
      where: {
        userId,
        deletedAt: { not: null },
        OR: [{ occurredAt: { gte: since } }, { deletedAt: { gte: since } }, mealIds],
      },
      orderBy: { occurredAt: "asc" },
    }),
    tx.weightLog.findMany({
      where: { userId, deletedAt: null, OR: [{ measuredAt: { gte: since } }, weightIds] },
      orderBy: { measuredAt: "asc" },
    }),
    tx.weightLog.findMany({
      where: {
        userId,
        deletedAt: { not: null },
        OR: [{ measuredAt: { gte: since } }, { deletedAt: { gte: since } }, weightIds],
      },
      orderBy: { measuredAt: "asc" },
    }),
  ]);
  // A pending id whose record is gone entirely is sent as a delete.
  const found = new Set([...meals, ...deletedMeals, ...weights, ...deletedWeights].map((row) => row.id));
  const missingMeals = pending.meal.filter((id) => !found.has(id));
  const missingWeights = pending.weight.filter((id) => !found.has(id));
  const writtenAt = new Date(glowupNow());
  const updatedAt = eventUpdatedAt(writtenAt);
  const events: GlowupWireEvent[] = [
    ...meals.map((meal): GlowupWireEvent => ({
      type: "meal.upsert", external_id: meal.id, updated_at: updatedAt, data: mealUpsertData(meal),
    })),
    ...deletedMeals.map((meal): GlowupWireEvent => ({
      type: "meal.delete", external_id: meal.id, updated_at: updatedAt,
    })),
    ...weights.map((row): GlowupWireEvent => ({
      type: "weight.upsert", external_id: row.id, updated_at: updatedAt, data: weightUpsertData(row),
    })),
    ...deletedWeights.map((row): GlowupWireEvent => ({
      type: "weight.delete", external_id: row.id, updated_at: updatedAt,
    })),
    ...missingMeals.map((id): GlowupWireEvent => ({ type: "meal.delete", external_id: id, updated_at: updatedAt })),
    ...missingWeights.map((id): GlowupWireEvent => ({ type: "weight.delete", external_id: id, updated_at: updatedAt })),
  ];
  if (!events.length) {
    return;
  }
  await tx.glowupOutbox.createMany({
    data: events.map((event) => ({
      userId,
      generation,
      event: event as Prisma.InputJsonValue,
      createdAt: writtenAt,
    })),
  });
}

// A random id per link, so a flush left over from an earlier link (even one that was
// disconnected and deleted) can never match a newer link.
function newGeneration(prior: number | null): number
{
  for (;;) {
    const generation = randomInt(1, 2_147_483_647);
    if (generation !== prior) {
      return generation;
    }
  }
}

export async function connectGlowup(actor: Actor, request: { code: string }): Promise<GlowupStatus>
{
  requireEncryptionKey();
  const { code } = ConnectGlowupRequest.parse(request);
  const abort = AbortSignal.timeout(CLAIM_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${glowupBaseUrl()}/api/v1/links/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, source: "nomnom" }),
      signal: abort,
    });
  } catch {
    throw invalid("Couldn't reach Glow Up. Try again.");
  }
  if (response.status === 404) {
    throw notFound("Glow Up link");
  }
  if (!response.ok) {
    throw invalid("That link code didn't work.");
  }
  const body = (await response.json()) as { token?: string; member_label?: string | null };
  const token = body.token;
  if (!token?.startsWith("glu_")) {
    throw invalid("Glow Up returned an unexpected response.");
  }
  const { db } = await import("@/lib/db");
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${actor.userId} FOR UPDATE`;
    const prior = await tx.glowupLink.findUnique({ where: { userId: actor.userId } });
    const generation = newGeneration(prior?.generation ?? null);
    // Unsent rows (changes made while broken or disconnected, maybe older than the window) are
    // replaced by events built from each record's current state, so a stale upsert can't
    // resurrect a meal deleted since.
    const pending = await tx.glowupOutbox.findMany({ where: { userId: actor.userId, sentAt: null }, select: { event: true } });
    const pendingIds = { meal: new Set<string>(), weight: new Set<string>() };
    for (const row of pending) {
      const event = row.event as Partial<GlowupWireEvent> | null;
      if (event?.external_id && event.type?.startsWith("meal.")) {
        pendingIds.meal.add(event.external_id);
      } else if (event?.external_id && event.type?.startsWith("weight.")) {
        pendingIds.weight.add(event.external_id);
      }
    }
    await tx.glowupOutbox.deleteMany({ where: { userId: actor.userId, sentAt: null } });
    await tx.glowupLink.upsert({
      where: { userId: actor.userId },
      create: {
        userId: actor.userId,
        tokenCiphertext: encryptToken(token),
        memberLabel: body.member_label ?? null,
        brokenAt: null,
        generation,
      },
      update: {
        tokenCiphertext: encryptToken(token),
        memberLabel: body.member_label ?? null,
        brokenAt: null,
        connectedAt: new Date(),
        generation,
      },
    });
    await snapshotRecent(tx, actor.userId, generation, { meal: [...pendingIds.meal], weight: [...pendingIds.weight] });
  });
  return getGlowupStatus(actor);
}

export async function getGlowupStatus(actor: Actor): Promise<GlowupStatus>
{
  const { db } = await import("@/lib/db");
  const link = await db.glowupLink.findUnique({ where: { userId: actor.userId } });
  if (!link) {
    return { connected: false, broken: false, memberLabel: null, pendingCount: 0 };
  }
  const pendingCount = await db.glowupOutbox.count({
    where: { userId: actor.userId, sentAt: null, generation: link.generation },
  });
  return {
    connected: !link.brokenAt,
    broken: link.brokenAt != null,
    memberLabel: link.memberLabel,
    pendingCount,
  };
}

export async function disconnectGlowup(actor: Actor): Promise<{ ok: true }>
{
  const { db } = await import("@/lib/db");
  // Unsent rows stay so a later connect still delivers deletes made before the disconnect.
  await db.glowupLink.deleteMany({ where: { userId: actor.userId } });
  return { ok: true };
}

export async function syncGlowup(actor: Actor): Promise<GlowupStatus>
{
  return getGlowupStatus(actor);
}

function rejectedIndex(responseText: string, batchLength: number): number | null
{
  try {
    const index = (JSON.parse(responseText) as { index?: unknown }).index;
    return Number.isInteger(index) && (index as number) >= 0 && (index as number) < batchLength
      ? index as number
      : null;
  } catch {
    return null;
  }
}

async function markLinkBroken(userId: string, generation: number): Promise<void>
{
  const { db } = await import("@/lib/db");
  await db.glowupLink.updateMany({
    where: { userId, generation },
    data: { brokenAt: new Date() },
  });
}

async function currentLink(userId: string, generation: number): Promise<GlowupLinkRow | null>
{
  const { db } = await import("@/lib/db");
  const link = await db.glowupLink.findUnique({ where: { userId } });
  if (!link || link.generation !== generation || link.brokenAt) {
    return null;
  }
  return link;
}

export async function flushGlowup(userId: string): Promise<void>
{
  try {
    if (!encryptionKey()) {
      return;
    }
    const { db } = await import("@/lib/db");
    const startedAt = glowupNow();
    const initial = await db.glowupLink.findUnique({ where: { userId } });
    if (!initial || initial.brokenAt) {
      return;
    }
    const flushGeneration = initial.generation;
    // A reconnect can move unsent rows to a newer link mid-flush; only touch rows still ours.
    const ours = (ids: string[]) => ({ id: { in: ids }, userId, generation: flushGeneration, sentAt: null });
    let token: string;
    try {
      token = decryptToken(initial.tokenCiphertext);
    } catch {
      await markLinkBroken(userId, flushGeneration);
      return;
    }
    for (;;) {
      if (glowupNow() - startedAt >= FLUSH_BUDGET_MS) {
        return;
      }
      const batch = await db.glowupOutbox.findMany({
        where: { userId, sentAt: null, generation: flushGeneration },
        orderBy: { createdAt: "asc" },
        take: BATCH_SIZE,
      });
      if (!batch.length) {
        return;
      }
      const link = await currentLink(userId, flushGeneration);
      if (!link) {
        return;
      }
      try {
        token = decryptToken(link.tokenCiphertext);
      } catch {
        await markLinkBroken(userId, flushGeneration);
        return;
      }
      const events = batch.map((row) => row.event as GlowupWireEvent);
      const abort = AbortSignal.timeout(INGEST_TIMEOUT_MS);
      let response: Response;
      let responseText = "";
      try {
        response = await fetch(`${glowupBaseUrl()}/api/v1/ingest`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ events }),
          signal: abort,
        });
        responseText = await response.text();
      } catch (error) {
        const message = sanitizeError(error instanceof Error ? error.message : "Glow Up unreachable");
        await db.glowupOutbox.updateMany({
          where: ours(batch.map((r) => r.id)),
          data: { attempts: { increment: 1 }, lastError: message.slice(0, 500) },
        });
        return;
      }
      const stillLinked = await db.glowupLink.findUnique({ where: { userId } });
      if (!stillLinked || stillLinked.generation !== flushGeneration) {
        return;
      }
      if (response.status === 401) {
        await markLinkBroken(userId, flushGeneration);
        return;
      }
      if (response.ok) {
        await db.glowupOutbox.updateMany({
          where: ours(batch.map((r) => r.id)),
          data: { sentAt: new Date(), lastError: null },
        });
        continue;
      }
      const message = sanitizeError(responseText.slice(0, 500) || `HTTP ${response.status}`);
      const rejected = response.status === 400 ? rejectedIndex(responseText, batch.length) : null;
      if (rejected !== null) {
        await db.glowupOutbox.updateMany({
          where: ours([batch[rejected].id]),
          data: { sentAt: new Date(), attempts: { increment: 1 }, lastError: `rejected: ${message}` },
        });
        continue;
      }
      await db.glowupOutbox.updateMany({
        where: ours(batch.map((r) => r.id)),
        data: { attempts: { increment: 1 }, lastError: message },
      });
      return;
    }
  } catch {
    // Never fail the caller.
  }
}