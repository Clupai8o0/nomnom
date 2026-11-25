import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { apply } = vi.hoisted(() => ({ apply: vi.fn() }));
vi.mock("@/lib/services/billing", () => ({ applyRevenueCatEvent: apply }));
import { POST } from "@/app/api/billing/revenuecat/route";

beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("REVENUECAT_WEBHOOK_SECRET", "secret"); });
afterEach(() => vi.unstubAllEnvs());
const req = (authorization?: string, body = "{}") => new Request("http://localhost/api/billing/revenuecat", {
  method: "POST", body, headers: authorization ? { Authorization: authorization } : {},
});
describe("RevenueCat authentication", () => {
  it("returns 503 when the REST API key is missing in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("REVENUECAT_API_KEY", "");
    expect((await POST(req("Bearer secret"))).status).toBe(503);
    expect(apply).not.toHaveBeenCalled();
  });
  it("returns 503 when the secret is unset", async () => {
    vi.stubEnv("REVENUECAT_WEBHOOK_SECRET", "");
    expect((await POST(req())).status).toBe(503);
    expect(apply).not.toHaveBeenCalled();
  });
  it.each([undefined, "Bearer wrong!", "Bearer tiny", "secret"])("returns 401 for %s", async (header) => {
    expect((await POST(req(header))).status).toBe(401);
    expect(apply).not.toHaveBeenCalled();
  });
  it("calls the service once for authenticated JSON", async () => {
    const res = await POST(req("Bearer secret", '{"event":{"id":"e1"}}'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(apply).toHaveBeenCalledExactlyOnceWith({ event: { id: "e1" } });
  });
  it("rejects malformed JSON", async () => {
    expect((await POST(req("Bearer secret", "{"))).status).toBe(400);
    expect(apply).not.toHaveBeenCalled();
  });
});
