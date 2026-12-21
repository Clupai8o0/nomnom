# nomnom — build plan

**What it is:** a calorie tracker you log by sending a photo to Claude on your phone.
The web app is for reading your numbers, not typing them in.

**Core rule:** all logic lives in `lib/services`. The tRPC router and the MCP endpoint
are both thin callers of it. A tool handler validates input and calls a service. Nothing else.

---

## Phases

| # | Phase | Ships | Done when |
|---|-------|-------|-----------|
| 0 | Scaffold | Next.js + TS + Prisma + tRPC, local Postgres | ✅ done |
| 1 | Data | Migration, pg_trgm index, USDA import script | ✅ done — 8,114 foods, 14.8k portions, 3–25 ms search |
| 2 | Services | Every function implemented + tested | ✅ done — `pnpm smoke` logs, reads, corrects, deletes |
| 3 | MCP | `/api/mcp` + OAuth, connected to Claude mobile | ✅ built — live; connector not yet added |
| 4 | Read UI | Today screen, 14-day trend, entry list | ✅ built — installable, both themes |
| 5 | Write UI | Edit, correct, delete, barcode scan | ✅ built — two taps to fix a portion |
| 6 | Landing | Public page + illustration set | ✅ built — `/` is public and static |

**Next: deploy.** Everything is built and passes locally. What is not answered is
whether logging by photo actually sticks, and that question needs the connector on
a real phone for a fortnight — not more code.

---

## Phase 0 — Scaffold

- [x] `create-next-app` (App Router, TS, Tailwind off — we use the token layer)
- [x] Prisma + `DATABASE_URL` → local Postgres `nomnom_dev`
- [x] tRPC v11 wired: `/api/trpc/[trpc]`, server caller, React Query client
- [x] `lib/design/tokens.css` imported globally, Google Fonts linked
- [x] `resolveActor()` seam stubbed — one file owns "who is this request"

## Phase 1 — Data

- [x] `prisma migrate dev --name init`
- [x] Raw migration: `pg_trgm` extension + GIN index on `Food.searchText`
- [x] Download USDA Foundation + SR Legacy JSON
- [x] `scripts/import-usda.ts` — re-runnable, upserts on `(source, externalId)`, writes `ImportRun`
- [x] Backfill `FoodPortion` from USDA `foodPortions` ("1 medium" = 118 g)
- [x] Sanity: search "chicken breast" returns something sane, ranked

## Phase 2 — Services

Order matters — each one is used by the next.

- [x] `units` — `resolveGrams`, `computeNutrients`, `deriveConfidence`
- [x] `foods` — `searchFoods`, `lookupBarcode`, `getFood`
- [x] `history` — `getPersonalPortion`, `getMyUsuals`, `getRecentFoods`
- [x] `entries` — `logMeal`, `correctEntry`, `deleteEntry`, `listLowConfidence`
- [x] `day` — `getDay`, `getRange`
- [x] `momentum` — `getMomentum`
- [x] `targets` / `weight`
- [x] Vitest on the arithmetic: gram conversion, macro snapshot, day rollover at 4am

### Left over from Phases 1–2

- [ ] `isWholeFood` is true for every USDA row — SR Legacy carries branded items
      with no brand field, so the flag currently earns nothing in ranking.
- [ ] Search ranking is hand-tuned in `lib/services/foods.ts`; revisit once there
      is real logging history to rank against.

## Phase 3 — MCP

- [x] Better Auth + MCP plugin (OAuth 2.1 — Claude mobile has no API-key field)
- [x] Dynamic client registration, PKCE, one `food` scope, `/login` + `/consent`
- [x] `/api/mcp` Streamable HTTP, 10 tools, each a validate-and-call
- [x] Tool descriptions written as instructions to the model
- [x] `log_meal` returns the momentum line so the reward lands in the chat
- [x] `pnpm mcp:check` — register, sign in, consent, token, log, delete
- [x] Deployed: Vercel (syd1) + Neon (aws-ap-southeast-2), both in Sydney
- [ ] Add the connector in Claude on the phone

### Where it lives

| | |
|---|---|
| App | https://nomnom.clupai.com |
| Connector | https://api.nomnom.clupai.com/mcp |
| Repo | https://github.com/Clupai8o0/nomnom (private, pushes deploy) |
| Postgres | Neon `nomnom`, aws-ap-southeast-2 |
| Functions | Vercel `syd1` — same city as the database, so a query is a hop, not an ocean |

Production env: `DATABASE_URL` (pooled), `DIRECT_URL` (unpooled, migrations only),
`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `API_URL`, and optionally
`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` for "Continue with Google" (redirect URI
`https://nomnom.clupai.com/api/auth/callback/google`). `NOMNOM_DEV_ACTOR` is **not** set
and must never be — it is the local-only bypass for the login page. `NOMNOM_USER_EMAIL`
is not set either: nothing at runtime reads it, only the seed and the CLI scripts do.

Two hosts, because only one of the three API surfaces could move. `/api/auth` and
`/api/trpc` authenticate with a session cookie, and a cookie crosses a subdomain
boundary only by being widened to cover every host under it. MCP is bearer-only, so it
moved and took its RFC 9728 document with it; the document names the authorization
server back on the app host, which is what that document is for.

