import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError } from "@/lib/contract";
import { ServiceError } from "@/lib/services/errors";

const { resolveActor } = vi.hoisted(() => ({ resolveActor: vi.fn() }));
vi.mock("./actor", () => ({ resolveActor }));
import { jsonRoute } from "./http";

const actor = { userId: "test", timezone: "Australia/Melbourne", dayRolloverHour: 4 };
const context = { params: Promise.resolve({}) };

beforeEach(() => {
  vi.resetAllMocks();
  resolveActor.mockResolvedValue(actor);
});

describe("JSON API boundary", () => {
  it.each([
    ["UNAUTHORIZED", 401], ["NOT_FOUND", 404], ["INVALID_INPUT", 400], ["CONFLICT", 409], ["AI_UNAVAILABLE", 503],
    ["FORBIDDEN", 403], ["RATE_LIMITED", 429],
  ] as const)("maps %s to %i with a contract error body", async (code, status) => {
    const route = jsonRoute(null, async () => { throw new ServiceError(code, "Test error"); });
    const res = await route(new Request("http://localhost/api/v1/today"), context);
    expect(res.status).toBe(status);
    expect(ApiError.parse(await res.json()).error.code).toBe(code);
  });

  it("rejects malformed JSON and invalid contract input before calling a service", async () => {
    const service = vi.fn();
    const route = jsonRoute(z.object({ kcal: z.number() }), service);
    for (const body of ["{", JSON.stringify({ kcal: "bad" })]) {
      const res = await route(new Request("http://localhost/api/v1/target", { method: "PUT", body }), context);
      expect(res.status).toBe(400);
      expect(ApiError.parse(await res.json()).error.code).toBe("INVALID_INPUT");
    }
    expect(service).not.toHaveBeenCalled();
  });

  it("returns generic errors while retaining the real exception in logs", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("private provider details");
    const res = await jsonRoute(null, async () => { throw error; })(new Request("http://localhost"), context);
    expect(res.status).toBe(500);
    const body = ApiError.parse(await res.json());
    expect(body.error.message).not.toContain("private");
    expect(log).toHaveBeenCalledWith("API request failed", error);
    log.mockRestore();
  });

  it("uses promised route params and returns only the service result", async () => {
    const service = vi.fn().mockResolvedValue({ ok: true });
    const res = await jsonRoute(z.object({ kcal: z.number() }), service)(
      new Request("http://localhost/api/v1/meals/a", { method: "PATCH", body: JSON.stringify({ kcal: 400 }) }),
      { params: Promise.resolve({ id: "a" }) },
    );
    expect(service).toHaveBeenCalledWith(actor, { kcal: 400 }, "a");
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});
