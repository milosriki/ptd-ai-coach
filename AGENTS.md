# AGENTS.md (Zone A: Public AGPL-3.0 Workout & AI Coach App)

> **Public repository warning:** This repository is public AGPL-3.0 (+ Section 7 App Store exception). NEVER commit private PTD coaching scripts/rules, API keys, tokens, Stripe keys, server IP addresses, or private customer data into this repository.

## 1. Locked Product Architecture (Plan V3 + Option A, 2026-11-29)
- **Single aligned AI Coach:** openGym's built-in Gemini 3.8 Flash Coach (`api/coach/`) is the ONLY workout coach engine. It owns plan creation, mid-workout adaptations, weekly reviews, debriefs, and Tap-to-Approve + Undo (`validate.js`).
- **Private runtime communication rules:** Load optional operator coaching-style rules exclusively at server runtime via `COACH_VOICE_RULES_FILE` in Node-only `api/coach/jobs.js` and `api/coach/warmup.js`, passing `extraSystemRules` into pure `api/coach/core/pipeline.js` -> `api/coach/core/prompt.js`.
  - Keep `api/coach/core/` 100% browser-pure (zero `node:fs` or `process.env` imports) so Vite mobile builds stay clean.
  - Hard-cap `COACH_VOICE_RULES_FILE` at **`<= 2,000` characters** (`review` prompt base is `17,567` chars; `coach-adapt.test.js:230` enforces `< 20,000` chars). Missing, empty, or oversized files fail open with a structured log (`coach_rules_load_error`).
- **Voice in v1 (Option A only):** Chat-native speech-to-text (`@capgo/capacitor-speech-recognition@8.6.0`) and optional manual tap-to-listen text-to-speech (`@capacitor-community/text-to-speech@8.0.2`, auto-play OFF by default) isolated in `frontend/src/lib/coach-voice.js`. Zero real-time WebRTC / LiveKit live calls in v1.
- **Google Play AI content reporting:** Every generated coach output (`Bubble`, `ActionCards`, `Recap`, `PlanCard`, `ReviewCard`, `DebriefCard`, `AdaptProposal`) exposes a quiet `Listen` + overflow (`Copy` / `Report AI response`) meta row. Reporting stays ALWAYS ON whenever Coach is enabled (never gated off by `voiceOptionA`) and posts through Zone A's authenticated proxy `POST /api/coach/report`.
- **5 bottom tabs preserved:** Never remove or downgrade `Home`, `Plan`, `Start`, `Stats`, or `Exercises`. Mobile meal logging links via a compact `"Today's Fuel -> Log Meal"` row on `Home`.
- **PTD builds (`VITE_PTD_COACH=1`):**
  - Disable BYOK `localAsk` bypass so all members route through the server Coach + runtime rules.
  - Use auth-first `MobileOnboarding.jsx`: Sign in -> membership check -> iOS native RevenueCat `14.2.0` Subscribe + Restore (CocoaPods, keeping `@capacitor-mlkit/barcode-scanning` intact; SPM + `15.x` deferred in `TODOS.md`); Android v1 is sign-in-only (zero external checkout URLs or prices).
  - Pass `callbackScheme` dynamically in `OidcBrowserPlugin.swift` / `oidc-app.js` (`ptdcoach` for OIDC, `opengym` for OpenRouter).
  - Route `ptdcoach://coach` in `frontend/src/lib/widget-links.js` and `pushNotificationActionPerformed`.
  - Exclude Play-only plugins (`@capacitor/push-notifications`, RevenueCat) from F-Droid / offline Android flavors in `frontend/android/app/build.gradle` (`fdroidDroppedPlugins` + Gradle flavor excludes).
  - Queue `sendGlobalEvent` webhooks via the durable `outbox` (`__global__` target) signed with `X-OpenGym-Signature: t=<ts>,v1=<hex>`.

## 2. Design System Contract
Follow `DESIGN.md` at the repo root (Navy 1 Pure Ice AAA tokens: `#1D42D8` `7.44:1` primary fill, `#7CC4FF` `9.98:1` dark Pure Ice ink, `#1435B8` `9.41:1` light link ink, `--label-2` actionable secondary text, `BrandMark` SVG lockup, `>= 44x44px` tap targets, safe-area `--sab`/`--sat`, and reduced-motion / reduced-transparency fallbacks).

## 3. Required Verification Before Merge
```bash
cd api && npm test
cd ../frontend && npm test && npm run build
bash scripts/android/check-fdroid.sh
bash scripts/android/check-offline.sh
```
Confirm zero secrets or private coaching rules exist in tracked files (`git grep -E 'sk_live_|whsec_|PTD_PRIVATE_RULES'`).
