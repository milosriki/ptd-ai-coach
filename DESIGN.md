---
name: PTD AI Coach Design System
palette: Living Atmosphere (four rooms, one spine)
version: 2.0.0
date: 2026-11-30
colors:
  core:
    ink.plum: "#1E1A24"
    ink.secondary: "#5B5666"
    porcelain.bg: "#F8F8FD"
    porcelain.border: "#EFF0F7"
    protein.coral: "#DE6969"
    carbs.amber: "#DE9A69"
    fat.sky: "#6998DE"
    streak.flame: "#EC9838"
    success.mint: "#24AA6A"
    success.mintBright: "#34E0A1"
    vitality.crimson: "#C81E3A"
    ai.ice: "#8CE0FF"
    ai.iceDeep: "#2B9AD8"
    workout.solarGold: "#F5B042"
    sunrise.peach: "#F4A261"
    twilight: "#6D4AFF"
    twilight.deep: "#21164A"
  evening:
    bg.canvas: "#0C2332"
    bg.elevated: "#102F42"
    bg.surface: "#143648"
    bg.surface2: "#1B4459"
    bg.surface3: "#235268"
    ink.primary: "#FFFFFF"
    ink.muted: "rgba(218,228,242,0.80)"
    action.primary: "#5233DB"
    action.primaryPressed: "#3B2299"
    action.onPrimary: "#FFFFFF"
    ink.accent: "#8CE0FF"
    status.success: "#34D399"
    status.danger: "#FF453A"
    status.warn: "#FF9F0A"
  daylight:
    bg.canvas: "#F8F8FD"
    bg.surface: "#FFFFFF"
    bg.surface2: "#EFF0F7"
    bg.surface3: "#E3E5F0"
    ink.primary: "#1E1A24"
    ink.secondary: "rgba(30,26,36,0.74)"
    action.primary: "#1E1A24"
    action.primaryPressed: "#0F0D13"
    action.onPrimary: "#FFFFFF"
    ink.accent: "#4A2FCB"
    status.success: "#146C38"
    status.danger: "#DC2626"
    status.warn: "#B45309"
rooms:
  today.day: "linear-gradient(155deg, #BBE3FC 0%, #E7F5FE 52%, #F8FAFC 100%)"
  today.evening: "linear-gradient(155deg, #102F42 0%, #0C2332 55%, #13384C 100%)"
  food: "linear-gradient(180deg, #F6F6FC 0%, #F8F8FD 65%, #FFFFFF 100%)"
  train: "linear-gradient(155deg, #FFE2D1 0%, #FFF2EA 54%, #FFFBF8 100%)"
  train.hero: "linear-gradient(145deg, #6D4AFF 0%, #3B2299 55%, #21164A 100%)"
  ladder.player: "#0C0E14"
  progress: "linear-gradient(155deg, #E8F3FC 0%, #F3EFFF 52%, #FAF9FF 100%)"
typography:
  nativeApp: "Apple system font stack (SF Pro / rem iOS text styles)"
  greeting: "'New York', 'Iowan Old Style', Georgia, serif (the Today greeting only)"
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

# PTD AI Coach Design System v2 (Living Atmosphere)

Shared cross-zone visual contract for **Zone A** (`ptdcoach.ai` / native `ai.ptdcoach.app`) and **Zone B** (`my.ptdcoach.ai`). Tokens are mapped independently into each repo's stylesheet (`frontend/src/index.css` + `coach.css` in Zone A; `src/app/globals.css` in Zone B) with zero shared npm package dependency. Replaces Navy 1 Pure Ice (v1.0.0, 2026-11-29): the royal cobalt `#1D42D8` / `#2563EB` / `#3363FF` and the flat navy `#0B1220` are retired and must not come back.

