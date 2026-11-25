import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ users: vi.fn(), event: vi.fn(), record: vi.fn(), upsert: vi.fn(), revoke: vi.fn(), lock: vi.fn(), fetch: vi.fn() }));
vi.mock("@/lib/db", () => {
  const tx = {
    user: { findMany: m.users }, billingEvent: { findUnique: m.event, create: m.record },
    entitlement: { upsert: m.upsert, updateMany: m.revoke }, $executeRaw: m.lock,
  };
  return { db: { $transaction: (fn: (client: typeof tx) => unknown) => fn(tx) } };
});
import { applyRevenueCatEvent } from "./billing";
import { POST } from "@/app/api/billing/revenuecat/route";

const now = new Date("2026-11-25T12:00:00Z");
const expiry = "2026-12-25T12:00:00Z";
const event = { id: "e1", type: "INITIAL_PURCHASE", app_user_id: "u1", product_id: "untrusted-product", expiration_at_ms: 1 };
const entitlement = { expires_date: expiry, grace_period_expires_date: null, product_identifier: "plus_month", purchase_date: "2026-11-01T00:00:00Z" };
function subscriber(plus: unknown = entitlement, extra = {})
{
  return { subscriber: { entitlements: plus ? { plus } : {}, subscriptions: { plus_month: { store: "app_store" } }, ...extra } };
}
function respond(body: unknown)
{
  return { ok: true, json: async () => body };
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubEnv("REVENUECAT_API_KEY", "api-secret");
  vi.stubEnv("REVENUECAT_WEBHOOK_SECRET", "webhook-secret");
  vi.stubGlobal("fetch", m.fetch);
  m.users.mockImplementation(async ({ where }) => where.id.in.filter((id: string) => ["u1", "u2", "u/3"].includes(id)).map((id: string) => ({ id })));
  m.event.mockResolvedValue(null);
  m.fetch.mockResolvedValue(respond(subscriber()));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("RevenueCat subscriber reconciliation", () => {
  it("fetches authoritative active access, including sandbox purchases", async () => {
    await applyRevenueCatEvent({ event: { ...event, environment: "SANDBOX" } });
    expect(m.fetch).toHaveBeenCalledExactlyOnceWith("https://api.revenuecat.com/v1/subscribers/u1", {
      headers: { Authorization: "Bearer api-secret" }, signal: expect.any(AbortSignal), cache: "no-store",
    });
    expect(m.upsert).toHaveBeenCalledExactlyOnceWith({
      where: { userId_key_source: { userId: "u1", key: "plus", source: "STORE" } },
      create: { userId: "u1", key: "plus", source: "STORE", expiresAt: new Date(expiry), revokedAt: null, store: "app_store", productId: "plus_month" },
      update: { expiresAt: new Date(expiry), revokedAt: null, store: "app_store", productId: "plus_month" },
    });
    // One event lock, then one lock per user identity.
    expect(m.lock).toHaveBeenCalledTimes(2);
    expect(m.record.mock.invocationCallOrder[0]).toBeGreaterThan(m.upsert.mock.invocationCallOrder[0]);
  });

  it("grants lifetime access and finds its non-subscription store", async () => {
    m.fetch.mockResolvedValue(respond(subscriber({ ...entitlement, expires_date: null, product_identifier: "lifetime" }, {
      subscriptions: {}, non_subscriptions: { lifetime: [{ store: "play_store", purchase_date: entitlement.purchase_date }] },
    })));
    await applyRevenueCatEvent({ event });
    expect(m.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { expiresAt: null, revokedAt: null, store: "play_store", productId: "lifetime" } }));
  });

  it("extends access through billing grace beyond the paid expiry", async () => {
    m.fetch.mockResolvedValue(respond(subscriber({ ...entitlement, expires_date: "2026-11-24T00:00:00Z", grace_period_expires_date: expiry })));
    await applyRevenueCatEvent({ event: { ...event, type: "BILLING_ISSUE" } });
    expect(m.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: expect.objectContaining({ expiresAt: new Date(expiry) }) }));
  });

  it.each([
    { type: "CANCELLATION", plus: null },
    { type: "EXPIRATION", plus: { ...entitlement, expires_date: now.toISOString() } },
    { type: "BILLING_ISSUE", plus: { ...entitlement, expires_date: "2026-11-23T00:00:00Z", grace_period_expires_date: "2026-11-24T00:00:00Z" } },
  ])("revokes only existing STORE rows after $type removes access", async ({ type, plus }) => {
    m.fetch.mockResolvedValue(respond(subscriber(plus)));
    await applyRevenueCatEvent({ event: { ...event, type, cancel_reason: "CUSTOMER_SUPPORT" } });
    expect(m.revoke).toHaveBeenCalledExactlyOnceWith({ where: { userId: "u1", key: "plus", source: "STORE" }, data: { revokedAt: now } });
    expect(m.upsert).not.toHaveBeenCalled();
    expect(m.record).toHaveBeenCalledOnce();
  });

  it.each(["EXPIRATION", "SUBSCRIPTION_EXTENDED", "TEMPORARY_ENTITLEMENT_GRANT", "CANCELLATION"])("uses the current entitlement across products/stores after %s", async (type) => {
    m.fetch.mockResolvedValue(respond(subscriber({ ...entitlement, product_identifier: "other_paid" }, {
      subscriptions: { expired_product: { store: "app_store" }, other_paid: { store: "play_store" } },
    })));
    await applyRevenueCatEvent({ event: { ...event, type, product_id: "expired_product", event_timestamp_ms: 1 } });
    expect(m.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: expect.objectContaining({ productId: "other_paid", store: "play_store", expiresAt: new Date(expiry) }) }));
  });

  it("resolves all real aliases once, including an anonymous app_user_id", async () => {
    await applyRevenueCatEvent({ event: { ...event, app_user_id: "$RCAnonymousID:abc", original_app_user_id: "u1", aliases: ["u1", "unknown", "u/3", "$RCAnonymousID:def"] } });
    expect(m.users).toHaveBeenCalledExactlyOnceWith({ where: { id: { in: ["u1", "unknown", "u/3"] } }, select: { id: true } });
    expect(m.fetch.mock.calls.map(([url]) => url)).toEqual(["https://api.revenuecat.com/v1/subscribers/u1", "https://api.revenuecat.com/v1/subscribers/u%2F3"]);
    expect(m.upsert).toHaveBeenCalledTimes(2);
  });

  it("reconciles both sides of a transfer independently", async () => {
    m.fetch.mockResolvedValueOnce(respond(subscriber(null))).mockResolvedValueOnce(respond(subscriber()));
    await applyRevenueCatEvent({ event: { id: "transfer", type: "TRANSFER", transferred_from: ["u1"], transferred_to: ["u2"] } });
    expect(m.revoke).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "u1", key: "plus", source: "STORE" } }));
    expect(m.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { userId_key_source: { userId: "u2", key: "plus", source: "STORE" } } }));
    expect(m.record.mock.invocationCallOrder[0]).toBeGreaterThan(m.upsert.mock.invocationCallOrder[0]);
  });

  it("grants a transfer recipient even after the source account was deleted", async () => {
    await applyRevenueCatEvent({ event: { id: "transfer", type: "TRANSFER", transferred_from: ["deleted"], transferred_to: ["u2"] } });
    expect(m.fetch).toHaveBeenCalledOnce();
    expect(m.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { userId_key_source: { userId: "u2", key: "plus", source: "STORE" } } }));
  });

  it("records and acknowledges events without known users", async () => {
    await applyRevenueCatEvent({ event: { ...event, app_user_id: "unknown" } });
    expect(m.fetch).not.toHaveBeenCalled();
    expect(m.upsert).not.toHaveBeenCalled();
    expect(m.record).toHaveBeenCalledWith({ data: { id: "e1", userId: null, type: event.type, payload: { event: { ...event, app_user_id: "unknown" } } } });
  });

  it("records the primary app user even when the database returns aliases first", async () => {
    m.users.mockResolvedValue([{ id: "u2" }, { id: "u1" }]);
    await applyRevenueCatEvent({ event: { ...event, aliases: ["u2"] } });
    expect(m.record).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ userId: "u1" }) }));
  });

  it("attributes transfer audit rows to an existing recipient", async () => {
    await applyRevenueCatEvent({ event: { id: "transfer", type: "TRANSFER", transferred_from: ["u1"], transferred_to: ["u2"] } });
    expect(m.record).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ userId: "u2" }) }));
  });

  it("ignores a malformed entitlement other than plus", async () => {
    m.fetch.mockResolvedValue(respond({ subscriber: {
      entitlements: { plus: entitlement, promo: { expires_date: "bad" } }, subscriptions: { plus_month: { store: "app_store" } },
    } }));
    await applyRevenueCatEvent({ event });
    expect(m.upsert).toHaveBeenCalledOnce();
    expect(m.record).toHaveBeenCalledOnce();
  });
  it("locks the event and each user in sorted order before reading", async () => {
    await applyRevenueCatEvent({ event: { ...event, app_user_id: "u2", aliases: ["u1"] } });
    const keys = m.lock.mock.calls.map((call) => call.slice(1).join(""));
    expect(keys).toEqual(["nomnom:billing:event:e1", "nomnom:billing:user:u1", "nomnom:billing:user:u2"]);
    expect(m.lock.mock.invocationCallOrder.at(-1)).toBeLessThan(m.event.mock.invocationCallOrder[0]);
  });

  it("does not fetch a second time for a duplicate event id", async () => {
    m.record.mockImplementation(() => { m.event.mockResolvedValue({ id: "e1" }); });
    await applyRevenueCatEvent({ event });
    await applyRevenueCatEvent({ event });
    expect(m.fetch).toHaveBeenCalledOnce();
    expect(m.record).toHaveBeenCalledOnce();
  });

  it.each(["http", "timeout", "malformed", "json"])("returns 500 without recording or writing any grant when an API request fails (%s)", async (failure) => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    m.fetch.mockResolvedValueOnce(respond(subscriber()));
    if (failure === "http") {
      m.fetch.mockResolvedValueOnce({ ok: false, status: 503 });
    } else if (failure === "timeout") {
      m.fetch.mockRejectedValueOnce(new Error("timeout"));
    } else if (failure === "json") {
      m.fetch.mockResolvedValueOnce({ ok: true, json: async () => { throw new SyntaxError("bad JSON"); } });
    } else {
      m.fetch.mockResolvedValueOnce(respond({ subscriber: { entitlements: { plus: { ...entitlement, expires_date: "bad" } } } }));
    }
    const response = await POST(new Request("http://localhost/api/billing/revenuecat", {
      method: "POST", headers: { Authorization: "Bearer webhook-secret" },
      body: JSON.stringify({ event: { ...event, aliases: ["u2"] } }),
    }));
    expect(response.status).toBe(500);
    expect(m.record).not.toHaveBeenCalled();
    expect(m.upsert).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
