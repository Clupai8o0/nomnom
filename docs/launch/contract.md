# Launch build contract (25 Nov 2026)

What we are adding so nomnom can go on the App Store and Google Play as a
product with many users, paid features and an admin. Every builder codes
against this file. Read `AGENTS.md` first: all logic lives in `lib/services`,
route handlers validate and call one service function.

## 1. Accounts are open

- Anyone can make an account: email + password, Google, Apple.
  Remove `disableSignUp` (email and both social providers) and the
  `databaseHooks.user.create.before → false` lock in `lib/auth.ts`.
- Password minimum stays 12.
- Email/password sign-ups stay unverified until mailbox ownership is proved.
  There is no confirm-your-email link: a mail scanner opening it would verify
  a squatter's account and keep their password. With `RESEND_API_KEY` and
  `MAIL_FROM`, password reset links last one hour; a reset revokes every
  session under the user lock, then marks the email verified.
  Google/Apple can link to an unverified local email. When linking proves that
  email, atomically remove its password accounts and existing sessions, then
  mark it verified before Better Auth creates the new sign-in session.
  Require the provider's verified-email claim on every native/redirect path;
  returning social sign-ins retry any failed cleanup, and password-session
  creation rechecks the current credential under the same user-row lock.
  Changing a password requires a verified email, so a squatter's in-flight
  change cannot land after the owner's reset or revoke their new session.
- New users get `timezone` from the first request's `X-Timezone` (already done by
  `syncTimezone`) and `dayRolloverHour` 4.
- `NOMNOM_USER_EMAIL` and `actorForEmail` stay only for `prisma/seed.ts`.
- **Account deletion** (Apple 5.1.1(v), Google Play): `DELETE /api/v1/account`
  hard-deletes the user row; every table cascades. Body
  `{ confirm: "DELETE" }`. Returns `{ ok: true }`. This is the one real delete
  in the app; meals are still soft-deleted everywhere else.
  Before deletion, revoke stored Apple refresh tokens outside the transaction;
  revocation failure never blocks deletion.

## 2. No fake paths

Delete them; tests that need them mock instead (vitest `vi.mock`).

| Remove | Where |
|---|---|
| `fakeAi()` and its canned replies, `NOMNOM_FAKE_AI` | `lib/services/ai.ts`, `.env.example` |
| `NOMNOM_DEV_ACTOR` fallback in `resolveActor` | `lib/server/actor.ts`, `.env.example` |
| `devSignedIn` launch flag | `ios/nomnom/Core/Router.swift` |
| `exp://` trusted origins | `lib/auth.ts` (Expo Go is not how we test any more) |

Local testing signs in with a real local account (sign-up is open).

## 3. Data model (one migration, written with `pnpm db:diff`, see AGENTS.md)

```prisma
enum UserRole { USER ADMIN }
// User gains:
//   role UserRole @default(USER)

enum EntitlementSource { STORE COMP }

/// One row per grant of a paid feature set. Today the only key is "plus".
model Entitlement {
  id          String            @id @default(cuid())
  userId      String
  user        User              @relation(fields: [userId], references: [id], onDelete: Cascade)
  key         String            // "plus"
  source      EntitlementSource
  store       String?           // "app_store" | "play_store" (STORE only)
  productId   String?           // store product id (STORE only)
  expiresAt   DateTime?         // null = no end (COMP default)
  revokedAt   DateTime?
  note        String?           // COMP: why ("owner", "beta tester")
  grantedById String?           // COMP: admin user id
  createdAt   DateTime          @default(now())
  updatedAt   DateTime          @updatedAt
  @@unique([userId, key, source])
  @@map("entitlement")
}

/// RevenueCat webhook events already applied (idempotency).
model BillingEvent {
  id         String   @id           // RevenueCat event.id
  userId     String?
  type       String
  receivedAt DateTime @default(now())
  payload    Json
  @@map("billing_event")
}

/// People waiting for a feature that is not out yet.
model WaitlistEntry {
  id        String   @id @default(cuid())
  userId    String?
  user      User?    @relation(fields: [userId], references: [id], onDelete: Cascade)
  email     String
  feature   String   // see FEATURES below
  createdAt DateTime @default(now())
  @@unique([email, feature])
  @@map("waitlist_entry")
}

/// One row per Claude call, for the daily cap and the admin's cost view.
enum AiCallKind { MEAL_PHOTO MEAL_TEXT SCALE }
model AiCall {
  id        String     @id @default(cuid())
  userId    String
  user      User       @relation(fields: [userId], references: [id], onDelete: Cascade)
  kind      AiCallKind
  ok        Boolean
  localDate DateTime   @db.Date
  createdAt DateTime   @default(now())
  @@index([userId, localDate])
  @@index([userId, createdAt])
  @@map("ai_call")
}
```

