<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# nomnom v2

An Expo phone app with a Next.js JSON API. Read `PLAN.md` for the product.

## The one rule

**All product logic lives in `lib/services`.** Routes authenticate, validate and
call one service. `lib/contract.ts` is the fixed wire contract shared with
`mobile/`; keep it independent of server code. Server changes stay outside `mobile/`.

## Things that will bite you

- Dates use the user's timezone and **4am wall-clock rollover**, including DST.
  Compute `localDate` at write time with `lib/services/time.ts`.
- Meals and weigh-ins are soft-deleted. Every ledger query filters `deletedAt: null`.
  A deleted log still reserves its `clientRequestId`; retries must not resurrect it.
- **Rewards count logging, never calories or kilograms.** Progress is derived
  from counts; one blank day is forgiven, two break the streak. Deletes remove XP.
- Logging transactions lock the user row so concurrent taps cannot double-award XP.
  Keep before/after progress and the write in that transaction.
- Photos are never stored. Only `lib/services/ai.ts` calls Claude. There is no
  fake AI and no dev actor any more: local runs use a real `ANTHROPIC_API_KEY`
  and a real sign-in. Each user gets `NOMNOM_AI_DAILY_LIMIT` reads (default 60)
  in any rolling 24 hours; admins are exempt.
- **Anyone can make an account**: email and password, Google, or Apple (iPhone).
  An email sign-up is unverified until the user types the 6-digit code we
  email (`lib/services/email-code.ts`, `docs/launch/email-code.md`). The code
  only works from that account's own session, so it never verifies a squatter;
  there is no confirm link, on purpose. A password reset (mail via Resend) also proves it: admin-by-email (`NOMNOM_ADMIN_EMAILS`) needs `emailVerified`,
  and when Google or Apple signs in to an unverified account with the same
  email, the provider has proven it, so the password and old sessions are
  dropped (`lib/auth.ts`). Both apps use Google's redirect flow through
  `expo-authorization-proxy`. Apple is iPhone only: the native app sends Apple's
  ID token, so there is no Services ID or secret. `APPLE_SIGN_IN=1` on the server
  turns it on; the paid team (QL7UNKBS7B) carries the entitlement.
- `DELETE /api/v1/account` hard-deletes the user and everything they own. Store
  subscriptions are not cancelled by it; the app says so.
- **Plans** (`lib/services/plans.ts`): Free, or Plus from a store purchase
  (RevenueCat webhook → `Entitlement` STORE row, reconciled from RevenueCat's
  API) or an admin grant (COMP row). Admins get Plus. Features marked `waitlist`
  show as "Coming soon" cards in both apps, straight from `GET /api/v1/me`.
- **Admin** lives at `/admin` (web, same sign-in). An admin is `role = ADMIN` or
  a verified email in `NOMNOM_ADMIN_EMAILS`. It lists users, grants or revokes
  free Plus, sets roles and exports waitlists.
- Spec for all of the launch work: `docs/launch/contract.md`; plan for Plus and
  the AI features: `docs/launch/roadmap.md`; screens: `design/launch-screens.html`.
- Better Auth owns its core tables. After plugin changes, use `pnpm auth:schema`
  to regenerate their Prisma block. Expo needs no OAuth tables or list-field shim.
- Prisma 7 URLs live in `prisma.config.ts` and `lib/db.ts`; the client generates
  to `lib/generated/prisma`. `DIRECT_URL` overrides the migration datasource.
- **Do not use `prisma migrate dev`.** The trgm index and extension are gone,
  so their permanent drift is gone too; resets still risk data. Write reviewed SQL,
  use `pnpm db:deploy`, then verify `pnpm db:diff` is empty.
- The fixed error enum has no internal-error code. Unexpected failures use
  `AI_UNAVAILABLE` with HTTP 500 and a generic message; explicit AI failures use 503.

## The phone app (`mobile/`)

- Expo SDK 58, expo-router in `mobile/src/app`. Read `mobile/AGENTS.md` before
  touching an Expo API; install with `npx expo install`, never a bare `npm install`.
- `mobile/` is its own npm project. React is pinned to 19.3.0, which makes npm
  need `--legacy-peer-deps`, and that flag **skips peer dependencies**. Better
  Auth's client needs `@better-auth/core` and `better-call` as real dependencies;
  they are pinned in `mobile/package.json` to the server's version. If the bundle
  says "Unable to resolve module", a peer went missing.
- The app imports `lib/contract.ts` with `import type` only. A value import would
  pull zod and the server's path aliases into the bundle.
- Meal photos stay on the phone (`mobile/src/lib/photos.ts`); the server sees a
  768 px copy and keeps numbers only.
- `expo-camera` is patched (`mobile/patches/`, applied by `postinstall`) to add
  `focusAt` for tap-to-focus. Expo Go ships its own native camera, so there a
  tap shows the ring but focus stays continuous; it really moves only in a dev
  or EAS build. Re-make the patch if you bump expo-camera.
- Android's share sheet sends photos into the app: `mobile/plugins/with-share-intent.js`
  turns the share into `nomnom://share?uri=<content uri>`, and `src/app/share.tsx`
  copies the photo into the cache and hands it to the meal flow. Needs a prebuild.
  On iPhone a share extension (`ios/nomnomShare`) files the photo in the app
  group and opens `nomnom://share`; `ios/README.md` has the details.
- The phone sends `X-Timezone` on every call; the server moves the account's
  timezone to match, so `localDate` follows the traveller.
- Local run: `pnpm dev -H 0.0.0.0` with a real `ANTHROPIC_API_KEY` in `.env`,
  then build the app against `http://10.0.2.2:3000` (Android emulator) or
  `http://127.0.0.1:3000` (iOS simulator) and sign up. `mobile/.maestro/log-day.yaml`
  walks sign-up, a described meal, the waitlist and account deletion.
- Typecheck and lint the app separately: `cd mobile && npx tsc --noEmit && npx expo lint`.
- **There are two phone apps.** `mobile/` (Expo, Android) and `ios/` (native
  SwiftUI). `ios/nomnom/Core/Contract.swift` is a hand copy of `lib/contract.ts`
  and `Core/XP.swift` of the XP rule: a contract change lands in both apps.
  See `ios/README.md`.
