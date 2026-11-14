# nomnom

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
NOMNOM_FAKE_AI=1 NOMNOM_DEV_ACTOR=1 pnpm dev
```

| Command | Purpose |
|---|---|
| `pnpm typecheck && pnpm lint && pnpm test` | Server checks; tests need no database |
| `pnpm db:diff` | Compare configured database with schema; empty after deploy |
| `pnpm auth:schema` | Print Better Auth's generated Prisma models |

Use fake AI for local testing; it cannot activate in production. Real analysis
requires `ANTHROPIC_API_KEY`; `NOMNOM_AI_MODEL` overrides the default model.
Sign-up is disabled; seed creates the account. Sessions last 90 days.

Days roll over at 4am in the user's timezone. Meals and weigh-ins are
soft-deleted; request IDs prevent duplicate logs. See `AGENTS.md` for migration
rules and `PLAN.md` for the product plan. Do not use `prisma migrate dev`.