Also: `Meal.clientRequestId` and `WeightLog.clientRequestId` change from global
`@unique` to `@@unique([userId, clientRequestId])` (two users must not collide).

## 4. Plans and features (`lib/services/plans.ts`)

```ts
export const FEATURES = {
  // live, paid
  sync:      { status: "plus",     title: "Sync",                 blurb: "Send meals and weights to Apple Health, Health Connect and Glow Up." },
  mcp:       { status: "plus",     title: "Connect to Claude",    blurb: "Log and ask about your day from Claude or ChatGPT." },
  // not out yet: waitlist
  coach:     { status: "waitlist", title: "Coach",                blurb: "A weekly read of your trend and one thing to try." },
  voice:     { status: "waitlist", title: "Say it",               blurb: "Log a meal by talking." },
  label:     { status: "waitlist", title: "Read the label",       blurb: "Snap a nutrition panel or barcode for an exact number." },
  insights:  { status: "waitlist", title: "Patterns",             blurb: "Which days and meals move your weight." },
} as const;
export type FeatureKey = keyof typeof FEATURES;
```

- `getPlan(userId)` → `{ plus: boolean, source: "STORE" | "COMP" | "ADMIN" | null, expiresAt: string | null }`.
  Plus is true if the user is ADMIN, or has an Entitlement with `key="plus"`,
  `revokedAt=null` and (`expiresAt=null` or in the future).
- `requirePlus(actor)` throws `ServiceError("FORBIDDEN", "This is part of nomnom Plus.")`.
  Nothing calls it yet (sync and MCP are not built); it exists for them.
- `isAdmin(user)` = `role === "ADMIN"`, or `emailVerified === true` and email
  (lowercased) in `NOMNOM_ADMIN_EMAILS` (comma list). Every caller loads
  `emailVerified`; an unverified password sign-up cannot claim an admin email.

## 5. Errors

`ApiErrorCode` gains `FORBIDDEN` (403) and `RATE_LIMITED` (429). Both apps
decode `code` as a string and show `message`, so old builds are safe.

## 6. AI daily cap

Every `analyzeMeal` / `readWeight` call counts the user's `AiCall.createdAt`
rows over the last 24 hours. The count and reservation hold a user-row lock,
so concurrent calls cannot exceed `NOMNOM_AI_DAILY_LIMIT` (default 60).
Changing `X-Timezone` cannot reset the cap. At the cap, throw `RATE_LIMITED`
with "You've hit the limit of N AI reads in 24 hours. Try again when an earlier
read is more than 24 hours old." Admins are exempt. Each call writes one
`AiCall` row (`ok` false when Claude failed); `localDate` remains for reporting.
`GET /api/v1/me` uses the same rolling count for `aiToday`.
Never count a cached/idempotent replay.

## 7. Routes

Phone API (`app/api/v1`, `jsonRoute`, wire types in `lib/contract.ts`):

