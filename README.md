# nomnom

A calorie tracker with one user. You log a meal by sending Claude a photo of it;
the web app is where you read the numbers back.

The logging happens in the Claude app over a remote MCP server. Claude says what
is on the plate, a local USDA database supplies the calories, and code does the
arithmetic — the model is never asked to do maths. If you have logged a food
before, your own median portion beats the model's gram estimate.

## The one rule

All logic lives in `lib/services`. The tRPC router (`lib/server/routers`), the
MCP endpoint (`app/api/mcp`) and the landing page's server action
(`app/actions.ts`) are thin clients of it: a handler validates its input and
calls one service function.

`AGENTS.md` has the things that will bite you. `PLAN.md` has the build order and
the decisions, with the reasoning.

## Running it

```sh
pnpm install
cp .env.example .env          # fill in DATABASE_URL and BETTER_AUTH_SECRET
pnpm db:deploy                # migrations, including the pg_trgm index
pnpm data:fetch && pnpm import:usda
pnpm db:seed                  # the one account
pnpm dev
```

| | |
|---|---|
| `pnpm test` | arithmetic — gram conversion, macro snapshots, the 4am rollover |
| `pnpm smoke` | end to end against the dev database |
| `pnpm mcp:check` | the whole OAuth + MCP path against a running server |
| `pnpm art` | redraw the illustrations, then trace them back onto the tokens |
| `pnpm waitlist` | read the landing page's list |
