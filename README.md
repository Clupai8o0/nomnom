# nomnom

> **Archived on 21 December 2026.** nomnom is retired: I now log meals by
> chatting with an AI assistant bot, so the app had no job left. The live app
> at nomnom.clupai.com and its database are shut down, and nothing here is
> maintained. The write-up is in the Tempo case study:
> https://samridhlimbu.com/projects/tempo#nomnom
>
> - `main` is the last version (v2): an Expo app for Android, a native SwiftUI
>   iPhone app in `ios/`, and a Next.js JSON API.
> - The August web app with its Claude MCP connector is in history up to
>   commit `179d6d49`.
> - Branches under `archive/` hold work that was never merged.

Photo meal and scale logging for the Expo phone app. This project serves JSON
at `/api/v1` and Better Auth at `/api/auth`; the phone app lives in `mobile/`.

All product logic lives in `lib/services`. Routes validate the fixed shared
contract in `lib/contract.ts` and call one service. Photos are analyzed by
Claude and never stored. XP, levels and forgiving streaks reward logging only.

## Local API

```sh
pnpm install
cp .env.example .env # set local Postgres, auth secret and account credentials
pnpm db:generate
pnpm db:deploy
pnpm db:seed
pnpm dev
```

| Command | Purpose |
|---|---|
| `pnpm typecheck && pnpm lint && pnpm test` | Server checks; tests need no database |
| `pnpm db:diff` | Compare configured database with schema; empty after deploy |
| `pnpm auth:schema` | Print Better Auth's generated Prisma models |

Analysis needs `ANTHROPIC_API_KEY`; `NOMNOM_AI_MODEL` overrides the default
model. Anyone can sign up; `NOMNOM_ADMIN_EMAILS` names the admins. Sessions last
90 days. Release status and store steps: `docs/launch/`.

Days roll over at 4am in the user's timezone. Meals and weigh-ins are
soft-deleted; request IDs prevent duplicate logs. See `AGENTS.md` for migration
rules and `PLAN.md` for the product plan. Do not use `prisma migrate dev`.
