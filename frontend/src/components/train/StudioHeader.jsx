import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../../store/useStore.js'
import { useUI } from '../../store/useUI.js'
import { t, exerciseNameClass, exerciseNameFor } from '../../lib/i18n.js'
import { DAYS, fmtNum, isoOf, todayISO, weekDayOffset, weekStartOf } from '../../lib/format.js'
import { exOr } from '../../lib/exercises.js'
import { setsDoneActive, setUnitsTotal } from '../../lib/history.js'
import { streakInfo } from '../../lib/streak.js'
import { coachOf, coachPortrait } from '../../lib/ptd-coaches.js'
import { SET_SPARKS } from '../../lib/particles.js'
import { dialTicks, restFraction } from '../../lib/rest-dial.js'
import ParticleBurst from '../ParticleBurst.jsx'
import { workoutCelebrationSheet } from '../Recap.jsx'
import Icon from '../Icon.jsx'
import '../../train-hub.css'

const brand = file => (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/') + 'brand/' + file
const still = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// --- the spark layer ---------------------------------------------------------------------------
// One canvas over the whole screen while the studio is up. A ticked set calls fireStudioBurst();
// the burst is drawn where the last tap landed (the tick), or mid-screen for a key press. Without
// the layer mounted (not a member, no session) the call does nothing.
let listener = null
let lastTap = null
export function fireStudioBurst(count = SET_SPARKS) { listener?.({ count, at: lastTap }) }
const noteTap = e => { lastTap = { x: e.clientX, y: e.clientY, t: Date.now() } }

export function StudioBurstLayer() {
  const [burst, setBurst] = useState(null)
  useEffect(() => {
    document.addEventListener('pointerdown', noteTap, true)
    listener = ({ count, at }) => {
      const w = window.innerWidth || 1, h = window.innerHeight || 1
      // ParticleBurst's canvas overhangs its parent by 60px a side (ptd-v2.css .ptd-burst).
      const fresh = at && Date.now() - at.t < 1500
      const origin = fresh ? { x: (at.x + 60) / (w + 120), y: (at.y + 60) / (h + 120) } : { x: 0.5, y: 0.5 }
      setBurst(b => ({ key: (b?.key || 0) + 1, count, origin }))
    }
    return () => { document.removeEventListener('pointerdown', noteTap, true); listener = null }
  }, [])
  return <div className="studio-burst-layer" aria-hidden="true">
    {burst && <ParticleBurst burstKey={burst.key} count={burst.count} origin={burst.origin} />}
  </div>
}

// --- the rest dial -----------------------------------------------------------------------------
// The rest between sets as a ring of tick marks that empties, the time left in the middle and the
// load of the set that is next beside it. It reads the same timer the rest bar does (store/useUI).
export function RestDial({ timer, load }) {
  const [now, setNow] = useState(() => Date.now())
  const running = !!timer && !timer.ready && !timer.paused && timer.endsAt > 0
  useEffect(() => {
    if (!running) return
    if (still() || typeof requestAnimationFrame !== 'function') {
      const id = setInterval(() => setNow(Date.now()), 1000)
      return () => clearInterval(id)
    }
    let raf = requestAnimationFrame(function tick() { setNow(Date.now()); raf = requestAnimationFrame(tick) })
    return () => cancelAnimationFrame(raf)
  }, [running])
  if (!timer || timer.ready) return null
  const left = running ? Math.max(0, (timer.endsAt - now) / 1000) : Math.max(0, timer.left || 0)
  const frac = restFraction(left, timer.total)
  const ticks = dialTicks(frac)
  const sec = Math.ceil(left)
  const text = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')
  const R = 24, C = 2 * Math.PI * R
  return <div className="studio-dial" role="timer" aria-label={t('Rest') + ' ' + text}>
    <svg viewBox="0 0 80 80" aria-hidden="true">
      {ticks.map((k, i) => <line key={i} className={'dial-tick' + (k.on ? ' on' : '')} x1={k.x1} y1={k.y1} x2={k.x2} y2={k.y2} />)}
      <circle className="dial-track" cx="40" cy="40" r={R} />
      <circle className="dial-arc" cx="40" cy="40" r={R} transform="rotate(-90 40 40)" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} />
      <text className="dial-time" x="40" y="46" textAnchor="middle">{text}</text>
    </svg>
    {load && <div className="dial-load">{load.value}<small>{load.label}</small></div>}
  </div>
}

// --- the finish ---------------------------------------------------------------------------------
// A live session that ends as a saved workout (not a discard) opens the celebration card
// (components/Recap.jsx). Watched on the store itself, not in an effect: finishing may leave this
// screen in the same breath, and a store listener still hears the change that did it.
const liveOf = st => { const a = st?.S?.active; return a && !a.editingWorkoutId && !a.backfill ? a : null }
export function finishedWorkout(prev, next) {
  if (!liveOf(prev) || next?.S?.active) return null
  const before = new Set((prev.S.workouts || []).map(w => w.id))
  const fresh = (next.S.workouts || []).filter(w => !before.has(w.id))
  return fresh.length === 1 ? fresh[0] : null
}
export function useCelebrateFinish(open) {
  useEffect(() => useStore.subscribe((next, prev) => {
    const w = finishedWorkout(prev, next)
    // After the app's own summary has opened, so the card lands on top of it and is seen first.
    if (w) setTimeout(() => open(w.id), 0)
  }), [open])
}

