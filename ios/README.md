# nomnom for iPhone (SwiftUI)

A native port of the Expo app in `mobile/`. Same screens, same API (`/api/v1`),
no third-party packages. iOS 17+.

| | |
|---|---|
| On your iPhone | plug it in, then `ios/run-on-iphone.sh` (prod) or `ios/run-on-iphone.sh local` (Mac dev server). First time: Xcode > Settings > Accounts signed in, Developer Mode on |
| Open | `open ios/nomnom.xcodeproj`, pick your iPhone, Run |
| Build (CLI) | `xcodebuild -project ios/nomnom.xcodeproj -scheme nomnom -destination 'generic/platform=iOS Simulator' build` |
| API | `NOMNOM_API_URL` build setting, default `https://nomnom.clupai.com`. For the Mac's dev server: `NOMNOM_API_URL=http://<mac-ip>:3000` |
| Skip sign-in (Debug, local server with `NOMNOM_DEV_ACTOR=1`) | launch argument `-nomnomDevSignedIn YES` |
| Signing | paid team `QL7UNKBS7B` (profiles last a year), automatic, bundle ids `com.clupai.nomnom` and `com.clupai.nomnom.share`, app group `group.com.clupai.nomnom` |
| TestFlight | `ios/testflight.sh` builds and signs an App Store `.ipa` in `/tmp/nomnom-testflight`; `ios/testflight.sh upload` also sends it. Needs the App Store Connect app record. Build number = UTC date + second of the day, so it always goes up |

## Sign in with Apple and Google

| | |
|---|---|
| Google | `ASWebAuthenticationSession` through the Expo plugin's `expo-authorization-proxy`, the same flow as the Expo app (`Core/Session.swift`) |
| Apple | Apple's native sheet (`Core/AppleSignIn.swift`), then the ID token goes to `sign-in/social`. The raw nonce goes to the server, its SHA-256 to Apple |
| Apple setup | The entitlement is in `nomnom.entitlements` (the paid team carries it; without it Apple answers ASAuthorizationError 1000 and the button says "isn't set up for this build yet"). The server needs `APPLE_SIGN_IN=1`. No keys: it only checks Apple's ID token. The Android app has no Apple button |
| Accounts | Neither one makes an account. Both find the seeded user by email, so on Apple's sheet choose "Share My Email", not "Hide My Email" |

## Layout

- `Core/` — `Contract.swift` mirrors `lib/contract.ts` by hand: change the TS
  first, then this. `API.swift` is the only door to the server. `Session.swift`
  keeps the Better Auth cookie in the keychain and sends `Origin: nomnom://`
  (a trusted origin in `lib/auth.ts`). `XP.swift` mirrors `lib/services/progress.ts`.
- `UI/` — theme tokens (same values as `mobile/src/lib/theme.ts`) and shared parts.
- `Screens/` — one file per screen, ported from `mobile/src/app/*`.
- The project uses synchronized folders: new files under `nomnom/` or
  `nomnomShare/` join their target on their own, no project edits. The two
  `Info.plist` files and the entitlements sit outside them on purpose.
- `nomnom/Resources/PrivacyInfo.xcprivacy` is the App Store privacy manifest:
  no tracking; email, health and meal photos for app function; UserDefaults
  (CA92.1) and file dates (C617.1, the share inbox).

## How it matches the Expo app

| Part | How |
|---|---|
| Navigation | `Router` mirrors expo-router's push / replace / back. Snap, meal and weigh fade in as a `cover` over the stack (Expo's fullScreenModal and fade); edit, settings and onboarding slide. Meal and weigh get their own edge swipe back; the camera has none |
| Deep links | `nomnom://settings`, `nomnom://snap?mode=scale`, `nomnom://edit/<id>`, `nomnom://onboarding?mode=edit`, `nomnom://share`, and the path form `nomnom:///settings`. Ignored while signed out or saving |
| Sharing a photo in | The share extension (`nomnomShare/`) writes one JPEG of at most 2048 px into the app group's `inbox/` and opens `nomnom://share`. `Core/ShareInbox.swift` moves it to the meal screen, the same as a picked photo. The app also checks the inbox whenever it comes forward or signs in, in case iOS blocks the extension's open (the extension then says "Saved for nomnom"); shares older than 15 minutes are dropped. A slow photo (iCloud) shows a small card with Cancel. Same idea as the Android share in `mobile/` |
| Icons | `UI/IconPaths.swift` parses the SVG path data copied from `mobile/src/components/Icon.tsx`; `Icon` in `UI/Components.swift` strokes it at 2/24 of the size |
| Motion | Reanimated 4 fills missing spring fields from its default (mass 4, stiffness 900, damping 120), so `withSpring(v, { damping, stiffness })` is `.interpolatingSpring(mass: 4, stiffness:, damping:)`. One deliberate change: the reward toast's `SlideInDown.springify().damping(18)` would overshoot by about 60% of the screen, so it uses `.spring(duration: 0.45, bounce: 0.15)`. Reduce Motion is honoured everywhere the Expo app checks it |
| Launch screen | `Info.plist` `UILaunchScreen`: `LaunchBackground` colour and `LaunchIcon` (the Expo splash icon) |
| Photos | The camera hands the original to meal or weigh, which make the 768 px JPEG upload copy (`Core/Photos.swift`, same rule as `mobile/src/lib/photos.ts`); the server keeps numbers only |
| Not ported | Glow Up linking in settings (branch `mc/glowup-link`, not merged to main yet) |
