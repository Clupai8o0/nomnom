# nomnom roadmap: Plus and the AI features (25 Nov 2026)

**Ship the free app first, then turn on Plus once Sync works, then open the AI waitlists one at a time.**
Plus can't go on sale until at least one Plus feature works: Apple (2.1, 3.1.1) rejects paying for features that aren't there yet.

## Phases

| # | Phase | What ships | Gate to start | Size |
|---|---|---|---|---|
| 0 | Launch (free) | Snap, describe, weigh-in, streak, targets; sign-up, delete account, AI consent; waitlist cards | Store checklist done | in this branch |
| 1 | Plus: Sync | Apple Health (iPhone) and Health Connect (Android) write meals and weight; Glow Up link (branch `mc/glowup-link`) | Phase 0 live; RevenueCat + store products set up | M |
| 2 | Plus: Connect to Claude | MCP server again (v1 had one): log a meal, read today, read the trend from Claude or ChatGPT. OAuth through Better Auth's MCP plugin. Plus only | Phase 1 live | M |
| 3 | AI: Read the label | Snap a nutrition panel or barcode; the number comes from the label, not a guess | Waitlist ≥ 50 or owner's call | S |
| 4 | AI: Say it | Hold to talk, "two eggs on toast and a flat white"; reuses the describe path | as above | S |
| 5 | AI: Coach | Once a week: your trend in one line and one thing to try. Never praises eating less; never a streak penalty | 4+ weeks of a user's data | M |
| 6 | AI: Patterns | Which days and meals move your weight, from your own log | 8+ weeks of data | M |

## Who pays for what

| Feature | Free | Plus |
|---|---|---|
| Snap / describe / weigh-in (Claude) | yes, 60 reads a day | same cap |
| Streak, XP, levels, targets | yes | yes |
| Sync | no | yes |
| Connect to Claude (MCP) | no | yes |
| Read the label, Say it | yes when out (they cut typing, which is the core loop) | yes |
| Coach, Patterns | no | yes (they cost a model call per user per week) |

## Running cost per user (Haiku 5.5, 14 Nov bake-off prices)

| Use | Cost |
|---|---|
| 3 photo reads a day | about $0.02 a month |
| Coach, weekly | about $0.01 a month |
| RevenueCat | free under $2.5k a month in sales, then 1% (check current pricing) |
| Store fee | 15% (small-business programs on both stores) |

So a $4.99 month nets about $4.20 and costs cents to serve. Prices here are suggestions; the store sets the final ones.

## The waitlist

- The phone shows every `waitlist` feature from the server (`lib/services/plans.ts` `FEATURES`), so adding an idea needs no app update.
- Joining stores the account email per feature; the admin dashboard shows counts and a CSV for the launch email.
- When a feature ships: change its status, email its list, and remove it from the waitlist cards in one deploy.
- Screens: `design/launch-screens.html` (Home card, Coming soon, Plus, Settings, Delete, Sign up, AI consent).

## Not planned

Ads, selling data, macro tracking, social feeds, a streak that breaks for eating too much.
