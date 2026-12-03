// Where a sub-screen's Back button goes (and what it says): the screen the member actually came
// from (loc.state.from, then the browser's prior history entry via pathBefore()), falling back to
// the room root. Every pushed screen uses this for both `data-back` (so iOS left-edge swipe-back
// previews and lands on the exact same route) and its click handler.
import { currentLoc, pathBefore } from './nav.js'

const VALID_ROUTE = /^\/[a-z0-9/_-]*$/i
const ROOT_OF = {
  '/home': 'Today',
  '/food': 'Food',
  '/plan': 'Train',
  '/stats': 'Progress',
  '/coach': 'Coach',
  '/settings': 'Settings',
  '/library': 'Exercises',
}

function cleanRoute(v) {
  if (typeof v !== 'string') return null
  const base = v.split('?')[0].split('#')[0]
  return VALID_ROUTE.test(base) ? base : null
}

function effectiveLoc(loc) {
  if (loc) return loc
  const cur = currentLoc()
  if (cur) return cur
  const hash = String(globalThis.location?.hash || '').replace(/^#/, '')
  const pathname = hash.split('?')[0] || ''
  const state = (() => { try { return globalThis.history?.state?.usr || null } catch { return null } })()
  return { pathname, state }
}

/**
 * Resolves the back destination for a pushed screen.
 * Priority: explicit `loc.state.from` -> `pathBefore()` (when history has a prior entry) -> `fallback`.
 */
export function resolveBackPath({ loc, fallback = '/home' } = {}) {
  const active = effectiveLoc(loc)
  const cur = cleanRoute(active?.pathname) || ''
  const from = cleanRoute(active?.state?.from)
  if (from && from !== cur) return from
  const idx = (() => { try { return Number(globalThis.history?.state?.idx) || 0 } catch { return 0 } })()
  if (idx > 0) {
    const prev = cleanRoute(pathBefore())
    if (prev && prev !== cur) return prev
  }
  return cleanRoute(fallback) || '/home'
}

/** Human label for the back button ("Today", "Train", "Food", "Progress", or "Back"). */
export function backLabelFor(path, t = s => s) {
  const base = cleanRoute(path)
  if (!base) return t('Back')
  if (ROOT_OF[base]) return t(ROOT_OF[base])
  const root = '/' + base.split('/')[1]
  if (ROOT_OF[root]) return t(ROOT_OF[root])
  return t('Back')
}

/** Navigates back cleanly: unwinds history when the prior entry matches, otherwise jumps to target. */
export function goBack(nav, { loc, fallback = '/home' } = {}) {
  const target = resolveBackPath({ loc, fallback })
  const idx = (() => { try { return Number(globalThis.history?.state?.idx) || 0 } catch { return 0 } })()
  if (idx > 0 && cleanRoute(pathBefore()) === target && !loc?.state?.from) {
    nav(-1)
    return target
  }
  nav(target)
  return target
}
