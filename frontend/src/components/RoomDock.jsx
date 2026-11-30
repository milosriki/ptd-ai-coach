import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { liveSession, roomOf } from '../lib/rooms.js'
import { retapTab } from '../lib/scroll-top.js'
import Icon from './Icon.jsx'
import Elapsed from './Elapsed.jsx'
import { useConnectionTrouble } from './SyncBanner.jsx'

// The members' dock (PTD v2): the four rooms in one floating glass pill, and beside it the round
// quick-log button whose plus turns 45 degrees and fans out four ways to log a meal. TabBar.jsx
// renders this instead of the five tabs for a member; everyone else keeps the tab bar.
//
// A workout in progress has no Start button here: the Train tab shows its running clock and
// leads back to it. Today's CTA, the Train room's hero card and the week card start a session.
const ROOMS = [
  { id: 'today', path: '/home', icon: 'sun', label: 'Today', tour: 'tab-home' },
  { id: 'food', path: '/food', icon: 'utensils', label: 'Food' },
  { id: 'train', path: '/plan', icon: 'bolt', label: 'Train', tour: 'tab-plan' },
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
  const trouble = useConnectionTrouble()
  const [open, setOpen] = useState(false)
  const fab = useRef(null)
  const live = liveSession(active) && active.start > 0
  const room = roomOf(loc.pathname, { live: false })
  const running = live && loc.pathname.split('/')[1] !== 'workout'

  // Today's "Log meal or workout" opens the same menu (components/today/TodayRoom.jsx openQuickLog).
  useEffect(() => {
    const onAsk = () => setOpen(true)
    window.addEventListener('ptd:quicklog', onAsk)
    return () => window.removeEventListener('ptd:quicklog', onAsk)
  }, [])
  useEffect(() => { setOpen(false) }, [loc.pathname, loc.search])
  useEffect(() => {
    if (!open) return
    const onKey = e => { if (e.key === 'Escape') { setOpen(false); fab.current?.focus() } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const go = r => {
    const path = r.id === 'train' && running ? '/workout' : r.path
    if (loc.pathname !== path || loc.search) nav(path, { replace: true })
    else retapTab(path)
  }

  return (
    <nav id="tabbar" className={'roomdock' + (open ? ' open' : '')} aria-label={t('Rooms')}>
      {open && <button type="button" className="roomdock-scrim" aria-label={t('Close')} onClick={() => setOpen(false)} />}
      <div className="roomdock-pill">
        {ROOMS.map(r => (
          <button key={r.id} type="button" className={'roomdock-tab' + (room === r.id ? ' on' : '')} data-tour={r.tour}
            aria-current={room === r.id ? 'page' : undefined} onClick={() => go(r)}
            aria-label={r.id === 'today' && trouble ? t('Today') + ', ' + t('Connection problem') : r.id === 'train' && running ? t('Resume') : undefined}>
            <span className="tab-ic"><Icon name={r.icon} />{r.id === 'today' && trouble && <span className="tab-dot" aria-hidden="true" />}</span>
            {r.id === 'train' && running
              ? <span className="tab-time"><Elapsed start={active.start} pausedAt={active.pausedAt} /></span>
              : <span>{t(r.label)}</span>}
          </button>
        ))}
      </div>
      <div className="roomdock-fabwrap">
        {open && <div className="roomdock-menu" role="menu" aria-label={t('Log a meal')}>
          {QUICK_LOG.map((q, i) => (
            <button key={q.id} type="button" role="menuitem" className="roomdock-item" style={{ '--i': QUICK_LOG.length - 1 - i }}
              onClick={() => { setOpen(false); nav('/food?log=' + q.id) }}>
              <span>{t(q.label)}</span><span className="roomdock-item-i"><Icon name={q.icon} /></span>
            </button>
          ))}
        </div>}
        <button ref={fab} type="button" className="roomdock-fab" aria-expanded={open} aria-haspopup="menu"
          aria-label={open ? t('Close') : t('Log a meal')} onClick={() => setOpen(o => !o)}>
          <Icon name="plus" />
        </button>
      </div>
    </nav>
  )
}
