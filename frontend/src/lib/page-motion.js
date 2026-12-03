/* How a page arrives, like Settings on the iPhone: going one level deeper (a settings page from
   Settings, or a sub-screen pushed from a root room like Today -> Coach or Train -> Exercises)
   slides it in from the right, going back up slides the parent in from the left, and everything
   else (tabs, a fresh load) keeps the soft fade. Read at mount, from the path it replaces. */
const ROOT_ROOMS = new Set(['/home', '/food', '/plan', '/stats'])
const SUB_SCREENS = new Set([
  '/coach', '/library', '/muscles', '/settings', '/history', '/journal',
  '/measurements', '/progress-photos', '/structural-balance', '/tools', '/checkin',
])
const rootOf = p => '/' + String(p || '').split('/')[1]

export function pageMotion(from, to, navType) {
  // The tabs are the top level: Home is '/', not the parent of every other tab.
  if (!from || from === to || from === '/' || to === '/') return 'fade'
  const deeper = to.startsWith(from.endsWith('/') ? from : from + '/')
    || (ROOT_ROOMS.has(from) && SUB_SCREENS.has(rootOf(to)))
  const upper = from.startsWith(to.endsWith('/') ? to : to + '/')
    || (SUB_SCREENS.has(rootOf(from)) && ROOT_ROOMS.has(to))
  if (deeper && navType !== 'POP') return 'push'
  if (upper && navType === 'POP') return 'pop'
  return 'fade'
}
