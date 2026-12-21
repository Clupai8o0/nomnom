# nomnom v2 handoff (12 Nov 2026)

Branch `mc/revamp-mobile-photo-tracker-7f421d`, worktree
`~/Documents/projects/nomnom-worktrees/mc-need-to-fully-change-and-revamp-this-one-7f421d`.
Nothing is committed yet. Read `PLAN.md` and `AGENTS.md` first.

## Done

- Web app, MCP server, USDA search and waitlist removed. Server is a JSON API
  under `app/api/v1` (today, meals, meals/analyze, meals/[id], weight,
  weight/read, target). Built by Codex, checked by an Opus review.
- Expo SDK 58 app in `mobile/`: home, sign-in, snap (camera), meal (AI draft +
  questions), weigh, edit meal, settings. Written by Opus; Codex reviewed it and
  all 5 findings are fixed. `npx tsc --noEmit` and `npx expo lint` are clean.
- Backend review fixes: week-change baseline nearest 7 days back, meal kcal cap
  10000, future log times pulled back to now, migration flags unmatched old
  items with "(check kcal)", `NOMNOM_DEV_ACTOR` defaults to 0, `prisma migrate
  deploy` runs only on Vercel production builds. Codex: no findings.
- Server: `pnpm typecheck`, `pnpm lint`, `pnpm test` (59) pass; `pnpm db:diff`
  empty. The migration was run over sample old rows in a throwaway DB.
- API smoke test passed with fake AI and the dev actor.
- Later the same day (owner asks): plant theme dropped for warm paper +
  tangerine (`mobile/src/lib/theme.ts`, tokens renamed leaf→accent,
  lemon→gold, peel→danger; icons recoloured). Home leads with a huge Snap
  button, Weigh in under it, no bottom bar. `design/app-preview.html` matches.
- Camera: tap to focus (ring + `focusAt`), pinch zoom, light toggle.
  `focusAt` comes from `mobile/patches/expo-camera+58.0.14.patch` (written by
  Codex, applied by `postinstall`/patch-package). Native half is not compiled
  yet; in Expo Go focus stays continuous.
