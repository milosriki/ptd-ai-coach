---
name: PTD AI Coach Design System
palette: Navy 1 Pure Ice
version: 1.0.0
date: 2026-11-29
colors:
  dark:
    bg.canvas: "#0B1220"
    bg.elevated: "#0F192D"
    bg.surface: "#131F35"
    bg.surface2: "#1B2B48"
    bg.surface3: "#24375A"
    ink.primary: "#FFFFFF"
    ink.secondary: "#DCE8FA"
    ink.muted: "rgba(218,228,242,0.80)"
    action.primary: "#1D42D8"
    action.primaryPressed: "#1633B0"
    action.onPrimary: "#FFFFFF"
    ink.accent: "#7CC4FF"
    ink.visited: "#A5B8FF"
    status.success: "#34D399"
    status.danger: "#FF453A"
    status.warn: "#FF9F0A"
  light:
    bg.canvas: "#F4F7FB"
    bg.surface: "#FFFFFF"
    bg.surface2: "#E9EFF8"
    bg.surface3: "#DCE5F2"
    ink.primary: "#0B1220"
    ink.secondary: "#27303F"
    action.primary: "#1D42D8"
    action.primaryPressed: "#1633B0"
    action.onPrimary: "#FFFFFF"
    ink.accent: "#1435B8"
    ink.visited: "#4338CA"
    status.success: "#146C38"
    status.danger: "#DC2626"
    status.warn: "#B45309"
typography:
  nativeApp: "Apple system font stack (SF Pro / rem iOS text styles)"
  webPortal: "'Plus Jakarta Sans', system-ui, sans-serif"
  mono: "'JetBrains Mono', ui-monospace, monospace"
  bodyMinPx: 16
  weights: [400, 500, 600, 700]
spacing:
  sectionHeadingTopPx: 24
  sectionHeadingBottomPx: 8
  touchTargetMinPx: 44
  primaryActionMinPx: 48
---

# PTD AI Coach Design System (Navy 1 Pure Ice)

Shared cross-zone visual contract for **Zone A** (`ptdcoach.ai` / native `ai.ptdcoach.app`) and **Zone B** (`my.ptdcoach.ai`). Tokens are mapped independently into each repo's stylesheet (`frontend/src/index.css` + `coach.css` in Zone A; `src/app/globals.css` in Zone B) with zero shared npm package dependency.

## 1. Verified WCAG AAA Color Pairs (`contrast.py`)
- `#FFFFFF` on `#1D42D8` (Primary CTA, `.send`, user chat bubbles): **`7.44:1` AAA** (never use `#3363FF` `4.81:1` behind white reading text).
- `#7CC4FF` on `#0B1220` (Dark Pure Ice links, active tab ink, highlights): **`9.98:1` AAA** (unifies prior `#93D0FF` drift).
- `#1435B8` on `#FFFFFF` (Light links & active accents): **`9.41:1` AAA**.
- Actionable secondary captions (e.g. `.composer-cap` quota) MUST use `--label-2` / `ink.secondary` (`>= 7:1`), never `--label-3` (`3.26:1`).

## 2. Brand Identity
- Every entry surface (`/login`, `/welcome`, `MobileOnboarding`, `CoachWorkspace` header, `CoachChat` header, app icon/favicon) uses the geometric apex-chevron **`BrandMark` SVG** (`BrandLogo.jsx` in Zone A; `BrandMark.tsx` & `icon.svg` in Zone B) + `"PTD AI Coach"` lockup. Never use a generic letter `"P"` tile or chatbot sparkles avatar.

## 3. Layout, Typography & Motion Rules
- **Hairlines, not nested cards:** Lists and metrics use sub-pixel hairlines on calm stepped surfaces; cards earn their border only when the card IS the interaction (Tap-to-Approve `.pcard`, `.recap`, centered auth/claim column).
- **Weight restraint:** Regular (`400`) body, medium (`500`) chips, semibold (`600`) titles/labels, bold (`700`) reserved for primary display metrics. Never use `800` (`font-extrabold`) on every tile. Use `font-variant-numeric: tabular-nums` on all prices, calories, macros, servings, and weights.
- **Readable for 40+ members:** Minimum `16px` (`1rem`) on all member instructions, offer terms, form inputs, and error recovery text. Minimum `44x44px` tap targets (`48x48px` primary CTAs and mobile bottom nav) plus `env(safe-area-inset-bottom)` / `--sab`.
- **Visible labels & browser surfaces:** Persistent `<label>` on every input (zero placeholder-as-label), distinct `:visited` link ink, themed `::selection`, `caret-color`, scrollbars, `theme-color`, and `:focus-visible` outlines.
- **Restrained motion:** `140-220ms` ease-out press feedback; zero decorative glow rings (`.orb-active` removed); honor `prefers-reduced-motion` and `prefers-reduced-transparency`.
