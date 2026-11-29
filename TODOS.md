# TODOS

## Deferred Post-v1 Engineering Work

### 1. Migrate iOS Target from CocoaPods to Swift Package Manager + RevenueCat `15.x` + Barcode Scanner Replacement (`RC-01` / `E14`)
- **What:** Migrate `frontend/ios/App` from CocoaPods to Swift Package Manager (SPM), upgrade `@revenuecat/purchases-capacitor` from `14.2.0` to `15.x`, and replace `@capacitor-mlkit/barcode-scanning` (`^8.2.1`, CocoaPods-only) with an SPM-compatible native barcode scanner.
- **Why:** `@revenuecat/purchases-capacitor@15.0.0` depends on `PurchasesHybridCommon 21.0.0`, which is distributed via SPM only (absent from CocoaPods trunk as of 2026-11-29). Pinning `14.2.0` (`PurchasesHybridCommon 20.14.0`, verified live on CocoaPods trunk with Capacitor 8 peer support) keeps the v1 iOS build, ML Kit barcode scanning, Apple Watch, and WidgetKit targets working cleanly without rewriting iOS packaging before launch.
- **Pros:** Keeps v1 iOS release unblocked with verified CocoaPods stability and zero barcode regressions; unlocks RevenueCat `15.x` and faster Xcode SPM builds cleanly in v1.1.
- **Cons:** Delays RevenueCat `15.x` SDK features by one minor release cycle until SPM migration is scheduled.
- **Context:** Locked in CEO Review `D5` (`RC-01`) and Eng Review `E14` on 2026-11-29 (`ptd-ai-coach-plan-v3-option-a-2026-11-29.md`). Revisit after v1 App Store approval and initial live subscription telemetry are stable (6-12 month horizon).
- **Depends on:** v1 App Store approval on `14.2.0` CocoaPods + Capacitor 8 SPM plugin parity for barcode scanning.
