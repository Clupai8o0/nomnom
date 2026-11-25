import { describe, expect, it } from "vitest";
import { validateServerEnv } from "./env";

describe("server environment", () => {
  it("lists missing production variable names without values", () => {
    expect(() => validateServerEnv({ NODE_ENV: "production", DATABASE_URL: "private-url" })).toThrow("BETTER_AUTH_SECRET, ANTHROPIC_API_KEY");
    try {
      validateServerEnv({ NODE_ENV: "production", DATABASE_URL: "private-url" });
    } catch (error) {
      expect(String(error)).not.toContain("private-url");
    }
  });
  it("allows optional credentials outside production", () => {
    expect(() => validateServerEnv({ NODE_ENV: "test" })).not.toThrow();
  });
  it("boots without the RevenueCat REST secret so only billing degrades", () => {
    expect(() => validateServerEnv({ NODE_ENV: "production", DATABASE_URL: "db", BETTER_AUTH_SECRET: "secret", ANTHROPIC_API_KEY: "key" })).not.toThrow();
  });
  it("accepts production with all required variables", () => {
    expect(() => validateServerEnv({ NODE_ENV: "production", DATABASE_URL: "db", BETTER_AUTH_SECRET: "secret", ANTHROPIC_API_KEY: "key", REVENUECAT_API_KEY: "rc-secret" })).not.toThrow();
  });
});
