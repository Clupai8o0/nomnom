# Email code: confirm an email sign-up with 6 digits

Owner's call, 26 Nov 2026. After an email sign-up the app asks for a 6-digit
code we email. Typing it proves the mailbox and sets `emailVerified`.

Wire types are fixed in `lib/contract.ts` (`EmailCodeSent`, `ConfirmEmailRequest`,
`ConfirmEmailResponse`, `MeView.user.emailVerified`, `MeView.confirmEmail`) and
copied in `ios/nomnom/Core/Contract.swift`.

## Why it is safe (keep these properties)

- The code only works **from a signed-in session of that account**. A squatter
  who signs up with someone else's address never sees the code; the owner, who
  sees it, has no squatter session to type it into. So the code never verifies a
  squatter's password. (The old link failed this: anyone opening it verified the
  account.)
- No sign-in by code, no Better Auth `emailOTP` plugin (its verify endpoint
  needs no session). `/verify-email` and `/send-verification-email` stay disabled.
- Password reset and Google/Apple sign-in still verify too, as before.

## Server

`POST /api/v1/email/code` (no body) → `EmailCodeSent`
- Already verified: `{ verified: true, sent: false, retryAfterSeconds: 0 }`.
- Mail off (`mailEnabled()` false): `FORBIDDEN`, "Email codes are off on this server."
- Within 60 s of the last send: `{ verified: false, sent: false, retryAfterSeconds: n }` (not an error, so reopening the screen is harmless).
- More than 5 sends in a rolling 24 h: `RATE_LIMITED`, "Too many codes today. Try again tomorrow."
- Else: new code replaces the old one, mail goes, `{ verified: false, sent: true, retryAfterSeconds: 60 }`.
- Mail failure: `AI_UNAVAILABLE` (503), "Couldn't send the email. Try again in a minute."

`POST /api/v1/email/confirm` `{ code }` → `ConfirmEmailResponse`
- Already verified: `{ verified: true }`.
- No live code (none, expired, or used up): `INVALID_INPUT`, "That code has expired. Send a new one."
- Wrong: `INVALID_INPUT`, "That code isn't right. N tries left." The 5th wrong try burns the code: `RATE_LIMITED`, "Too many tries. Send a new code."
- Right: `emailVerified = true`, code deleted, `{ verified: true }`.

Rules
- Code: 6 digits from `crypto.randomInt(0, 1_000_000)`, zero-padded. Lives 10 minutes.
- Stored as HMAC-SHA256 (key `BETTER_AUTH_SECRET`, message `userId:code`), never plain; compared with `timingSafeEqual`.
- Storage: one row in Better Auth's `verification` table, identifier `nomnom-email-code:<userId>`,
  `value` = JSON `{ hash, codeExpiresAt, attempts, sends: [iso…] }`, row `expiresAt` = last send + 24 h. No migration.
- Send and confirm both lock the user row (`SELECT … FOR UPDATE`) and do the read-check-write in one transaction,
  so parallel guesses cannot exceed 5 per code. Mail goes after the commit.
- `getMe` adds `user.emailVerified` and `confirmEmail = !emailVerified && mailEnabled()`.
- Mail: subject "Your nomnom code: 123456"; body says it works for 10 minutes, and "If you didn't make a nomnom
  account, someone typed your address. Ignore this, or take the account by resetting the password at
  <baseUrl>/forgot-password."
- `guardPasswordChange` message becomes "Confirm your email first." (it still refuses unverified sessions).
- Logic lives in `lib/services/email-code.ts`; routes `app/api/v1/email/code/route.ts` and
  `app/api/v1/email/confirm/route.ts` use `jsonRoute` only.

## Apps (both)

- After a successful **email** sign-up, show the confirm screen instead of going home. Google/Apple sign-ups skip it.
- The screen sends a code when it opens (`POST /email/code`), says "We sent a 6-digit code to <email>", has one
  6-digit field (number pad, one-time-code autofill, digits only, max 6), auto-submits on the 6th digit, a
  "Send a new code" button that counts down `retryAfterSeconds`, and "Later" that goes on to the app.
- Success: refresh `/me`, then continue (home, or back to Settings when opened from there).
- Settings shows a "Confirm your email" row only when `me.confirmEmail` is true; it opens the same screen.
- If `me.confirmEmail` is false after sign-up (mail off on the server), skip the screen.
- Show server error messages inline under the field; network failure: "Can't reach nomnom. Check your connection."
- Look: match the existing sign-in screen (soft, warm, rounded; no dividers).
