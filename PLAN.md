# nomnom v2 — plan

**A phone app. Snap every meal, snap the scale every morning, keep the streak.**

Rewritten 2026-11-12 from the web + Claude-connector version (git tag history
before `mc/need-to-fully-change-and-revamp-this-one-7f421d` has it all).

## The loop

1. Open the app. One big button: **Snap a meal**.
2. Take the photo. The server asks Claude what is on the plate and how many
   calories, plus up to three tap-to-answer questions ("Any oil or butter?").
3. Answers adjust the number by arithmetic. Tap **Log it**. Done in ~10 s.
4. Once a day: **Weigh in** — photo of the scale, Claude reads the number, confirm.
5. Every log earns XP and keeps the streak. Levels go up. Nothing is ever lost
   for eating a lot.

## Shape

| Part | What | Where |
|---|---|---|
| Phone app | Expo (SDK 58) + expo-router, Android and iOS | `mobile/` |
| API | Next.js route handlers on Vercel `syd1`, no pages | `app/api/` |
| Logic | Service functions, one per action | `lib/services/` |
| Contract | zod schemas shared by both sides | `lib/contract.ts` |
| Data | Neon Postgres (Sydney) + Prisma 7 | `prisma/` |
| Auth | Better Auth email + password, Expo plugin, sign-up off | `lib/auth.ts` |
| AI | Claude (`claude-haiku-5-5`, low effort, no thinking: speed first) via `@anthropic-ai/sdk` | `lib/services/ai.ts` |

## Build

- [x] Strip the web UI, landing, MCP connector, USDA database, barcode scan
- [x] Contract (`lib/contract.ts`)
- [ ] Schema: `meal` table, weigh-in source, backfill old entries, drop food tables
- [ ] Services: analyze, log/update/delete meal, read/log weight, today, progress, target
- [ ] Routes under `/api/v1`, Better Auth Expo plugin
- [ ] Tests: progress maths (XP, levels, streak), meal arithmetic, 4am rollover
- [x] Mobile: sign in, home, snap → confirm, weigh in, edit a meal, settings
- [ ] Run on the Android emulator end to end against a local server
- [ ] Deploy API (needs `ANTHROPIC_API_KEY` on Vercel) and build the app with EAS

## Locked decisions

| Decision | Why |
|---|---|
| The app calls Claude, not the Claude app | One tap from camera to logged; the connector needed you to open another app and type |
| Questions carry their own calorie deltas | Answering is arithmetic, so confirming is instant and costs no second model call |
| The model's number is a guess, and is labelled one | Speed over precision was the brief; the trend is what matters, and the bias stays constant |
| Photos stay on the phone | The server stores numbers only. No blob storage, nothing sensitive at rest |
| Gamify logging, never eating | A streak that breaks on a big dinner punishes the wrong thing. Nothing in `progress` reads a calorie |
| Never miss twice | One blank day is a warning, not a reset |
| Levels from XP, derived not stored | Delete a meal and its XP goes with it; no counter to drift |
| Days roll over at 4am, Australia/Melbourne | A 1:30am snack belongs to the night before |
| Soft delete | `deletedAt`, never a real delete |
| Sign-up disabled | One account, made by `pnpm db:seed` |
| Online only | No offline queue |

## Not in v1

Macros, barcode scan, food database, Apple Health, meal photos in the cloud,
multi-user, notifications.

## Commands

| | |
|---|---|
| `pnpm dev` | run the API on :3000 |
| `pnpm test` | maths tests, no database |
| `pnpm db:deploy` | apply migrations |
| `pnpm db:seed` | make the one account |
| `cd mobile && npx expo start` | run the app |

## Where it lives

| | |
|---|---|
| API | https://nomnom.clupai.com/api/v1 |
| Repo | https://github.com/Clupai8o0/nomnom (private, pushes deploy) |
| Postgres | Neon `nomnom`, aws-ap-southeast-2 |