| Method + path | Request | Response |
|---|---|---|
| `GET /api/v1/me` | – | `MeView` |
| `POST /api/v1/email/code` | – | `EmailCodeSent`: `{ verified: boolean; sent: boolean; retryAfterSeconds: number }` |
| `POST /api/v1/email/confirm` | `ConfirmEmailRequest`: `{ code: string }` (6 digits) | `ConfirmEmailResponse`: `{ verified: true }` |
| `DELETE /api/v1/account` | `{ confirm: "DELETE" }` | `{ ok: true }` |
| `POST /api/v1/apple/token` | `AppleTokenRequest`: `{ authorizationCode: string }` (trimmed, 1–4096 chars) | `AppleTokenResponse`: `{ ok: true; stored: boolean }` |
| `GET /api/v1/waitlist` | – | `{ joined: FeatureKey[] }` |
| `POST /api/v1/waitlist` | `{ feature: FeatureKey }` | `{ joined: FeatureKey[] }` (idempotent, uses the account email) |

After native Apple sign-in, send the one-time authorization code to
`/api/v1/apple/token`. The server exchanges it with Apple, checks the returned
subject against the signed-in user's Apple account and stores its refresh
token for deletion. `stored: false` means revocation is not configured or the
user has no Apple account. Apple exchange failures use `INVALID_INPUT`;
a mismatched subject uses `FORBIDDEN`.

Email codes require the account's signed-in session. Codes live 10 minutes;
sends have a 60-second cooldown and a five-send rolling 24-hour cap. A new
code replaces the old one; five wrong guesses burn it. Already verified
accounts return success without sending or checking a code. With mail off,
sending returns `FORBIDDEN`; delivery failures return `AI_UNAVAILABLE` (503).
Expired codes return `INVALID_INPUT`; the fifth wrong guess and the send cap
return `RATE_LIMITED`. See [email-code.md](email-code.md) for exact messages
and storage rules. Email-link verification stays disabled.

```ts
MeView = {
  user: { id: string, email: string, name: string | null, role: "USER" | "ADMIN", emailVerified: boolean },
  confirmEmail: boolean,  // unverified and mail is enabled
  plan: { plus: boolean, source: "STORE" | "COMP" | "ADMIN" | null, expiresAt: string | null },
  features: Array<{ key: FeatureKey, title: string, blurb: string,
                    status: "plus" | "waitlist", unlocked: boolean, joined: boolean }>,
  aiToday: { used: number, limit: number | null },  // rolling 24h; null limit for admins
}
```

Billing webhook (not `jsonRoute`: no session; its own auth):

| `POST /api/billing/revenuecat` | RevenueCat webhook v1 JSON | `200 {ok:true}` |
|---|---|---|

- Auth: header `Authorization` must equal `Bearer ${REVENUECAT_WEBHOOK_SECRET}`
  (constant-time compare). Missing env → 503, wrong → 401.
- Production requires `REVENUECAT_API_KEY` (secret v1 REST API key); unset → 503.
- Collect `app_user_id`, `original_app_user_id`, `aliases`, `transferred_from`
  and `transferred_to`, discard `$RCAnonymousID:` identities and resolve the
  existing nomnom user ids in one query.
- For every known id, fetch `GET https://api.revenuecat.com/v1/subscribers/{id}`
  with `Authorization: Bearer ${REVENUECAT_API_KEY}` and an 8-second timeout.
  Reconcile from `subscriber.entitlements.plus`, regardless of event type or
  delivery order. Sandbox purchases count, including App Review purchases.
- Plus is active with a null `expires_date` (lifetime), or when the later of
  `expires_date` and `grace_period_expires_date` is in the future. Upsert only
  STORE `plus`: set that expiry (null for lifetime), clear `revokedAt`, and
  copy `product_identifier` and its store from `subscriptions` or
  `non_subscriptions`. Missing/expired Plus revokes an existing STORE row;
  it never creates an inactive row or touches COMP grants.
- Serialize billing/deletion and record `BillingEvent` only after every
  reconciliation succeeds, in the same transaction. API failures return 500
  with no event recorded so RevenueCat retries. Duplicate `event.id` returns
  200 without another API request. No known user → record and acknowledge 200.
- Logic in `lib/services/billing.ts`; the route only checks the header, parses
  JSON and calls `applyRevenueCatEvent(payload)`.

Admin (`lib/services/admin.ts`; every function takes an `AdminActor` from
`resolveAdmin(headers)` which throws UNAUTHORIZED / FORBIDDEN):

