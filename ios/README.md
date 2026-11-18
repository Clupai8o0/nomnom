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
| Signing | team `QL7UNKBS7B`, automatic, bundle id `com.clupai.nomnom` |

## Layout

- `Core/` — `Contract.swift` mirrors `lib/contract.ts` by hand: change the TS
  first, then this. `API.swift` is the only door to the server. `Session.swift`
  keeps the Better Auth cookie in the keychain and sends `Origin: nomnom://`
  (a trusted origin in `lib/auth.ts`). `XP.swift` mirrors `lib/services/progress.ts`.
- `UI/` — theme tokens (same values as `mobile/src/lib/theme.ts`) and shared parts.
- `Screens/` — one file per screen, ported from `mobile/src/app/*`.
- The project uses a synchronized folder: new files under `nomnom/` join the
  target on their own, no project edits.

## How it matches the Expo app

| Part | How |
|---|---|
| Navigation | `Router` mirrors expo-router's push / replace / back. Snap, meal and weigh fade in as a `cover` over the stack (Expo's fullScreenModal and fade); edit, settings and onboarding slide. Meal and weigh get their own edge swipe back; the camera has none |
| Deep links | `nomnom://settings`, `nomnom://snap?mode=scale`, `nomnom://edit/<id>`, `nomnom://onboarding?mode=edit`, and the path form `nomnom:///settings`. Ignored while signed out or saving |
| Icons | `UI/IconPaths.swift` parses the SVG path data copied from `mobile/src/components/Icon.tsx`; `Icon` in `UI/Components.swift` strokes it at 2/24 of the size |
| Motion | Reanimated 4 fills missing spring fields from its default (mass 4, stiffness 900, damping 120), so `withSpring(v, { damping, stiffness })` is `.interpolatingSpring(mass: 4, stiffness:, damping:)`. One deliberate change: the reward toast's `SlideInDown.springify().damping(18)` would overshoot by about 60% of the screen, so it uses `.spring(duration: 0.45, bounce: 0.15)`. Reduce Motion is honoured everywhere the Expo app checks it |
| Launch screen | `Info.plist` `UILaunchScreen`: `LaunchBackground` colour and `LaunchIcon` (the Expo splash icon) |
| Photos | The camera hands the original to meal or weigh, which make the 768 px JPEG upload copy (`Core/Photos.swift`, same rule as `mobile/src/lib/photos.ts`); the server keeps numbers only |
| Not ported | Glow Up linking in settings (branch `mc/glowup-link`, not merged to main yet) |
