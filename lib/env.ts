import { z } from "zod";

const ServerEnv = z.object({
  DATABASE_URL: z.string().trim().min(1),
  BETTER_AUTH_SECRET: z.string().trim().min(1),
  ANTHROPIC_API_KEY: z.string().trim().min(1),
  // REVENUECAT_API_KEY is not here on purpose: without it only the billing
  // webhook fails (503, RevenueCat retries), not sign-in and logging.
});

/** Only names cross the error boundary; credentials never enter the message. */
export function validateServerEnv(env: NodeJS.ProcessEnv = process.env): void
{
  if (env.NODE_ENV !== "production") {
    return;
  }
  const result = ServerEnv.safeParse(env);
  if (!result.success) {
    throw new Error(`Missing required server environment variables: ${result.error.issues.map((issue) => issue.path[0]).join(", ")}`);
  }
}

let checked = false;
export function checkServerEnv(): void
{
  if (!checked) {
    validateServerEnv();
    checked = true;
  }
}
