import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

it("keeps the admin gate outside Next's reserved forbidden file convention", () => {
  const admin = path.resolve(import.meta.dirname, "../../app/admin");
  expect(existsSync(path.join(admin, "forbidden.tsx"))).toBe(false);
  expect(existsSync(path.join(admin, "forbidden-gate.tsx"))).toBe(true);
  expect(readFileSync(path.join(admin, "(gated)/layout.tsx"), "utf8")).toContain('from "../forbidden-gate"');
});
