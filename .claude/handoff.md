# Android keyboard + autofill (3 Dec 2026)

Uncommitted, on top of the lemon C work (same files; commit both together once
the owner OKs lemon C). Installed on the owner's phone (debug-signed release APK
against prod, `/tmp/nomnom-apk/nomnom-prod.apk`).
- **Keyboard covered the form on Android.** Edge-to-edge is on, so
  `adjustResize` no longer shrinks the window, and every KeyboardAvoidingView
  except onboarding had `behavior={undefined}` on Android. Now `"padding"` on
  both platforms in sign-in, confirm-email, edit/[id], meal, weigh. Weigh's
  safe-area padding moved to an inner View (padding mode overwrites the
  outer paddingBottom). Checked on emulator: sign-in scrolls with the keyboard up.
- Codex reviewed (2 rounds). Left open: on a short phone with a scale photo,
  weigh's photo + input + Save may not all fit with the keyboard up (no
  ScrollView). Not a regression; before, the keyboard covered it.
- **1Password doesn't offer the login.** Fields now `importantForAutofill="yes"`,
  email hint `username` on sign-in (Android only; iOS uses textContentType).
  Android never starts an autofill request when an RN field is focused (no
  session in `dumpsys autofill`, emulator and phone). A focus hook that called
  `AutofillManager.requestAutofill` did reach 1Password, but it returned
  nothing ("Contents can't be auto-filled" toast), so the hook was removed.
  Likely next step: Digital Asset Links (`/.well-known/assetlinks.json` on
  nomnom.clupai.com, 404 today) once the app has its real signing key (the APK
  is signed with the debug key today), so password managers link the app to
  the website login. Owner can also link the app to the item in 1Password.
- **Google sign-in on in prod (5 Dec 2026):** new client secret made on "nomnom web"
  (ends `iums`), added to Vercel prod as sensitive GOOGLE_CLIENT_SECRET, prod redeployed
  (nomnom-ro5sfzh31). `sign-in/social` now returns a Google URL. Not yet tested to the
  callback (token exchange). The old secret (ends `s24K`) was never used; disable it in GCP.

# Production config and sign-in banner (26 Nov 2026, afternoon)

- Google sign-in: GCP project `nomnom-515900` on clupaio4 (never limbusamaka), web
  client "nomnom web", redirects prod + localhost:3000, consent screen published.
  Vercel prod has GOOGLE_CLIENT_ID, NOMNOM_ADMIN_EMAILS=clupaio4, APPLE_TEAM_ID,
  MAIL_FROM="nomnom <nomnom@clupai.com>" (Resend account "clupai", clupai.com verified).
- Owner pastes GOOGLE_CLIENT_SECRET and RESEND_API_KEY into Vercel, then redeploy.
  Apple key (APPLE_KEY_ID/PRIVATE_KEY) not made yet.
- **Update (evening):** the lemon commit was undone at the owner's request.
  Sign-in is back to d33f93c7, light default is its own commit b4f37c16. Six new
  concepts (real-bite lemon, watermelon, avocado, strawberry, toast, kiwi) are in
  `/tmp/nomnom-food/small`. Wait for the owner's explicit pick before building.
- Sign-in art: the first banner (riso strip between form and buttons) was rejected.
  Owner liked the lemon direction; Claude picked the "bitten lemon" variant when
  the owner said "continue" without a number. It is a riso lemon
  half with a bite, hanging off the top edge, centred wordmark below, soft form.
  Art always on top; "creative", not brutalist. Assets `mobile/assets/sign-in/lemon.png`
  and `ios/.../SignInLemon.imageset` (magenta-keyed to alpha, so it works on both themes).
  Concepts in `/tmp/nomnom-lemon` and `/tmp/nomnom-six` (not kept).
- Light is the default theme in both apps; dark and "Phone" stay in Settings.
  A saved pick still wins.
