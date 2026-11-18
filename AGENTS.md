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
- Photos are never stored. Only `lib/services/ai.ts` calls Claude. Fake AI and
  the dev actor require `=1` and are ignored in production.
- **Google sign-in never creates an account.** `disableSignUp` covers the
  redirect flow; the `databaseHooks` user-create guard in `lib/auth.ts` covers
  the ID-token path, which ignores that flag for Google. It links to the seeded
  user by email, which works because the seed sets `emailVerified: true`.
  Both apps use the redirect flow through `expo-authorization-proxy`.
  Apple follows the same rule, iPhone only: the native app sends Apple's ID
  token, so there is no Services ID or secret. `APPLE_SIGN_IN=1` on the server
  turns it on; the paid team (QL7UNKBS7B) carries the entitlement.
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
- Local run: `NOMNOM_FAKE_AI=1 NOMNOM_DEV_ACTOR=1 pnpm dev`, then in `mobile/`
  `npx expo start --port 8082` and open `exp://10.0.2.2:8082` in Expo Go on the
  Android emulator. The dev actor skips sign-in; open `/sign-in` by deep link to
  see it. `mobile/.maestro/log-day.yaml` walks the whole loop.
- Typecheck and lint the app separately: `cd mobile && npx tsc --noEmit && npx expo lint`.
- **There are two phone apps.** `mobile/` (Expo, Android) and `ios/` (native
  SwiftUI). `ios/nomnom/Core/Contract.swift` is a hand copy of `lib/contract.ts`
  and `Core/XP.swift` of the XP rule: a contract change lands in both apps.
  See `ios/README.md`.