// The dial on its own subscription: the rest ticks once a second, and only the dial should redraw.
function StudioRest({ load }) {
  const timer = useUI(s => s.timer)
  return <RestDial timer={timer} load={load} />
}

// Translucent dots that rise once each time `pulse` changes (a streak on arrival, a ticked set).
function Embers({ pulse }) {
  if (!pulse) return null
  return <div className="studio-embers" key={pulse} aria-hidden="true">
    {[12, 27, 41, 58, 73, 88].map((left, i) => <i key={i} style={{ left: left + '%', animationDelay: i * 0.14 + 's' }} />)}
  </div>
}

/**
 * The top of a workout in progress, for members: the gym under a dark scrim, the coach's face and
 * a greeting, the week's finished sessions as gold ticks, what is next, and the rest as a dial.
 * Everything in it is read from the session; it changes nothing.
 */
export default function StudioHeader() {
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const A = S.active
  const today = todayISO()
  const coach = coachOf(S.ptdCoach)
  const streak = useMemo(() => streakInfo(S, today).current, [S.workouts, S.weekStart, S.streakRule, today]) // eslint-disable-line react-hooks/exhaustive-deps
  const done = A ? setsDoneActive(A) : 0
  const total = A ? setUnitsTotal(A.entries) : 0
  // Embers rise when the header arrives on a streak, and again on every fifth set ticked.
  const milestone = Math.floor(done / 5)
  const [pulse, setPulse] = useState(streak > 0 ? 1 : 0)
  const seen = useRef(milestone)
  useEffect(() => {
    if (milestone > seen.current) setPulse(p => p + 1)
    seen.current = milestone
  }, [milestone])
  if (!A) return null

  const ws = weekStartOf(S)
  const now = new Date(today + 'T12:00:00')
  const first = new Date(now); first.setDate(now.getDate() - weekDayOffset(now.getDay(), ws))
  const trained = new Set(S.workouts.map(w => w.d))
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(first); d.setDate(first.getDate() + i); return { iso: isoOf(d), wd: d.getDay() } })
  const hour = new Date().getHours()
  const name = (user?.name || '').trim().split(/\s+/)[0]
  const hello = hour < 12 ? t('Good morning') : hour < 18 ? t('Good afternoon') : t('Good evening')
  const entry = A.entries[A.cur] || A.entries.find(e => e.sets.some(s => !s.done)) || A.entries[0]
  const nextSet = entry?.sets.find(s => !s.done) || null
  const ex = entry ? exOr(entry.id) : null
  const left = entry ? entry.sets.filter(s => !s.done).length : 0
  const load = nextSet && Number(nextSet.w) > 0 ? { value: fmtNum(nextSet.w) + ' ' + S.unit, label: Number(nextSet.r) > 0 ? t('{0} reps', fmtNum(nextSet.r)) : '' } : null

  return <div className="studio-hero" data-testid="studio-header" style={{ backgroundImage: `url(${brand('ptd_gym_hero.jpg')})` }}>
    <Embers pulse={pulse} />
    <div>
      <div className="studio-top">
        <img src={coachPortrait(coach)} alt="" width="44" height="44" />
        <div className="studio-greet">
          <b>{name ? hello + ', ' + name : hello}</b>
          <span>{total ? t('{0} of {1} sets done', fmtNum(done), fmtNum(total)) : t('Add an exercise to begin')}</span>
        </div>
        {streak > 0 && <span className="studio-streak"><Icon name="flame" />{t('{0} week streak', streak)}</span>}
      </div>
      <div className="studio-week" role="list" aria-label={t('This week')}>
        {week.map(d => <span key={d.iso} role="listitem" className={(trained.has(d.iso) ? 'done' : '') + (d.iso === today ? ' today' : '')}
          aria-label={t(DAYS[d.wd]) + (trained.has(d.iso) ? ', ' + t('Done') : '')}>
          {trained.has(d.iso) ? <Icon name="check" /> : t(DAYS[d.wd]).slice(0, 1)}
        </span>)}
      </div>
    </div>
    <div className="studio-foot">
      <div className="studio-cue">
        {ex && left > 0 ? <>{t('Up next')}<b className={exerciseNameClass(ex)}>{exerciseNameFor(ex)}</b>{left === 1 ? t('Last set. Make it clean.') : t('{0} sets to go. Control the way down.', fmtNum(left))}</>
          : <>{t('All sets done')}<b>{t('Finish when you are ready.')}</b></>}
      </div>
      <StudioRest load={load} />
    </div>
  </div>
}

/**
 * Everything the dark studio adds to a workout in progress, as one piece for views/Workout.jsx:
 * the spark layer, the header, and the celebration card when the session is finished and saved.
 */
export function StudioStage() {
  useCelebrateFinish(workoutCelebrationSheet)
  return <><StudioBurstLayer /><StudioHeader /></>
}
