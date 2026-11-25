import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { $queryRaw: query } }));
import { health, version } from "./operations";
import { GET as getHealth } from "@/app/api/health/route";
beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.unstubAllEnvs());
describe("operations", () => {
  it("reports a working DB", async () => {
    query.mockResolvedValue([{ "?column?": 1 }]);
    expect(await health()).toEqual({ ok: true, db: true });
  });
  it("reports an unavailable DB with 503 and no caching", async () => {
    query.mockRejectedValue(new Error("private DB failure"));
    const res = await getHealth();
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: false, db: false });
  });
  it("reports build identity with local defaults", () => {
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", undefined);
    vi.stubEnv("VERCEL_ENV", undefined);
    expect(version()).toEqual({ sha: "dev", env: "local" });
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "abc123");
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(version()).toEqual({ sha: "abc123", env: "preview" });
  });
});
