// The four rooms of the PTD v2 app (index.css, "the four rooms"): which atmosphere a route is
// drawn in. Pure: App.jsx writes the answer to <html data-room>, and the stylesheet does the rest.
//
//   today     Home and what hangs off it (Coach, check-in, Settings)
//   food      the Food Studio
//   train     the plan, the exercise library, the Start screen before a session runs
//   progress  Stats, history, measurements, photos
//   ladder    a workout in progress: the dark studio, in either theme
//
// Only the brand accent has rooms. Any other accent is the plain theme, as before.

export const ROOMS = ['today', 'food', 'train', 'progress', 'ladder']

const BY_ROOT = {
  home: 'today', checkin: 'today', settings: 'today', coach: 'today', trainer: 'today', admin: 'today',
  integrations: 'today', assistants: 'today', connect: 'today',
  food: 'food',
  plan: 'train', workout: 'train', library: 'train', muscles: 'train', community: 'train',
  stats: 'progress', history: 'progress', measurements: 'progress', 'progress-photos': 'progress',
  tools: 'progress', 'structural-balance': 'progress', journal: 'progress',
}

/** A session that is really running: not a saved workout open in the editor, not one logged after the fact. */
export function liveSession(active) {
  return !!active && !active.editingWorkoutId && !active.backfill
}

/**
 * The room for a route. `live` says a workout is running; on the workout screen that is the
 * dark studio. An unknown route is Today, the room every route falls back to.
 */
export function roomOf(pathname, { live = false } = {}) {
  const root = String(pathname || '').split('/')[1] || 'home'
  if (root === 'workout' && live) return 'ladder'
  return BY_ROOT[root] || 'today'
}

/** The theme a room is drawn in: the studio is dark whatever the member chose. */
export function roomTheme(room, theme) {
  return room === 'ladder' ? 'dark' : theme === 'light' ? 'light' : 'dark'
}

// The colour behind the status bar: each room's --bg (index.css), so the bar and the page meet.
const BAR = {
  light: { today: '#eef7fe', food: '#f8f8fd', train: '#fff6f0', progress: '#f4f1fe' },
  dark: { today: '#0c2332', food: '#1a1620', train: '#1b1230', progress: '#111a30', ladder: '#0c0e14' },
}

/** theme-color for a room and theme. No room (another accent) is the theme's own page colour. */
export function roomThemeColor(room, theme) {
  const t = roomTheme(room, theme)
  return BAR[t][room] || (t === 'light' ? '#f8f8fd' : '#0c2332')
}