Seeding production, from a laptop — the password is typed, never stored:

```zsh
read -rs "p?password: " && DATABASE_URL="$(the Neon URL)" NOMNOM_PASSWORD="$p" pnpm db:seed && unset p
```

## Phase 4 — Read UI

- [x] Today: big number, remaining, macro tiles, entry rows with source chips
- [x] Momentum block: votes cast, days logged, streak pips on real dates
- [x] 14-day chart — bars are the days, the line is the 7-day average
- [x] PWA manifest, generated icons, installable, both themes
- [x] Sign in / sign out

Left for Phase 5, because they are edits rather than reads: setting a target from
the web app, and the "needs a look" queue.

## Phase 5 — Write UI

- [x] Tap an entry to fix it: amount, unit, swap the food, drop an item, delete
- [x] `/review` — items with no weight behind them
- [x] `/scan` — BarcodeDetector, ZXing fallback, Open Food Facts on a miss
- [x] `/settings` — daily target, weight log with trend line, sign out
- [x] tRPC client wired for the browser; reads stay server-rendered

A correction is re-sourced as MANUAL by the service, so your own number outranks
anything the model estimated — the chip on the row flips from Estimated to Entered.

## Phase 6 — Landing

- [x] Five bands: what it is, the step it deletes, how the number is made, what
      you open it for, the list
- [x] `/` is public and static; the app moved to `/today`; PWA starts there
- [x] Waitlist — one table, two columns, a server action, a honeypot
- [x] Illustration set from one committed style reference, traced to SVG so the
      dusk theme recolours it
- [x] Link preview, robots, `pnpm waitlist` to read the list from the terminal

The illustrations are the only generated thing in the repo that is also an
artefact: `art/*.jpg` are committed so `pnpm art -- --trace` can re-derive
`app/art/plates.tsx` without calling anything.

While checking discovery still worked, found that two of the three well-known
rewrites in `next.config.ts` had never fired — Better Auth matches on the original
request URL, so a rewrite of a document served under its base path answers 404.
They are redirects now, and all five discovery URLs resolve.

---

## Commands

| | |
|---|---|
| `pnpm dev` | run the app |
| `pnpm mcp:check` | prove the whole OAuth + MCP path against a running server |
| `pnpm test` | arithmetic tests (no database) |
| `pnpm smoke` | end-to-end against the dev database |
| `pnpm waitlist` | read the waitlist; there is no screen for it |
| `pnpm art` | draw anything missing in `art/`, then trace `app/art/plates.tsx` |
| `pnpm data:fetch` | download USDA bulk JSON into `data/usda` |
| `pnpm import:usda` | import it (re-runnable) |
| `pnpm tsx scripts/search-check.ts "olive oil"` | eyeball search quality |
| `pnpm db:studio` | browse the database |
| `pnpm db:diff` | draft the next migration (then delete its `DROP INDEX` line) |
| `pnpm db:deploy` | apply migrations |
| `pnpm auth:schema` | regenerate the Better Auth block of the schema |

## Locked decisions

| Decision | Why |
|---|---|
| Macros copied onto each entry item | A food-DB re-import must never rewrite a day you already logged |
| Grams are canonical | All arithmetic on grams; the unit you typed is kept only for display |
| `grams` may be null | An unresolvable portion fails loudly instead of guessing |
| Your own median portion wins | Beats the model's gram guess, which is the biggest error source |
| Usuals return whole past meals | One call re-logs dinner; no recipe tables needed |
| Confidence set by the service | The model may lower it, never raise it |
| Soft delete | `deletedAt`, never a real delete |
| Gamify logging, never eating | A streak that breaks on a big dinner punishes the wrong thing |
| No meal-type grid | You skip lunch; the day is a total and a 7-day average |
| Online only | No offline queue |
| The review queue is unresolved items only | Every photo estimate is MEDIUM and drops to LOW on any unit conversion, so filtering on confidence would queue the entire log and teach you to ignore the badge |
| Open Food Facts is fetched on a barcode miss, then cached | Search stays local; a packet nobody has scanned has no local answer to give |
| One OAuth scope, `food` | Read-only access to a food log is a choice nobody wants to make |
| Sign-up disabled | One account, made by the seed. Nothing to attack. |
| The landing page is `/`, the app is `/today` | A shareable link should be the pitch; the home-screen icon should be your day. Splitting them keeps the public page static, with no session lookup and no database |
| Illustrations are traced to tokens, not shipped as images | Flat colour with no texture traces losslessly, and `var(--clay)` recolours itself in the dusk theme — which no PNG can do |
| The waitlist table has two columns | An address and when it arrived is the whole question the list exists to ask. Nothing else is worth keeping |
| A server action, not a tRPC procedure | tRPC's context resolves an Actor; this is the one write made by a stranger, and a form that posts works before JavaScript arrives |

## Not in v1

Recipes, multi-user sharing, Apple Health, exercise, water, micronutrient targets.
