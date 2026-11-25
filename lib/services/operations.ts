export async function health(): Promise<{ ok: boolean; db: boolean }>
{
  try {
    const { db } = await import("@/lib/db");
    await db.$queryRaw`SELECT 1`;
    return { ok: true, db: true };
  } catch {
    return { ok: false, db: false };
  }
}

export function version(): { sha: string; env: string }
{
  return { sha: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev", env: process.env.VERCEL_ENV ?? "local" };
}