| Function | Does |
|---|---|
| `adminStats()` | users total, new 7d, active 7d (logged anything), meals 7d, weigh-ins 7d, AI calls today + 7d + failures 7d, Plus users by source, waitlist count by feature |
| `listUsers({ q, cursor, take })` | email/name search, newest first; each: id, email, name, role, createdAt, lastLogAt, meals30d, plan |
| `getUser(id)` | the above + profile, target, last 10 meals (title, kcal, when), entitlements, waitlist |
| `grantComp(admin, userId, note, expiresAt?)` | upsert COMP `plus`, `revokedAt=null`, `grantedById` |
| `revokeComp(admin, userId)` | set `revokedAt=now` on the COMP row |
| `setRole(admin, userId, role)` | can't demote yourself |
| `listWaitlist({ feature? })` | entries newest first + counts by feature |
| `waitlistCsv(feature?)` | `email,feature,joined_at` |

## 8. Admin dashboard (web, `app/admin`)

- Server components call the admin services directly (no API hop); mutations
  are server actions that validate and call one service function.
- `/admin/sign-in`: email + password through Better Auth's web client
  (`better-auth/react`), then redirect to `/admin`. Non-admins see
  "This account isn't an admin." and a sign-out link.
- `/admin` overview tiles; `/admin/users` (search, table); `/admin/users/[id]`
  (plan card with **Give Plus free** / **Take it back**, note field, role);
  `/admin/waitlist` (counts per feature, table, CSV download).
- `robots: noindex`. No public link to it.
- Look: the app's tokens (leaf green `#3B7529` accent, lemon `#F2C63D`,
  warm paper ground, Nunito Sans body, Fredoka headings, radius 16, no pills,
  few dividers). Light and dark.

## 9. Website pages the stores need (`app/(site)`)

`/` (one screen: what it is, store badges, waitlist teaser), `/privacy`,
`/terms`, `/support` (email link), `/delete-account` (how to delete in the
app, plus an email route for people who no longer have it). Static. No
session lookup on these pages.

## 10. Phone apps (both)

| Screen | What |
|---|---|
| Sign in | adds "Create an account" (email, password ×1 with show toggle, 12+ chars). Google/Apple already create accounts once the server allows it. |
| Settings → Account | email shown; **nomnom Plus** row (status, Upgrade or Manage); **Delete account** (type DELETE to confirm, then sign out) |
| Paywall | from the Plus row: what Plus gives (`features` with status `plus`), price from the store, Subscribe, Restore. Hidden when the RevenueCat key is not set. |
| Coming soon | from Settings and a card on Home: `features` with status `waitlist`, each with **Join the waitlist** / **You're on the list** |

RevenueCat: Expo `react-native-purchases`; iOS Swift `RevenueCat` (SPM).
Keys: `EXPO_PUBLIC_RC_ANDROID_KEY`, `EXPO_PUBLIC_RC_IOS_KEY`; Swift reads
`NOMNOM_RC_KEY` from Info.plist. Entitlement id in RevenueCat: `plus`. After
sign-in call `logIn(user.id)`; on sign-out `logOut()`. The server is the source
of truth: after a purchase, refetch `GET /me` (poll up to 10 s for the webhook).

## Env (new)

| Var | Where | Notes |
|---|---|---|
| `RESEND_API_KEY`, `MAIL_FROM` | Vercel | Resend key and verified sender; optional |
| `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | Vercel | Sign in with Apple key for token exchange and revocation; optional |
| `NOMNOM_ADMIN_EMAILS` | Vercel | comma list, the owner's email |
| `NOMNOM_AI_DAILY_LIMIT` | Vercel | default 60 |
| `REVENUECAT_WEBHOOK_SECRET` | Vercel + RevenueCat dashboard | random 32+ chars |
| `REVENUECAT_API_KEY` | Vercel | RevenueCat secret v1 REST API key; required in production |
| `EXPO_PUBLIC_RC_ANDROID_KEY`, `EXPO_PUBLIC_RC_IOS_KEY`, `NOMNOM_RC_KEY` | app builds | RevenueCat public SDK keys |