- Android checked on the shared emulator (owner's phone was unplugged); iPhone on
  the simulator, before a last trim (lemon 0.26 → 0.22, Sign in gap 6 → 4) that
  was not re-screenshotted because the Mac was overloaded.
- Android release build: JAVA_HOME must be Android Studio's jbr (system Java is 8).

# Email code step (26 Nov 2026, later)

**Live.** Owner said go; `main` = 4a010a9a, deployed (`/api/version` shows it,
health ok, both new endpoints answer 401 without a session). No migration.
- Spec: `docs/launch/email-code.md`. Server `lib/services/email-code.ts` and
  `POST /api/v1/email/code|confirm` (Sol); Android `mobile/src/app/confirm-email.tsx`
  (Cursor); iPhone `ios/nomnom/Screens/ConfirmEmailView.swift` (Antigravity).
  `/me` gains `user.emailVerified` and `confirmEmail`.
- Safe because the code works only from that account's own session; no Better
  Auth `emailOTP` plugin. 5 tries per code, 1 send/min, 5 sends/24 h, 10-min life.
  Stored in Better Auth's `verification` table, so no migration.
- Checks: 358 server tests, tsc, eslint (server and mobile), iOS build.
  Reviews: Codex high, Gemini 4 Neon, Grok 4.7; all findings fixed; Codex
  re-review "No defects found." DeepSeek still out of balance.
- Left: owner says go → merge into main and push (server deploys first; old app
  builds ignore the new fields). Then new app builds. Needs Resend keys in
  Vercel, or the step stays hidden (`confirmEmail` is false when mail is off).
- Not run: on-device test with real mail (needs Resend keys).

# Launch prep handoff (26 Nov 2026)

**v2 is live.** `main` = 3047d9f4, deployed to production on Vercel
(https://nomnom.clupai.com, `/api/version` shows that sha). The build ran the
launch migration on Neon `main`; `prisma migrate status` is up to date and
`db:diff` is empty. Backup before the push: Neon branch
`backup-pre-launch-2026-11-26` (br-wandering-sky-a7ccy11g). Branch
`mc/remove-fake-data-release-prep-3967c6` = main.

## Done after the owner said "go" (26 Nov)
- Password reset by email (Resend), built by GPT-6.1 Sol; web pages
  `/forgot-password` and `/reset-password` plus "Forgot password?" in both apps,
  built by Cursor Composer 2.5. Off until `RESEND_API_KEY` and `MAIL_FROM` are
  set in Vercel (then redeploy); the page says to email hello@ until then.
- **No sign-up confirm link, on purpose** (owner asked for one). Codex and Gemini
  Neon showed that a link which only flips `emailVerified` lets a squatter's
  account turn verified (and admin by email) when a mail scanner or the owner
  opens it. A reset proves the mailbox because it replaces the password.
  `/verify-email` and `/send-verification-email` answer 404. A safe confirm
  step would be a 6-digit code typed in the app (Better Auth `emailOTP`).
  Owner then asked for the code step (26 Nov): built in session-only form, spec docs/launch/email-code.md.
- Review fixes: reset revokes sessions under the user lock before marking
  verified; unverified sessions cannot change a password; reset links always go
  to `/reset-password` (no `nomnom://` token leak); admin needs the session and
  the row both verified; reset page scrubs the token and sends no Referer.
- Apple revoke on deletion (Sol): the iPhone posts Apple's one-time code to
  `POST /api/v1/apple/token`; deletion reads the refresh tokens under the user
  lock and revokes after commit. Off until `APPLE_KEY_ID` and
  `APPLE_PRIVATE_KEY` are in Vercel (`APPLE_TEAM_ID=QL7UNKBS7B`).
- Checks: 324 server tests, tsc and eslint (server and `mobile/`), iOS build,
  local `next build`. Reviews: Codex high (4 rounds, last "No defects found"),
  Gemini Neon (2), Grok 4.7 (1), Opus. DeepSeek skipped: balance too low.
- Live checks: `/api/health` ok with db; new pages 200; `/verified` and
  `/api/auth/verify-email` 404; `/api/v1/apple/token` 401 without a session.
- Dependabot opened 8 PRs as soon as its config hit main. Their Vercel previews
  fail on purpose (Preview has no secrets). Don't merge the `mobile/` ones
  blindly: TypeScript 7 and ESLint 10 are majors, and Better Auth must move on
  the server and `mobile/` together.

## Done before "go"
- Fake paths gone: fake AI, dev actor, iOS devSignedIn, exp:// origins, fixture users.
  Local runs need a real `ANTHROPIC_API_KEY` and a real sign-up.
- Launch features: open sign-up (email, Google, Apple), AI consent in both apps,
  AI cap (60 per rolling 24 h, admins exempt), account deletion, Plus via
  RevenueCat (webhook + REST reconcile), admin at `/admin` (users, free Plus
  grants, roles, waitlist CSV), waitlist "Coming soon" screens in both apps,
  /health, /version, env check, CI, Dependabot, privacy/support pages.
  Spec `docs/launch/contract.md`, roadmap `docs/launch/roadmap.md`, screens
  `design/launch-screens.html`.
- Tests: 285 server tests pass; typecheck and lint clean (server and `mobile/`);
  iOS builds.
- End to end with real Claude, sign-up to account deletion:
  - Android release APK on emulator-5554: `mobile/.maestro/log-day.yaml` passes.
  - iPhone simulator: `ios/.maestro/log-day.yaml` passes. It taps "Show" before
    typing the password: with the hidden field, iOS's automatic strong-password
    helper takes focus after one scripted keystroke (simulator test quirk).
  - Admin (headless Playwright, `/tmp/nn-admin-e2e/run.py`, not kept): non-admin
    gets the gate and a 403 on CSV; admin grants and takes back free Plus; CSV
    has no-store and nosniff.
- Reviews: per area by Codex, Gemini Neon, Grok and Opus; all fixed except the
  items below. Final whole-branch Codex (high) review: 3 findings, all fixed
  (iOS RevenueCat identity race, Expo consent swap, stale /me after a join).
  Opus review of the billing rework: per-user billing locks, RevenueCat key
  optional at boot, only `entitlements.plus` validated; all fixed.
  Final Gemini Neon review: 8 findings, all fixed. Includes: iOS Plus row hidden
  when purchases are off; "Not now, I'll type numbers" goes to typing, not the
  camera; native Manage Subscriptions sheet; Expo sign-out, deletion and every
  401 go through `mobile/src/lib/session.ts` (clears the stack and the old
  user's cache); `/admin/sign-in` has "Continue with Google" (an owner whose
  admin comes from `NOMNOM_ADMIN_EMAILS` may have no password).
  Codex re-checked every Neon fix: OK, after one more (a 401 from `/me` now
  signs out too, via `whenUnauthorized` in `mobile/src/lib/store.ts`).
  Android flow re-run after these changes on a fresh release APK: passes, and
  Back from sign-in after deletion leaves the app. The test `mobile/android`
  (cleartext on, for local http) was deleted after; re-prebuild to test again.
  The `android-lite` emulator image is missing on this Mac (guardrail g150);
  use `stacks.py up android`.
- Admin Google sign-in is checked by typecheck and the error render only:
  Google OAuth isn't set up locally. In Google's console the web client needs
  the redirect URI `https://nomnom.clupai.com/api/auth/callback/google`.
- DeepSeek did not run: account balance too low.

## Left, in order
1. Owner decisions made 26 Nov: Plus goes on sale only once Sync works (keep
   RevenueCat keys out of store builds; Plus only by admin grant until then);
   test purchases keep giving real Plus. Price still open.
2. Vercel env (then redeploy): `NOMNOM_ADMIN_EMAILS`; `RESEND_API_KEY` +
   `MAIL_FROM` (verify nomnom.clupai.com in Resend first); `APPLE_KEY_ID` +
   `APPLE_PRIVATE_KEY` + `APPLE_TEAM_ID`; `GOOGLE_CLIENT_ID/SECRET`; later the
   RevenueCat secrets. The owner's admin by email needs a verified email:
   sign in with Google/Apple once, or reset the password once mail is on.
3. Delete Neon backup branches within 30 days (privacy page promise):
   `backup-pre-v2-2026-11-14` by 14 Dec, `backup-pre-launch-2026-11-26` by 26 Dec.
4. Store work, in the owner's checklist: RevenueCat products, Play closed test
   (12 testers for 14 days), Data safety, Health apps declaration, App Privacy
   labels, a demo account for App Review.
5. Sentry or other error tracking is not added. Migrations still run in the
   production build.

## Notes
- Sandbox purchases grant Plus (spec), so TestFlight and Play licence testers
  get Plus in production.
- Low-risk leftovers from Opus: an unverified password user who links Google
  via `/link-social` is signed out everywhere (no app calls it); a squatter's
  in-flight request could revoke the owner's new session once; a squatter's
  request already in flight when the owner resets could get Plus or skip the
  AI cap for that one request (admin is closed; `resolveActor` is not).
- Apple revoke only covers sign-ins made by builds with this change; older
  Apple accounts have no stored refresh token.
- Helper worktrees lb-* were removed; their last diffs are in
  `/tmp/nn-briefs/lb-patches/` (temporary). Branch `lb/ios` (WIP commit
  fc410fc8) is kept and can be deleted.
- Local DB `nomnom_v2_dev` has the launch migration and the AiCall index;
  `rate_limit` blocks repeat sign-ups in tests: `DELETE FROM rate_limit`.
- Guardrails: g82 (no bare git stash), g85 (no pkill by pattern), g141 (queue
  before the owner's phone), g145/g146 (sim:ios queue, Maestro asserts),
  g107 (prepend this file).

# iOS (SwiftUI) handoff (18 Nov 2026)

Branch `ios-swift` (off 07bf0084), worktree
`~/Documents/projects/nomnom-worktrees/mc-can-you-prepare-the-app-for-ios-version-be33f9`.
Nothing committed. Files are `git add -N`. Read `ios/README.md`.

## Done
- Native SwiftUI app in `ios/` (iOS 17+, no packages). Opus wrote Core, UI kit,
  Home, Sign-in and glue; Cursor (composer-2.5) wrote Snap, Meal, Weigh, Edit,
  Settings, Onboarding.
- Codex reviewed (high): 7 findings, all fixed; Codex re-checked the fixes.
- Grok reviewed: 5 more (late resend into another account, stale 401s, refresh
  overwriting a log, Settings dirty flag, focus coordinates), all fixed; Codex
  confirmed the fixes.
- Simulator walk passes (Maestro, local server, dev actor): describe meal ->
  log -> level-up -> weigh -> settings -> dark theme -> onboarding edit ->
  edit kcal -> delete. Flows in `/tmp/nomnom-ios-flow/` (not kept).
- `ios/run-on-iphone.sh [local|URL]` builds, installs and opens on a plugged-in phone.

## Full-parity pass (18 Nov, afternoon)
- Codex audited the gaps against `mobile/`; the result is the "How it matches the
  Expo app" table in `ios/README.md`.
- Opus added a launch screen, `nomnom://` deep links (settings, snap?mode=scale,
  onboarding?mode=edit, edit/<id>, path form) and rewrote the reward moment
  (toast + level-up card on SwiftUI transitions).
- Cursor composer-2.5 built three pieces in worktrees: A onboarding motion and
  layout, B capture (original photo kept, 768 px upload copy made by ImageIO in
  meal/weigh, pinch zoom, async thumbnails), C settings, sign-in, reward timer,
  a wall-clock API deadline. Antigravity failed on B (sandbox error).
- Springs use mass 4: Reanimated 4's `withSpring` fills missing fields from its
  default (mass 4, stiffness 900, damping 120). The toast is the one calmer spring.
- Sim walk (Maestro, local server, dev actor): describe -> log -> toast -> weigh
  -> settings -> dark -> onboarding -> edit -> delete all pass. One flow fails
  only because Maestro's `back` does nothing on iOS; tap `settings-back` instead.
- Reviews: Codex 1 low finding (focus ring doesn't restart on a second tap);
  Expo behaves the same, so no change. Gemini (agy carbon-high, 2nd try) found
  5; fixed: camera capture crash with no live connection, camera state off the
  camera queue, interruptions now disable the shutter, tour blob centre and
  remount, level-up card closes instantly, permission/library-pick guards.
  Not changed: a 2nd toast updates in place (Expo does the same). Codex
  re-checked the fixes: 1 more (late callback could fail a retry; captures are
  now keyed by uniqueID), then "No defects found".
- Grok hung 60+ min with no output (killed; guardrail g147). DeepSeek is out of
  credit and Muse access is gone; the owner chose not to top up (18 Nov).
- Sim check after the fixes: onboarding dots centred; tour blob centred on all
  slides; the "A tap, not a form" chips were clipped by the footer (the card
  held the stage open), fixed by putting the card in an overlay. Codex: clean.
- Camera code is untested on hardware: the simulator has no camera.
- Not ported: Glow Up linking (only on branch `mc/glowup-link`, not in main).
- To test locally, build with `NOMNOM_API_URL=http://127.0.0.1:3000` and set
  `defaults write com.clupai.nomnom nomnomDevSignedIn -bool YES` in the sim.
  A plain build talks to prod and signs the dev actor out.

## Google sign-in (18 Nov, evening)
- Server `lib/auth.ts`: Google provider (on only when GOOGLE_CLIENT_ID/SECRET
  are set), `disableSignUp`, and a user-create guard. Links to the seeded user
  by email; never makes an account.
- iOS: `Session.googleStartURL` / `finishGoogle` copy Better Auth's Expo
  client flow (sign-in/social, then expo-authorization-proxy in
  ASWebAuthenticationSession, then `nomnom://?cookie=`). Button on SignInView.
- Expo: `authClient.signIn.social` button on `sign-in.tsx`.
- Checks: iOS build, mobile tsc + eslint, root tsc + eslint all pass.
- Codex (high): 1 bug, a `+` in the returned cookie; fixed and tested with a
  Swift script. A narrow Codex re-check of the fix: no findings. Gemini and
  two full-size Codex re-checks hung with no output (killed).
- Not tested end to end: there is no Google client yet. Owner steps are on the
  checklist (Cloud project, consent screen in production, Web client with
  redirect `https://nomnom.clupai.com/api/auth/callback/google`, Vercel env).
- Device builds (18 Nov, 20:50-20:57), both against prod, both with the Snap
  icon and the Google button: iPhone via `ios/run-on-iphone.sh` (queue
  iphone:sam); Android release APK (fresh `expo prebuild`, gradle wrapper
  pointed at the local 9.4.1 zip, arm64, `/tmp/nomnom-apk/nomnom-prod.apk`,
  queue phone:owner-android). On iOS sim and the Android phone, tapping Google
  shows "Google sign-in isn't switched on yet." (prod has no Google yet).
  The Android phone opened on the sign-in screen after the reinstall.
- Logo and colours now match the Snap icon (owner, 18 Nov): `Mark` is the
  one-colour viewfinder + lemon, `AppTile` the full icon on sign-in; accent is
  leaf green #3B7529 (dark #86C26B), gold is lemon #F2C63D. Contrast checked
  (5.2-8.8:1). Pushed to main; both phones reinstalled. Onboarding images and
  videos were made for the orange theme and were not redone.
- Picking an existing photo already works in both apps (photos button on the
  snap screen). Sharing a photo in from Photos is built since (see the night
  section above).
- Prod needs the server change deployed (commit + push) before the button works.
- The phone is shared: installs queue on `iphone:sam` (guardrail g148).
  Reinstall com.clupai.nomnom only.
- New "Snap" app icon is in, uncommitted (logo session, Codex clean): AppIcon,
  LaunchIcon, mobile/assets/*.png, app.json adaptiveIcon #3B7529. Include it in
  the commit.

## Apple and Google buttons, sharing, paid team, TestFlight (18 Nov, night)
- Uncommitted on `ios-swift` (the owner has not said "commit" for this batch).
- Sign-in screens: Google's G and colours on both apps. Sign in with Apple is
  iPhone only (native sheet, `Core/AppleSignIn.swift`); the server takes the
  ID token with no keys (`lib/auth.ts`, on only with `APPLE_SIGN_IN=1`).
- Android share: `mobile/plugins/with-share-intent.js` + `src/app/share.tsx`.
  APK built against prod and installed (queue phone:owner-android, no UI
  touched); `/tmp/nomnom-apk/nomnom-prod.apk`. Not yet tried from Photos on
  the phone (the owner was using it).
- Onboarding art recoloured green for free (ink swap), both apps.
- Paid Apple team is live on the same team ID QL7UNKBS7B: profiles now last
  a year and carry Sign in with Apple and the app group. The 3-app free limit
  is gone.
- iPhone share extension `ios/nomnomShare` (+ `ShareInfo.plist`,
  `nomnomShare.entitlements`, hand-added target in the pbxproj). It writes a
  2048 px JPEG to the app group inbox and opens `nomnom://share`;
  `Core/ShareInbox.swift` + `RootView` route it to the meal screen, and also
  pick it up on foreground/sign-in. Xcode refuses
  `APPLICATION_EXTENSION_API_ONLY = NO`, so the open call is a runtime lookup
  (App Review could object; if so, drop `openApp()`'s lookup and keep the inbox).
- Tested on the iOS 27 sim with Maestro: Photos > Share > nomnom > meal screen
  with the photo, inbox empty after. Installed on the iPhone (queue iphone:sam).
- `PrivacyInfo.xcprivacy` and `ITSAppUsesNonExemptEncryption = NO` added.
- `ios/testflight.sh` archives and exports a signed App Store `.ipa` (worked:
  Apple Distribution cert made, 4.8 MB). `upload` mode not run: it is
  outward-facing and needs the App Store Connect record. Homebrew rsync breaks
  Xcode's export; the script puts /usr/bin first.
- Reviews: Codex high on the share work, 2 findings (prune order fixed; the
  runtime open call kept on purpose), then 2 narrow re-checks, last "no
  findings". DeepSeek out of credit. Opus wrote all of this batch: small
  native glue tied to a hand-edited pbxproj and device signing.
- Gemini pass (19 Nov, after midnight; Grok hung again, g147): fixed a spinner
  card with Cancel (fades in after 0.4 s, for iCloud photos), a UIImage
  fallback, no ImageIO cache, closing only once iOS answers the open (if it
  refuses: "Saved for nomnom" alert), Cancel removes the filed copy, pickup
  when `router.holding` ends, privacy manifest (photos linked; Name, UserID,
  Fitness added), TestFlight build number = UTC date + second of day.
  Not fixed (rare): a non-share deep link while a fresh share waits can win
  over it. Codex reviewed the fixes (2 more found and fixed, then "no
  findings"). Sim re-test passed; export re-run (build 20261118.47324);
  reinstalled on the iPhone.

## Left, in order
0. Owner: say "commit and deploy" (push `ios-swift:main` deploys Vercel), set
   `APPLE_SIGN_IN=1` on Vercel, make the App Store Connect record, then
   `ios/testflight.sh upload` once the owner confirms the upload.
1. Done: Xcode signed in. Signing now waits only on a connected phone.
2. Done: installed on Samridh's iPhone (18 Nov). Owner still has to trust the
   developer (Settings > General > VPN & Device Management) before it opens.
3. On the phone: camera, tap-to-focus, pinch, photo library, real sign-in.
   Prod now runs 09a3cf8 (describe + build fix, deployed 18 Nov), so describe works there.
4. Reinstall the parity build on the phone with `ios/run-on-iphone.sh` once the
   developer is trusted.
5. Shared iOS sim: take turns with `queues.py join sim:ios` before Maestro.
6. Commit when the owner asks.

## Risks
- `Contract.swift` and `XP.swift` are hand copies of `lib/contract.ts` and the
  XP rule: a contract change must land in both apps (noted in AGENTS.md).

---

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
6. Owner steps before merge (on the checklist): Neon backup branch, confirm
   Vercel preview env does not point at the prod DB, `ANTHROPIC_API_KEY` on
   Vercel, commit and merge, EAS build.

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
