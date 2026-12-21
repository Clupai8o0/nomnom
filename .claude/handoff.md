# Google sign-in handoff (18 Nov 2026)

Branch `mc/setup-google-auth-a35bd2` (off main). Staged, not committed. **Parked (owner, 18 Nov 2026): wait for v2 to land, then port.**
Full diff saved as `.claude/google-auth.patch` in case this worktree goes.

## Done
- `lib/auth.ts`: Google provider (on only when GOOGLE_CLIENT_ID + SECRET set), `disableSignUp`,
  `prompt: select_account`, and a `databaseHooks.user.create.before → false` guard
  (Better Auth 1.7.1's ID-token path ignores `disableSignUp` for Google; Codex found it).
- `/login`: server shell + `LoginForm.tsx`; "Continue with Google" works in both plain and
  mid-OAuth (connector) sign-in; Google errors come back as a line on the card.
- Docs: `.env.example`, `PLAN.md`, `AGENTS.md`.
- Checks: tsc, eslint, 21 tests; live dev server built a correct Google redirect.
  Codex high-effort review: 1 finding fixed, then "No defects". DeepSeek out of credit; Grok hung.

## Left
1. Do not merge this branch into the web app; owner chose to wait for v2.
2. When v2 (`mc/revamp-mobile-photo-tracker-7f421d`) is on main, port to it:
   - copy `googleEnabled()`, `socialProviders` and the `databaseHooks` guard into v2's `lib/auth.ts`;
   - add a native Google button in `mobile/` (Better Auth expo plugin, `signIn.social` with
     `callbackURL: "nomnom://..."`), plus the redirect URI in the Google client;
   - keep the AGENTS.md note about the create guard.
3. Owner makes the Google OAuth client + Vercel env (checklist).
4. Old note: v2 branch (`mc/revamp-mobile-photo-tracker-7f421d`) deletes the web login: when it lands, port the
   `socialProviders` + `databaseHooks` block; the Expo app needs its own native Google flow.
