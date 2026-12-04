import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { liveSession, roomOf } from '../lib/rooms.js'
import { retapTab } from '../lib/scroll-top.js'
import { coachOf } from '../lib/ptd-coaches.js'
import Icon from './Icon.jsx'
import Elapsed from './Elapsed.jsx'
import CoachFace from './CoachFace.jsx'
import { useConnectionTrouble } from './SyncBanner.jsx'

// The members' dock (PTD v2.1 Coach-First): five slots inside one floating glass pill, with your
// AI Coach portrait as the centerpiece between Today/Train and Food/Progress. Tapping Coach from
// any room passes `state: { from: loc.pathname }` so Back always returns to where you came from.
// Quick-log meal actions still fan out cleanly when Today or Food dispatches `ptd:quicklog`.
const LEFT_ROOMS = [
  { id: 'today', path: '/home', icon: 'sun', label: 'Today', tour: 'tab-home' },
  { id: 'train', path: '/plan', icon: 'bolt', label: 'Train', tour: 'tab-plan' },
]
const RIGHT_ROOMS = [
  { id: 'food', path: '/food', icon: 'utensils', label: 'Food' },
  { id: 'progress', path: '/stats', icon: 'chartLine', label: 'Progress', tour: 'tab-stats' },
]
export const QUICK_LOG = [
  { id: 'photo', icon: 'camera', label: 'Photo scan' },
  { id: 'voice', icon: 'mic', label: 'Voice meal' },
  { id: 'barcode', icon: 'qr', label: 'Barcode' },
  { id: 'fridge', icon: 'snowflake', label: 'Fridge ideas' },
]

export default function RoomDock() {
  const nav = useNavigate()
  const loc = useLocation()
  const active = useStore(s => s.S.active)
  const ptdCoach = useStore(s => s.S.ptdCoach)
  const trouble = useConnectionTrouble()
  const [open, setOpen] = useState(false)
  const coach = coachOf(ptdCoach)
  const live = liveSession(active) && active.start > 0
  const room = roomOf(loc.pathname, { live: false })
  const running = live && loc.pathname.split('/')[1] !== 'workout'

  // Today's "Snap or log meal" opens the quick-log sheet (components/today/TodayRoom.jsx openQuickLog).
  useEffect(() => {
    const onAsk = () => setOpen(true)
    window.addEventListener('ptd:quicklog', onAsk)
    return () => window.removeEventListener('ptd:quicklog', onAsk)
  }, [])
  useEffect(() => { setOpen(false) }, [loc.pathname, loc.search])
  useEffect(() => {
    if (!open) return
    const onKey = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const go = r => {
    const path = r.id === 'train' && running ? '/workout' : r.path
    if (loc.pathname !== path || loc.search) nav(path, { replace: true })
    else retapTab(path)
  }

  const openCoach = () => {
    setOpen(false)
    nav('/coach', { state: { from: loc.pathname || '/home' } })
  }

  const renderTab = r => (
    <button key={r.id} type="button" className={'roomdock-tab' + (room === r.id ? ' on' : '')} data-tour={r.tour}
      aria-current={room === r.id ? 'page' : undefined} onClick={() => go(r)}
      aria-label={r.id === 'today' && trouble ? t('Today') + ', ' + t('Connection problem') : r.id === 'train' && running ? t('Resume') : undefined}>
      <span className="tab-ic"><Icon name={r.icon} />{r.id === 'today' && trouble && <span className="tab-dot" aria-hidden="true" />}</span>
      {r.id === 'train' && running
        ? <span className="tab-time"><Elapsed start={active.start} pausedAt={active.pausedAt} /></span>
        : <span>{t(r.label)}</span>}
    </button>
  )

  return (
    <nav id="tabbar" className={'roomdock' + (open ? ' open' : '')} aria-label={t('Rooms')}>
      {open && <button type="button" className="roomdock-scrim" aria-label={t('Close')} onClick={() => setOpen(false)} />}
      {open && <div className="roomdock-menu center" role="menu" aria-label={t('Log a meal')}>
        {QUICK_LOG.map((q, i) => (
          <button key={q.id} type="button" role="menuitem" className="roomdock-item" style={{ '--i': QUICK_LOG.length - 1 - i }}
            onClick={() => { setOpen(false); nav('/food?log=' + q.id) }}>
            <span>{t(q.label)}</span><span className="roomdock-item-i"><Icon name={q.icon} /></span>
          </button>
        ))}
      </div>}
      <div className="roomdock-pill">
        {LEFT_ROOMS.map(renderTab)}
        <button type="button" className="roomdock-coach" onClick={openCoach}
          aria-label={t('Open {0}', coach.name)}>
          <span className="roomdock-coach-ring"><CoachFace coach={coach} size={42} /></span>
          <span>{t('Coach')}</span>
        </button>
        {RIGHT_ROOMS.map(renderTab)}
      </div>
    </nav>
  )
}
