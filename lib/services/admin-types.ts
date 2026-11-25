/**
 * Shapes the admin services return and the admin pages render. Plain data
 * (ISO strings, no Prisma types) so server components can pass them to client
 * components unchanged. Functions live in `admin.ts`; see
 * docs/launch/contract.md §7.
 */

export type FeatureStatus = "plus" | "waitlist";

export type PlanSource = "STORE" | "COMP" | "ADMIN";

export type Plan = {
  plus: boolean;
  source: PlanSource | null;
  expiresAt: string | null;
};

export type Role = "USER" | "ADMIN";

/** Who is acting in the admin. Resolved by `resolveAdmin` in lib/server/admin.ts. */
export type AdminActor = {
  userId: string;
  email: string;
};

export type AdminStats = {
  users: { total: number; new7d: number; active7d: number };
  meals7d: number;
  weighIns7d: number;
  ai: { today: number; last7d: number; failed7d: number };
  plus: { store: number; comp: number; admin: number };
  /** Every waitlist feature key, 0 when nobody joined. */
  waitlist: Record<string, number>;
};

export type AdminUserRow = {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  createdAt: string;
  /** Latest meal or weigh-in, null if they never logged. */
  lastLogAt: string | null;
  meals30d: number;
  plan: Plan;
};

export type AdminEntitlement = {
  id: string;
  source: "STORE" | "COMP";
  store: string | null;
  productId: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  note: string | null;
  createdAt: string;
};

export type AdminUserDetail = AdminUserRow & {
  profile: {
    sex: string;
    birthYear: number;
    heightCm: number;
    weightKg: number;
    goal: string;
  } | null;
  targetKcal: number | null;
  recentMeals: Array<{ id: string; title: string; kcal: number; occurredAt: string }>;
  entitlements: AdminEntitlement[];
  waitlist: string[];
};

export type ListUsersInput = { q?: string; cursor?: string; take?: number };
export type ListUsersResult = { users: AdminUserRow[]; nextCursor: string | null };

export type WaitlistRow = {
  id: string;
  email: string;
  feature: string;
  userId: string | null;
  createdAt: string;
};
export type ListWaitlistResult = { entries: WaitlistRow[]; counts: Record<string, number> };

/*
 * Signatures `lib/services/admin.ts` exports (all async, all take the actor first):
 *
 *   adminStats(admin): Promise<AdminStats>
 *   listUsers(admin, input: ListUsersInput): Promise<ListUsersResult>   // take default 50, max 200
 *   getUser(admin, id): Promise<AdminUserDetail>                        // NOT_FOUND if missing
 *   grantComp(admin, userId, note: string, expiresAt?: Date | null): Promise<void>
 *   revokeComp(admin, userId): Promise<void>
 *   setRole(admin, userId, role: Role): Promise<void>                   // CONFLICT when demoting yourself
 *   listWaitlist(admin, input: { feature?: string }): Promise<ListWaitlistResult>
 *   waitlistCsv(admin, feature?: string): Promise<string>
 *
 * And `lib/server/admin.ts`:
 *
 *   resolveAdmin(headers: Headers): Promise<AdminActor>   // UNAUTHORIZED no session, FORBIDDEN not admin
 *
 * And `lib/services/plans.ts`: FEATURES, FeatureKey, getPlan(userId), requirePlus(actor), isAdmin(user).
 */