## 1. Four rooms, one spine
- **Today** (Home, Coach, Settings): sunlit glacier sky by day, deep nordic teal in the evening.
- **Food** (Food Studio, Zone B `NutritionPanel`): lilac porcelain with warm plum ink.
- **Train** (Plan, Exercises, Start): warm peach canvas, one twilight violet hero card. A workout in progress is the **dark studio** (`#0C0E14`, solar gold call to action, emerald set ticks, ice blue cues) in either theme.
- **Progress** (Stats, history, body): glacier lavender mist.
- **The spine that holds them together:** one type scale, one radius set, sub-pixel hairlines, one tab bar, one press feedback, one set of semantic colours (protein coral, carbs amber, fat sky, streak flame, success mint).
- Zone A names the room from the route (`frontend/src/lib/rooms.js`), writes it to `<html data-room>` and crossfades the canvas over `420ms`. Daylight is the light theme, evening the dark theme. Only the `brand` accent has rooms; the other accents keep the plain theme.

## 2. Verified contrast pairs (WCAG 2 relative luminance)
- `#FFFFFF` on `#5233DB` (evening primary button, user chat bubble, send): **7.36:1**.
- `#FFFFFF` on `#1E1A24` (daylight primary button): **17.09:1**.
- `#8CE0FF` on `#0C2332` / `#143648` (evening links, active tab ink): **10.92:1** / **8.61:1**.
- `#4A2FCB` on `#FFFFFF` / `#F8F8FD` / `#FFF2EA` / `#E7F5FE` (daylight links on every canvas): **8.20:1** / **7.75:1** / **7.48:1** / **7.38:1**.
- `#1E1A24` on `#F5B042` (dark studio call to action): **9.09:1**.
- `#5B5666` on `#F8F8FD` (secondary ink): **6.68:1**.
- Macro colours are **fills only** (`#DE6969` is 3.32:1 on white, `#DE9A69` 2.35:1, `#6998DE` 2.94:1). As words they use their ink shade: `--ptd-protein-ink` `#B53A3A` (5.78:1), `--ptd-carb-ink` `#A35A1F` (5.20:1), `--ptd-fat-ink` `#2F5FA8` (6.32:1), `--ptd-mint-ink` `#147A49` (5.37:1).
- `frontend/src/lib/rooms.test.js` holds the room canvases and surfaces to 4.5:1 for label and link ink.

## 3. Brand identity
- Every entry surface (`/login`, `/welcome`, `MobileOnboarding`, `CoachWorkspace` header, `CoachChat` header, app icon/favicon) uses the geometric apex-chevron **`BrandMark` SVG** (`BrandLogo.jsx` in Zone A; `BrandMark.tsx` & `icon.svg` in Zone B) on the twilight violet tile + `"PTD AI Coach"` lockup. Never use a generic letter `"P"` tile or chatbot sparkles avatar.

## 4. Layout, typography and motion rules
- **Hairlines, not nested cards:** lists and metrics use sub-pixel hairlines on calm stepped surfaces; cards earn their border only when the card IS the interaction.
- **Weight restraint:** regular (`400`) body, medium (`500`) chips, semibold (`600`) titles/labels, bold (`700`) reserved for primary display metrics. `font-variant-numeric: tabular-nums` on all prices, calories, macros, servings and weights.
- **Readable for 40+ members:** minimum `16px` on all member instructions, offer terms, form inputs and error recovery text. Minimum `44x44px` tap targets (`48x48px` primary actions and mobile bottom nav) plus `env(safe-area-inset-bottom)` / `--sab`.
- **Visible labels and browser surfaces:** persistent `<label>` on every input, distinct `:visited` link ink, themed `::selection`, `caret-color`, scrollbars, `theme-color` and `:focus-visible` outlines.
- **Motion that answers an action:** `140-220ms` ease-out press feedback; the room crossfade (`420ms`); a set tick's particle burst and the workout-complete burst; the coach orb's breathing. Each has a still fallback under `prefers-reduced-motion`, and every blurred surface a solid one under `prefers-reduced-transparency`.
- **Zero-guilt numbers:** going over a calorie target is never drawn in red. Over-target states use calm amber or emerald.
