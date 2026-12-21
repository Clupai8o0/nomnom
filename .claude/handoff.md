# Handoff: calorie breakdown, item editing, describe-to-fix (8 Dec 2026)

Branch `mc/calorie-breakdown-edit-describe-photo-829f86`. **Shipped 8 Dec 2026:** pushed to main (`64366b0e`), Vercel prod deployed, migration `20261208000000_meal_items` applied.
Lemon C OK'd by owner and pushed to main (`10433e49`, 8 Dec): it was, the release-prep session's uncommitted lemon C sign-in + keyboard padding (lemon C still waits on the owner's OK).
Phone APK built from `10433e49` against prod: `/tmp/nomnom-apk/nomnom-prod.apk` (sent to the owner; no phone on adb, so not installed by me).
Build: android/ copied from the release-prep worktree; `JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home` (Android Studio's JBR is gone), `./gradlew --no-daemon assembleRelease -PreactNativeArchitectures=arm64-v8a -Pexpo.useLegacyPackaging=true -Pandroid.enableShrinkResourcesInReleaseBuilds=true` (6 min).

## Done
- Contract: `MealItem`, `LogMealRequest.items`, `Meal.items`, `UpdateMealRequest.items/answers` (lib/contract.ts).
- Backend (built by Codex Sol): `meal.items` JSONB column, migration `20261208000000_meal_items` (additive, default `[]`); editing a line moves the total by its change (`loggedKcal`, `updatedKcal` in lib/services/meals.ts).
- Expo app: `components/Breakdown.tsx` (tap a food to rename / change kcal / remove; add a food), on the photo screen and the edit screen. "Not right? Describe it" is a clear button on both; edit screen re-reads photo + note.
- Photo prompt names dishes by their own cuisine (idli, not rice pudding balls).
- Checks: root typecheck, lint, 398 tests pass; mobile tsc + lint pass. Codex + Grok reviewed; 3 findings fixed; Codex re-review clean.

## Left, in order
1. Owner tries the APK: photo -> edit a food -> log; open a logged meal -> "Not right? Describe it".
2. The release-prep worktree still holds the lemon C/keyboard changes uncommitted; they are on main now, so drop them there.
3. Native iOS app: `ios/nomnom/Core/Contract.swift` needs `items` on Meal and the breakdown UI (contract changes land in both apps).
4. Native iOS app (`ios/`) is not updated: it ignores `items` safely but can't show or edit them yet.

## Not done / notes
- Not run on a device or emulator.
- DeepSeek balance $0.35 and OpenRouter out of credit (builder ladder fell to Codex).
