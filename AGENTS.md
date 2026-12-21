<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# nomnom

A personal calorie tracker. You log by sending a photo to Claude; the web app is
for reading your numbers, not typing them in. Read `PLAN.md` for the phases.

## The one rule

**All logic lives in `lib/services`.** The tRPC router (`lib/server/routers`) and
the MCP endpoint (`app/api/mcp`) are both thin clients of it: a handler validates
its input and calls one service function. If a handler grows a second statement
of logic, move that logic into `lib/services` — the other front door needs it too.

## Things that will bite you

- **Macros are snapshot onto `EntryItem` at log time.** Never recompute a past
  entry from `Food`. Re-running an import must not rewrite a day you already logged.
- **Grams are canonical.** All arithmetic happens on `EntryItem.grams`, derived
  only in `lib/services/units.ts`. `quantityInput`/`unitInput` are for display.
- **An unresolvable portion fails loudly.** `grams = null`, `needsResolution = true`.
  Never invent a number.
- **Confidence is set by provenance**, in `deriveConfidence`. A model may lower
  it, never raise it.
- **Dates are local dates with a 4am rollover** (`lib/services/time.ts`). A 1:30am
  snack belongs to the night before.
- **Entries are soft-deleted.** Every query filters `deletedAt: null`.
- **Gamification rewards logging, never eating.** A streak must never break
  because someone went over their calories.
- **The review queue is unresolved items only**, never a confidence filter. Every
  photo estimate starts at MEDIUM and drops to LOW on any unit conversion, so
  filtering on confidence queues the whole log. `needsALookCount` on `DaySummary`
  and `listLowConfidence` must keep meaning the same thing.
- **Prisma `migrate dev` cannot be used.** The pg_trgm GIN index is hand-written
  SQL Prisma cannot model, so it reports permanent drift and offers only to wipe
  the database. Write migrations with `pnpm db:diff`, delete the `DROP INDEX
  "food_search_text_trgm_idx"` it emits at the top, then `pnpm db:deploy`.
- **Better Auth owns its own tables** and its Prisma adapter has two quirks: it
  stringifies JSON (so those columns are `String`, not `Json`) and writes `null`
  for unset arrays (so `lib/auth-db.ts` turns those back into `[]`). Regenerate
  the schema block with `pnpm auth:schema`, never by hand.
- **Google sign-in never creates an account.** `disableSignUp` on the provider
  covers the redirect flow; the `databaseHooks` user-create guard in
  `lib/auth.ts` covers Better Auth's ID-token path, which ignores that flag for
  Google. Remove the guard only if real sign-up is ever wanted.
  It links to the seeded user by email on first use, which only works because
  the seed sets `emailVerified: true` (Better Auth's `requireLocalEmailVerified`).
- Prisma 7: the connection URL lives in `prisma.config.ts` and the driver adapter
  (`lib/db.ts`), not in `schema.prisma`. The client generates to `lib/generated/prisma`.
- **`/` is the public landing page; the app lives at `/today`.** The landing is
  static — no session lookup, no database — which is only true because it never
  asks who you are. Do not add an auth check to it.
- **The waitlist is a third front door and obeys the one rule.** `app/actions.ts`
  is a server action: validate, call one service function, translate the error.
  It exists instead of a tRPC procedure because tRPC's context resolves an Actor
  and this is the one write made by a stranger.
- **The illustrations are generated, then traced.** `pnpm art` calls Gemini with
  a committed style reference (`art/reference.jpg`), quantises each result onto
  the token palette, traces it one colour at a time and writes
  `app/art/plates.tsx` with `var(--art-*)` fills — which is what makes the dusk
  theme recolour the pictures. Regenerating the reference changes the whole set;
  `--trace` re-derives the components from the committed rasters and calls nothing.
- **Discovery needs a rewrite for one document and a redirect for the others.**
  Better Auth registers `/.well-known/oauth-protected-resource` at the site root
  but the authorization-server and OIDC documents under its base path, and it
  matches on the *original* request URL — so a rewrite of those two answers 404
  while looking correct in the config. See the comment in `next.config.ts`.
