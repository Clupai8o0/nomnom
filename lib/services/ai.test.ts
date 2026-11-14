import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { parse, construct } = vi.hoisted(() => ({ parse: vi.fn(), construct: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class Anthropic {
  beta = { messages: { parse } };
  constructor(options: unknown)
  {
    construct(options);
  }
} }));
import { estimateMeal, readScale } from "./ai";

const photo = { imageBase64: "a".repeat(100), mediaType: "image/jpeg" as const };
const raw = { isFood: false, title: "", estimateKcal: 0, items: [], questions: [] };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NOMNOM_FAKE_AI", "0");
  parse.mockResolvedValue({ stop_reason: "end_turn", parsed_output: raw });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("photo AI", () => {
  it("returns deterministic meal and scale fixtures without constructing a client", async () => {
    vi.stubEnv("NOMNOM_FAKE_AI", "1");
    expect(await estimateMeal(photo)).toMatchObject({ title: "Chicken burrito bowl", estimateKcal: 720 });
    expect((await estimateMeal(photo)).questions).toHaveLength(2);
    expect(await readScale(photo)).toEqual({ value: 78.4, unit: "kg", shownAs: "78.4 kg" });
    expect(construct).not.toHaveBeenCalled();
  });

  it("ignores fake AI in production and uses the model override", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NOMNOM_FAKE_AI", "1");
    vi.stubEnv("NOMNOM_AI_MODEL", "test-model");
    await estimateMeal(photo);
    expect(parse).toHaveBeenCalledWith(expect.objectContaining({
      model: "test-model", max_tokens: 4000, fallbacks: "default",
      betas: ["server-side-fallback-2026-07-01"], output_config: expect.objectContaining({ effort: "low" }),
    }), expect.objectContaining({ signal: expect.any(AbortSignal) }));
    const request = parse.mock.calls[0][0];
    expect(request).not.toHaveProperty("thinking");
    expect(request).not.toHaveProperty("temperature");
    expect(request.messages[0].content[0]).toEqual({
      type: "image", source: { type: "base64", media_type: "image/jpeg", data: photo.imageBase64 },
    });
    expect(request.messages[0].content[1].type).toBe("text");
  });

  it("runs Haiku by default, without thinking or a fallback", async () => {
    vi.stubEnv("NOMNOM_AI_MODEL", "");
    const deadline = vi.spyOn(AbortSignal, "timeout");
    await estimateMeal(photo);
    expect(construct).toHaveBeenCalledWith({ timeout: 50_000, maxRetries: 1 });
    expect(deadline).toHaveBeenCalledWith(55_000);
    expect(parse.mock.calls.at(-1)![1]?.signal).toBe(deadline.mock.results[0].value);
    const request = parse.mock.calls.at(-1)![0];
    expect(request).toMatchObject({ model: "claude-haiku-5-5", thinking: { type: "disabled" } });
    expect(request).not.toHaveProperty("fallbacks");
    expect(request).not.toHaveProperty("betas");
  });

  it.each(["claude-haiku-4-5", "claude-haiku-6-0"])("does not apply Haiku 5 options to %s", async (model) => {
    vi.stubEnv("NOMNOM_AI_MODEL", model);
    await estimateMeal(photo);
    const request = parse.mock.calls.at(-1)![0];
    expect(request).toMatchObject({ model, fallbacks: "default", betas: ["server-side-fallback-2026-07-01"] });
    expect(request).not.toHaveProperty("thinking");
  });

  it.each([
    { stop_reason: "refusal", parsed_output: raw },
    { stop_reason: "max_tokens", parsed_output: raw },
    { stop_reason: "end_turn", parsed_output: null },
  ])("maps unusable structured output to AI_UNAVAILABLE", async (response) => {
    parse.mockResolvedValue(response);
    await expect(estimateMeal(photo)).rejects.toMatchObject({ code: "AI_UNAVAILABLE" });
  });

  it("maps provider errors without exposing their details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    parse.mockRejectedValue(new Error("private API details"));
    await expect(readScale(photo)).rejects.toMatchObject({ code: "AI_UNAVAILABLE", message: "Couldn't read this photo. Please try again." });
  });
});