- Review fixes from Cursor, Codex, Opus and DeepSeek: request deadline,
  X-Timezone sync, double-tap guards, background resend of an unanswered log,
  weigh waits for the reading, edit/snap hold, offline sign-out clears the
  cookie, refresh race, 4am timer re-arm, stale notice, override before
  choices, rebased kcal base, notAhead clamps to now. Server 82 tests pass;
  app tsc + lint clean. Grok review failed (sandbox), not retried. Final Codex pass: 4 findings fixed (iOS exposure stays continuous, edits update home at once, accent #C43C15 for contrast, zoom chip wording), then "no findings".

- UI pass from the vault design skills (mobile-app-playbook, impeccable
  craft-floor, craft, emil-design-eng, redesign-existing-projects): colour
  roles fixed (accent = tap, gold = game, ink = info); home merges weight into
  the Weigh row and calories into the meals header (two cards gone); Snap and
  Weigh show the XP the next log earns (`mobile/src/lib/xp.ts`, mirrors
  `lib/services/progress.ts`, keep them in step); tabular digits; capped text
  scaling; level-up grows from 0.92 not 0 and lost its caps kicker; meal
  reading shows real steps over a result-shaped skeleton; sign-in has real
  labels; delete is red; chips announce selected. Preview HTML updated by Cursor
  (composer-2.5). Codex (2 fixes) and DeepSeek (3 fixes) reviewed; Codex
  confirm pass: no defects. App tsc + lint clean.

- Native Android dev build (13 Nov 2026): `npx expo run:android` built
  (`com.clupai.nomnom`, debug APK in `mobile/android/app/build/outputs/apk/debug/`)
  with the expo-camera `focusAt` patch compiled. On the emulator: home, camera
  (live preview, focus ring), fake-AI draft, log, weigh camera, light and dark
  (live switch too) all work. The emulator camera saves black frames; not an app bug.
  Build needs `JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`,
  `ANDROID_HOME=~/Library/Android/sdk`, and Gradle 9.4.1 (9.8.2 ships Kotlin
  2.4 and breaks the RN plugin). services.gradle.org stalled, so
  `android/gradle/wrapper/gradle-wrapper.properties` points at a local zip
  (`file:///Users/clupa/Downloads/gradle-dl/gradle-9.4.1-bin.zip`); `android/`
  is gitignored, so a fresh prebuild resets this. First build took 18 min.

- Phone test APK (14 Nov 2026): release build, arm64 only, API baked in as
  `http://100.89.111.82:3000` (the Mac's Tailscale IP), sent to the owner
  (`/tmp/nomnom-apk/nomnom-test.apk`, 21 MB). Built with
  `EXPO_PUBLIC_API_URL=... ./gradlew --no-daemon assembleRelease
  -PreactNativeArchitectures=arm64-v8a -Pexpo.useLegacyPackaging=true
  -Pandroid.enableShrinkResourcesInReleaseBuilds=true` (legacy packaging halves
  the size). The local `android/app/src/main/AndroidManifest.xml` has
  `usesCleartextTraffic="true"` for this test only; never ship that. The phone
  needs the Mac's API running: `NOMNOM_FAKE_AI=1 NOMNOM_DEV_ACTOR=1 pnpm dev -H 0.0.0.0`
  (fake AI: every meal reads as the same burrito bowl; no local `ANTHROPIC_API_KEY`).
  Later the same morning the owner's phone was on USB, so the installed build
  uses `EXPO_PUBLIC_API_URL=http://localhost:3000` plus
  `adb reverse tcp:3000 tcp:3000`. Gradle does not see env changes: add
  `app:createBundleReleaseJsAndAssets --rerun` or the old URL stays baked in.
  The owner's `ANTHROPIC_API_KEY` is now in `.env` (git-ignored, $30 credit),
  so `NOMNOM_DEV_ACTOR=1 pnpm dev` uses real AI (claude-haiku-5-5).

- Model bake-off (14 Nov 2026): `scripts/meal-eval.ts` (untracked) runs the
  real `MEAL_PROMPT` (now exported from `lib/services/ai.ts`) over 30
  Nutrition5k dishes with weighed calories (data in `/tmp/n5k-data`, rebuild
  with `/tmp/n5k-eval/pick.py`). Median error: Haiku 5.5 37-50% (any size, no
  thinking; thinking did not help), Sonnet 5.5 33%, Opus 5.5 41%. Every model
  guesses high (+21% to +52%). Cost per 1000 photos: Haiku $0.25, Sonnet $5.30,
  Opus $11. Haiku alone takes about 2 s; 6 at once took 13 s (new key's rate
  limit). Decision: stay on Haiku 5.5. A 384 px photo is as good as 640-768,
  but saves almost nothing. Next lever is the prompt's high bias, not the model. Codex
  reviewed the script (median and input checks fixed; nothing changed the numbers).

- Prompt tuning (14 Nov 2026): `MEAL_PROMPT` now sizes portions from the
  plate/cup, weighs each item in grams before kcal, lets a label or pack size
  win, and picks the smaller of two plausible sizes. Haiku 5.5, median error /
  mean bias: first 30 meals 38%/+50% -> 32%/+36%; 30 new meals 62%/+76% ->
  46%/+62%. Big under-guesses (>20% low) 11% -> 13%. A stronger version
  ("e", hidden oil left out unless asked) scored better but under-guessed 22%
  and dropped oil by default, so Codex, DeepSeek and Grok flagged it; not used.
  All prompt versions and the dish pickers are in `scripts/meal-eval-prompts/`
  (run with `PROMPTS_DIR=...`). Codex confirm pass: no blockers. Spend about
  $0.16. Still +36-62% high: the next lever is a per-food correction or a
  bigger, Australian meal set, not more wording. Not tested: drinks, packets,
  restaurant plates (Nutrition5k is cafeteria plates only).
- Another session (calorie-target research) added `lib/services/recommend.ts`
  and its test, and is wiring a profile, `app/api/v1/profile`, onboarding and
  settings into this worktree. Include their files in the v2 commit; its
  half-written `profile.test.ts` broke `pnpm typecheck` at 08:05.
- Suggested calorie target (14 Nov 2026): onboarding asks your goal, a screening question, body, birth year, height, weight and activity, then suggests a number from lib/services/recommend.ts (2023 NASEM equations; spec in docs/calorie-targets.md on mc/research-calorie-targets-onboarding-68c634).
  - Database: Profile table (migration 20261114000000_profile) and Target.setByClinician (20261114010000_target_set_by_clinician). Both are applied to the local DB; `pnpm db:diff` is empty.
  - API: GET/PUT /api/v1/profile and POST /api/v1/profile/suggest. The contract is the "about you" section of lib/contract.ts. TodayView.justTracking was added.
  - Safety rules:
    - A screening yes or under 19 means no number; under 19 outranks screening.
    - A manual target under the floor (1200 F / 1500 M / 1350 average) or for an under-19 profile needs "a doctor or dietitian set it". That marks the target setByClinician, which stops suggestions, and no suggestion can overwrite it.
    - Just track hides the target.
  - Who built it: Sol (server), Cursor (phone screens), Opus (contract, schema, glue, fixes).
  - Reviews: Opus x2, Codex (phone), DeepSeek x2, Grok (phone). All findings were fixed. The Codex confirm pass couldn't run because both logins were out until about 11:30. Server: 145 tests pass. App: tsc and lint are clean.
- Grok confirm pass (08:45–09:07): 5 phone findings. 4 fixed, in the APK installed 09:13: the first-run check is per sign-in (a sign-out mid-check no longer blocks the new account's check), typed kcal in Settings clears on leaving, a failed profile load says so instead of silently disabling Save, and the Just track switch has a 44pt tap target. Not fixed (unlikely): if the keychain delete of the skip flag fails at sign-out, the next account skips onboarding.
- Left: the owner's phone test of onboarding and Settings; a Codex confirm pass on the profile code once quota is back; the re-tune feature (docs §Re-tuning) is not built.
- Onboarding look (14 Nov 2026, owner approved `design/onboarding.html` on
  branch `mc/onboarding-html-gen-ai-illustrations-6aa8d6`, then said "go for
  install"):
  - First run now opens on a 5-picture tour: `mobile/src/components/onboarding/Tour.tsx`.
    Each picture is a riso print that plays its clip once (`PrintCard.tsx`, expo-video).
    Clips and posters are in `mobile/assets/onboarding/` (1.6 MB).
  - Then a2's 6 question steps in the prototype's look: tiles, tick rows, field rows,
    pager dots, the number on a gold round, and one action at the bottom.
    Every testID is kept; the new ones are `tour-*` and `screen-stored`.
  - Edit mode (from Settings) skips the tour.
  - No pills anywhere (owner): `radius.chip` 999 -> 16, and a new `radius.tag` 9 for small tags.
  - Android back steps backwards through the steps and the tour.
  - Who wrote it:
    - Cursor (composer-2.5) built `PrintCard.tsx` and `parts.tsx`.
    - Opus wrote the tour, the restyle and the glue (motion and layout decisions).
  - Reviews:
    - Codex (codex-plus) found 5 issues, all fixed.
    - a2's Grok + DeepSeek pass found 5 more, all fixed.
    - Grok 4.7 found 7 issues; 3 are fixed:
      - only the active print holds a video player (5 at once can use up the phone's decoders);
      - the page index settles on any scroll, not just momentum;
      - the keyboard pads on Android too, and back closes it first.
    - The other 4 were checked and are not bugs:
      - TalkBack does focus disabled tiles;
      - the blob and the number disc are round on purpose, not pills;
      - label timing matches the prototype.
    - Open, iOS only: tap-to-replay now calls expo-video's `replay()`, but Grok thinks iOS
      can still miss the seek after the clip ends. Untested (Android phone only). If it
      sticks on iOS, wait for `statusChange` → `readyToPlay` before `play()`.
    - Codex confirm pass not run: both logins were out until about 11:30.
    - DeepSeek is out of credit ($0.41).
  - On the phone (release, 08:44): it has a2's 08:35 changes.
    Another session is running clearroll on the same phone and dropped `adb reverse tcp:3000`
    once; re-add it if nomnom can't reach the API.
  - 09:00: goal tiles now have riso pictures (owner asked). `Tile` takes `art`; the print
    tips a little when picked. Images: `mobile/assets/onboarding/goal-*.jpg` (GPT, same
    reference as the tour; full-size PNGs in the onboarding-html worktree's `design/onboarding/riso/`).
    Tested on the phone with Maestro: tour, all 6 steps, number screen (not saved).
  - Left: the owner's look at it on the phone; a Codex confirm pass on
    `mobile/src/components/onboarding/*` and `mobile/src/app/onboarding.tsx` once quota is back.
  - expo-video is native but autolinks, so plain gradle picked it up. No prebuild was
    needed, and none was run, which kept the cleartext manifest and the local Gradle zip.

## Left, in order

1. Maestro on the native build: `log-day.yaml` still opens Expo Go
   (`exp://` URL); point it at `com.clupai.nomnom` first.
2. Try tap-to-focus on a real phone (needs this dev build or EAS; the
   emulator camera can't show focus).
4. Not done, lower value: per-user `clientRequestId` unique (migration),
   AI route rate limit, edit screen on cold deep link, recompute old
   `localDate` in the migration (DST fall-back day only).
5. Better Auth: `@better-auth/utils` is pinned to 0.4.2 in `mobile/` (core's
   exact peer; better-call keeps its own 0.5.1). Sign-in is untested on a device.
6. **Deployed 14 Nov 2026 10:44.** v2 is `29c385b` on main, live at
   https://nomnom.clupai.com/api/v1 (401 without sign-in; migrations applied).
   - Neon backup of the old prod: branch `backup-pre-v2-2026-11-14`. Prod held
     1 user and 0 meals, weights, targets or waitlist rows, so nothing was lost.
   - The migrations were tried first on a Neon copy of prod (deleted after).
   - `ANTHROPIC_API_KEY` is on Vercel Production. Preview has no env vars, so
     preview builds fail at "collect page data" (no `DATABASE_URL`). That is
     expected, and they can never touch the prod DB.
   - Before the merge, Codex (high) found a race in `saveProfile` and the wrong
     NONE priority in `recommendTarget`. Both are fixed: `withUserLock` in
     `lib/services/targets.ts` takes a per-user advisory lock around every
     profile and target write. Codex confirm: no findings.
   - Left: an EAS build (`eas` isn't logged in; owner runs `npx eas-cli login`),
     or a local release APK built without `EXPO_PUBLIC_API_URL` (release
     builds default to prod). Sign-in against prod is untested on a device.
   - Work after `29c385b` (describe-a-meal, theme fixes) deploys when it is
     pushed to main.
7. **Committed as `3111ed9` (theme), `342e2cd` (describe + prompt f) and `07bf008` (fixes from the phone test) on the branch, not pushed (14 Nov, 19:35).**
   - Tried on the owner's phone in Expo Go at 19:29 with `/tmp/nomnom-describe/describe.yaml` (Maestro). Every step passed: describe, estimate (330 kcal toast), change description, and the theme chips.
   - The test found 2 problems, now fixed in `07bf008` (Codex: no defects):
     - Text estimates padded the item list with fake entries ("Toasting margin, rounding"). The prompt now forbids that, and the server drops items with 0 kcal or no name.
     - The "Describe" label wrapped onto two lines.
   - The second run on the phone was stopped because the owner was using the phone, so the label fix hasn't been seen on screen yet.
   - Not tried: "Add details" on a real meal photo. The owner said to commit and push once it has been tried. Pushing to main deploys it to prod, and there are no new migrations.
   - To try it: Expo Go is now on the phone, separate from the prod nomnom app. Start `pnpm dev` (dev actor) and Metro (`EXPO_PUBLIC_API_URL=http://localhost:3000 npx expo start --port 8082 --localhost` in `mobile/`), run `adb reverse` for 3000 and 8082, then open `exp://localhost:8082`.
   - The server was tried with real AI through curl: toast came back at 330 kcal, a flat white at 130, an injection attempt came back as not food, and a broken photo with a note got 400.
   - Grok's findings are fixed: only the latest estimate answer applies, Update is blocked on a double tap or an empty note, and the note box scrolls up above the keyboard.
   - Dark mode: the soft tones are now solid greys, with no faded yellow or orange. Disabled buttons are solid grey. The switch's off state can be seen. There is a Phone/Light/Dark picker in Settings, saved in SecureStore (`nomnom_theme`).
   - Describe a meal:
     - Snap has a "Describe" button, and the no-camera screen has "Describe it instead". Both open `/meal?describe=1`, which estimates from text alone.
     - A photo estimate has "Add details", which re-estimates from the photo plus a note.
     - On the server: `AnalyzeMealRequest` is a union of a photo with an optional note, or a note only (`.strict()`). It uses `TEXT_MEAL_PROMPT`, and every `<`/`>` in the note is escaped.
     - Builders: Sol wrote the server and Cursor wrote the app; I did the glue and the fixes.
   - Checks: 172 server tests pass, and typecheck and lint are clean on the server and the app.
   - Reviews:
     - Opus (high, on the server) found two low-severity issues, both fixed.
     - Codex (on codex-plus) found two medium issues, both fixed: re-estimating was possible after a log timed out, and the no-camera screen had no way to describe a meal.
     - DeepSeek was skipped because its credit is $0.35.
     - Grok: see the result below once it lands.
   - Not tried on the phone yet. Session ea is installing a prod APK of `29c385b` on the phone (14 Nov, 10:55), so to test this work, reinstall a local build after its queue turn (`queues.py` `phone:owner-android`).
   - Prompt version f (lower photo bias) is in this same diff.

## Risks

- The migration drops the old tables for good. Back up Neon first.
- Pushing this branch builds a Vercel preview. Previews no longer migrate, so a
  preview on its own DB branch will fail until migrated by hand. That is safe.
- The migration drops `waitlist_signup`. Export it from the Neon backup if
  those emails matter.
- `nomnom-worktrees/**` is now listed as personal in `model-policy.json`
  (owner asked for all models).

## Guardrails that apply

g82 (no bare git stash), g85 (no pkill by name), g121 (use `android`, not
`android-lite`), g126 (check the foreground app before `stacks.py down android`).
