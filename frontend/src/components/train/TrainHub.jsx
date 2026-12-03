import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { currentLoc } from '../../lib/nav.js'
import { useStore } from '../../store/useStore.js'
import { t, tn, exerciseNameClass, exerciseNameFor } from '../../lib/i18n.js'
import { DAYS, fmtNum, isoOf, todayISO, weekDayOffset, weekStartOf } from '../../lib/format.js'
import { effectiveRoutineIds, effectiveRoutines, setsRepsOf } from '../../lib/history.js'
import { deriveSessionName } from '../../lib/session-merge.js'
import { EXIDX } from '../../lib/exercises.js'
import { MUSCLE_NAME, loadOfRoutine, rankOf } from '../../lib/muscles.js'
import { fatigueOf } from '../../lib/recovery.js'
import { activityStimuli } from '../../lib/activities.js'
import { streakInfo } from '../../lib/streak.js'
import { useMemberFuel } from '../../lib/use-member-fuel.js'
import {
  DEFAULT_EQUIPMENT, EQUIPMENT, REGIONS, TIERS, adaptPlannedSession, adaptedToday, applyAdapt, cleanEquipment,
  expireAdapt, plannedMinutes, readinessOf, tierOf, undoAdapt,
} from '../../lib/quick-adapt.js'
import { startOrPreview, startPickerSheet } from '../StartSheets.jsx'
import { Thumb } from '../Media.jsx'
import BodyMap from '../BodyMap.jsx'
import Icon from '../Icon.jsx'
import '../../train-hub.css'

const brand = file => (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/') + 'brand/' + file
const still = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// A number that counts to its new value when it changes (the hero's minutes). Still under Reduce Motion.
function useCountUp(value, ms = 420) {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    const start = from.current
    from.current = value
    if (start === value || still() || typeof requestAnimationFrame !== 'function') { setShown(value); return }
    const t0 = performance.now()
    let raf = requestAnimationFrame(function step(now) {
      const k = Math.min(1, (now - t0) / ms)
      setShown(Math.round(start + (value - start) * (1 - (1 - k) ** 3)))
      if (k < 1) raf = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(raf)
  }, [value, ms])
  return shown
}

const KIT_LABEL = () => ({ gym: t('Full gym'), dumbbells: t('Dumbbells'), bodyweight: t('Bodyweight') })
const TIER_LABEL = () => ({ 20: t('Burst'), 30: t('Boost'), 45: t('Power'), 60: t('Endurance') })
// The tier's full name, as onboarding shows it (components/onboarding/Tiers.jsx TIER_TEXT).
const TIER_NAME = () => ({ 20: t('Burst 20'), 30: t('Boost 30'), 45: t('Power 45'), 60: t('Endurance 60') })
const REGION_LABEL = () => ({ chest: t('Chest'), back: t('Back'), legs: t('Legs'), shoulders: t('Shoulders'), arms: t('Arms'), core: t('Core') })
// The map's own bands (views/Stats.jsx): ready below a quarter, recovering to a half, tired above.
const FATIGUE_BANDS = [{ at: 0.25, level: 2 }, { at: 0.5, level: 4, exclusive: true }]
const REASON = () => ({ sore: t('sore muscle'), equipment: t('no kit for it'), time: t('to fit the time') })
const nameOf = id => (EXIDX[id] ? exerciseNameFor(EXIDX[id]) : String(id))

// The week as ovals: a tick on a day that was trained, a dot on a day with a plan, today outlined.
function DayStrip({ S, today }) {
  const ws = weekStartOf(S)
  const now = new Date(today + 'T12:00:00')
  const first = new Date(now); first.setDate(now.getDate() - weekDayOffset(now.getDay(), ws))
  const done = new Set(S.workouts.map(w => w.d))
  const days = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(first); d.setDate(first.getDate() + i)
    const iso = isoOf(d)
    const state = done.has(iso) ? 'done' : effectiveRoutineIds(S, iso).length ? 'plan' : 'rest'
    days.push({ iso, wd: d.getDay(), n: d.getDate(), state })
  }
  return <div className="th-strip" role="list" aria-label={t('This week')}>
    {days.map(d => <div key={d.iso} role="listitem" className={'th-day ' + d.state + (d.iso === today ? ' today' : '')}
      aria-label={t(DAYS[d.wd]) + ' ' + d.n + ', ' + (d.state === 'done' ? t('Done') : d.state === 'plan' ? t('Planned') : t('Rest day'))}>
      <span aria-hidden="true">{t(DAYS[d.wd])}</span>
      <b aria-hidden="true">{d.n}</b>
      <span className="th-mark" aria-hidden="true">{d.state === 'done' && <Icon name="check" />}</span>
    </div>)}
  </div>
}

/**
 * Room 3, the Train hub: what today's session is, one tap to start it, and one tap to reshape it
 * for the time, the kit and the muscles that are sore (lib/quick-adapt.js decides, this draws).
 * For members only; Plan's own schedule and routines stay below it.
 */
export default function TrainHub() {
  const nav = useNavigate()
  const loc = currentLoc()
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const update = useStore(s => s.update)
  const today = todayISO()
  const [fuel] = useMemberFuel(user?.id ?? null)
  const [mapOpen, setMapOpen] = useState(false)
  const search = loc?.search || (typeof window !== 'undefined' ? (window.location.hash.split('?')[1] || '') : '')
  const wantAdapt = new URLSearchParams(search).get('adapt') === '1'
  const adapted = adaptedToday(S, today)
  const [adaptOpen, setAdaptOpen] = useState(() => wantAdapt || adapted)
  useEffect(() => { if (wantAdapt || adapted) setAdaptOpen(true) }, [wantAdapt, adapted])

  // Yesterday's adaptation was for yesterday.
  useEffect(() => {
    if (S.ptdAdapt?.day && S.ptdAdapt.day < today) update(s => { expireAdapt(s, today) })
  }, [S.ptdAdapt?.day, today, update])

  const routines = effectiveRoutines(S, today)
  const live = !!S.active
  const opts = adapted ? S.ptdAdapt.opts : null
  const minutesNow = plannedMinutes(S, today)
  const tier = opts ? opts.tierMinutes : S.ptdTier ? tierOf(S.ptdTier).minutes : null
  const kit = opts ? opts.equipment : cleanEquipment(S.ptdEquip)
  const sore = opts ? opts.excludedMuscles : []
  // What the adaptation changed, read back from the plan as it was before it.
  const diff = useMemo(() => (adapted ? adaptPlannedSession(S, S.ptdAdapt.opts, today).diff : null), [adapted, S.ptdAdapt, today]) // eslint-disable-line react-hooks/exhaustive-deps

  const choose = change => {
    if (live || !routines.length) return
    const next = { tierMinutes: tier ?? tierOf(minutesNow).minutes, equipment: kit, excludedMuscles: sore, ...change }
    // Worked out on the state as it is, written in one change: the draft copies only what it touches.
    const result = adaptPlannedSession(useStore.getState().S, next, today)
    // For today only: the session length and kit chosen in onboarding (S.ptdTier, S.ptdEquip)
    // stay as they are, so Undo and tomorrow both show them again.
    update(s => { applyAdapt(s, result) })
  }
  const undo = () => update(s => { undoAdapt(s) })
  const toggleSore = slugs => {
    const all = [].concat(slugs)
    const on = all.every(m => sore.includes(m))
    choose({ excludedMuscles: on ? sore.filter(m => !all.includes(m)) : [...new Set([...sore, ...all])] })
  }

  // Today's "Sync plan" asked for a tier: applied once, here, and then forgotten.
  const asked = S.ptdSyncAsk
  useEffect(() => {
    if (!asked) return
    const now = useStore.getState().S
    const ask = now.ptdSyncAsk
    const due = !!ask && ask.d === today && !now.active && effectiveRoutines(now, today).length > 0
    const minutes = due ? tierOf(ask.minutes ?? now.ptdTier).minutes : null
    const base = now.ptdAdapt?.day === today ? now.ptdAdapt.opts : { equipment: cleanEquipment(now.ptdEquip), excludedMuscles: [] }
    const result = due ? adaptPlannedSession(now, { ...base, tierMinutes: minutes }, today) : null
    update(s => {
      delete s.ptdSyncAsk
      if (!result) return
      applyAdapt(s, result)
    })
  }, [asked, today, update])

  const shownMinutes = useCountUp(minutesNow)
  const streak = useMemo(() => streakInfo(S, today).current, [S.workouts, S.weekStart, S.streakRule, today]) // eslint-disable-line react-hooks/exhaustive-deps
  const slots = routines.flatMap(r => r.ex || [])
  const first = slots.find(s => EXIDX[s.id]) || null
  const thumbs = [...new Set(slots.map(s => s.id))].filter(id => EXIDX[id]).slice(0, 4)
  const muscles = useMemo(() => rankOf(loadOfRoutine({ ex: slots })).worked.slice(0, 2).map(m => t(MUSCLE_NAME[m] || m)), [slots]) // eslint-disable-line react-hooks/exhaustive-deps
  const name = (user?.name || '').trim().split(/\s+/)[0]
  const title = live ? S.active.name : routines.length ? deriveSessionName(routines.map(r => r.name)) : t('Rest day')
  const start = () => {
    if (live) nav('/workout')
    else if (routines.length) startOrPreview(effectiveRoutineIds(S, today))
    else startPickerSheet()
  }

  const now = useMemo(() => Date.now(), [S.workouts]) // eslint-disable-line react-hooks/exhaustive-deps
  const fatigue = useMemo(() => fatigueOf(S.workouts, now, { unit: S.unit, activities: activityStimuli(S, now) }), [S.workouts, S.unit, S.activities, now]) // eslint-disable-line react-hooks/exhaustive-deps
  const fuelDay = fuel?.status === 'ready' ? fuel.days?.[today] : null
  const hasFuel = !!fuelDay && fuelDay.kcal != null
  const onPace = hasFuel && fuelDay.target?.kcal > 0 && fuelDay.kcal <= fuelDay.target.kcal * 1.05
  const kitLabel = KIT_LABEL(), tierLabel = TIER_LABEL(), regionLabel = REGION_LABEL()
  const reason = REASON()
  // One line a slot: a swap carries its new set count with it, so nothing is said twice.
  const setsOf = id => diff?.sets.find(x => x.id === id)
  const swappedTo = new Set(diff ? diff.swapped.map(x => x.to) : [])
  const changes = diff ? [
    ...diff.swapped.map(x => t('{0} becomes {1}', nameOf(x.from), nameOf(x.to)) + (setsOf(x.to) ? ', ' + t('{0} sets', fmtNum(setsOf(x.to).to)) : '')),
    ...diff.removed.map(x => t('{0} left out: {1}', nameOf(x.id), reason[x.reason] || '')),
    ...diff.sets.filter(x => !swappedTo.has(x.id)).map(x => t('{0}: {1} sets, was {2}', nameOf(x.id), fmtNum(x.to), fmtNum(x.from))),
  ] : []

  return <section className="train-hub" data-testid="train-hub" aria-label={t('Today’s training')}>
    <div className="th-eyebrow-row">
      <span className="ptd-pill rose">{t('Personalized')}</span>
      {streak > 0 && <span className="ptd-pill flame"><Icon name="flame" />{t('{0} week streak', streak)}</span>}
    </div>
    <DayStrip S={S} today={today} />

    <div className="th-hero">
      <div className="th-hero-photo" style={{ backgroundImage: `url(${brand('ptd_coach_helps.jpg')})` }} aria-hidden="true" />
      <div className="th-hero-body">
        <div className="th-hero-top">
          <span className="th-ready">{name ? t('Get ready, {0}', name) : t('Get ready')}</span>
          {adapted && kit !== DEFAULT_EQUIPMENT && <span className="th-hpill ice">{t('Hotel ready')}</span>}
        </div>
        <div className="th-live">{t('Coach’s session for today')}</div>
        <h2>{title}</h2>
        <div className="th-glass">
          <div className="th-pills">
            {name && <span className="th-hpill special">{t('Special for {0}', name)}</span>}
            <span className="th-hpill">{kitLabel[kit]}</span>
          </div>
          {routines.length > 0 && <>
            <div className="th-big" data-testid="th-minutes"><strong>{fmtNum(shownMinutes)}</strong><span>{t('min')}</span></div>
            {/* The big number is an estimate of the plan as it stands (work, rest and changeovers),
                which can sit well under the tier: a Burst 20 plan of three lifts is about 13 min.
                Named side by side, the two do not read as a mistake. */}
            {tier != null && <div className="th-sub" data-testid="th-tierline">{t('{0} session, about {1} min', TIER_NAME()[tier], fmtNum(minutesNow))}</div>}
            <div className="th-sub">{muscles.length ? muscles.join(', ') : tn('{0} exercise', '{0} exercises', slots.length)}</div>
          </>}
          {!routines.length && <div className="th-sub">{t('Nothing planned today. Pick a workout or rest.')}</div>}
          {thumbs.length > 0 && <div className="th-thumbs">
            {thumbs.map(id => <span className="th-thumb" key={id} aria-hidden="true"><Thumb ex={EXIDX[id]} /></span>)}
            <button type="button" className="th-go" onClick={start} aria-label={live ? t('Resume workout') : t('Start workout now')}><Icon name="chevronRight" /></button>
          </div>}
        </div>
        {first && <div className="th-first">
          <span className="th-thumb" aria-hidden="true"><Thumb ex={EXIDX[first.id]} /></span>
          <div style={{ minWidth: 0 }}>
            <div className={'th-first-n ' + exerciseNameClass(EXIDX[first.id])}>{nameOf(first.id)}</div>
            <div className="th-first-s">{setsRepsOf(first)}</div>
          </div>
        </div>}
        {hasFuel && <div className="th-fuel" data-testid="th-fuel">
          <div style={{ minWidth: 0 }}>
            <div className="th-fuel-k">{t('Daily fuel')}</div>
            <div className="th-fuel-v">{fmtNum(Math.round(fuelDay.kcal))} kcal{fuelDay.protein != null ? ' · ' + t('{0} g protein', fmtNum(Math.round(fuelDay.protein))) : ''}</div>
          </div>
          {onPace && <span className="th-hpill mint">{t('On pace')}</span>}
        </div>}
        <button type="button" className="th-cta" data-testid="th-start" onClick={start}>
          <Icon name="play" />{live ? t('Resume workout') : routines.length ? t('Start workout now') : t('Choose a workout')}
        </button>
        <button type="button" className="th-custom" disabled={live}
          onClick={() => nav('/coach', { state: { from: '/plan', prompt: t('Change today’s workout for me — ') } })}>
          <Icon name="sparkles" /><span className="grow">{t('Ask Coach to change today')}</span><Icon name="chevronRight" />
        </button>
      </div>
    </div>

    {routines.length > 0 && <div className="ptd-card th-adapt">
      <button type="button" className="th-adapt-toggle" aria-expanded={adaptOpen} onClick={() => setAdaptOpen(v => !v)}>
        <span className="th-adapt-toggle-t">
          <strong>{t('Adjust today (time, hotel gym, sore muscles)')}</strong>
          <small>{adapted ? t('Adjusted for today · tap to edit or undo') : t('Only for today — your plan comes back tomorrow')}</small>
        </span>
        <Icon name={adaptOpen ? 'chevronUp' : 'chevronDown'} className="chev" />
      </button>
      {adaptOpen && <div className="th-adapt-body">
        <div className="th-tiers" role="group" aria-label={t('Session length')}>
          {TIERS.map(x => <button key={x.minutes} type="button" disabled={live} aria-pressed={tier === x.minutes}
            className={'th-tier' + (tier === x.minutes ? ' on' : '')} onClick={() => choose({ tierMinutes: x.minutes })}>
            <span>{tierLabel[x.minutes]}</span><b>{t('{0} min', fmtNum(x.minutes))}</b>
          </button>)}
        </div>
        <div className="th-chips" role="group" aria-label={t('Equipment')}>
          {EQUIPMENT.map(k => <button key={k} type="button" disabled={live} aria-pressed={kit === k}
            className={'th-chip' + (kit === k ? ' on' : '')} onClick={() => choose({ equipment: k })}>{kitLabel[k]}</button>)}
        </div>
        <div className={'th-diff-wrap' + (adapted ? ' open' : '')} aria-live="polite">
          <div className="th-diff-in">
            {adapted && <div className="th-diff" data-testid="th-diff">
              <div className="th-diff-head">
                <strong>{t('Adapted for today: about {0} min, was {1}', fmtNum(diff.minutes.after), fmtNum(diff.minutes.before))}</strong>
                <button type="button" className="th-undo" onClick={undo}><Icon name="undo" /> {t('Undo')}</button>
              </div>
              {changes.length > 0 ? <ul>{changes.map((line, i) => <li key={i}>{line}</li>)}</ul>
                : <ul><li>{t('Nothing in today’s plan trains it first, so the plan stays as it is.')}</li></ul>}
            </div>}
          </div>
        </div>
        <div className="th-ready-inline">
          <div className="th-kicker">{t('Muscle readiness')}</div>
          <h3>{t('Tap a sore muscle to adapt around it')}</h3>
          <div className="th-regions">
            {REGIONS.map(r => {
              const pct = readinessOf(fatigue, r.id)
              const on = r.muscles.every(m => sore.includes(m))
              return <button key={r.id} type="button" disabled={live} aria-pressed={on}
                className={'th-region' + (on ? ' sore' : pct < 75 ? ' low' : '')} onClick={() => toggleSore(r.muscles)}>
                <span>{regionLabel[r.id]}</span><b>{on ? t('Sore') : fmtNum(pct) + '%'}</b>
              </button>
            })}
          </div>
          <button type="button" className="th-maptoggle" aria-expanded={mapOpen} onClick={() => setMapOpen(v => !v)}>
            <Icon name="person" />{mapOpen ? t('Hide the body map') : t('Pick on the body map, front and back')}
          </button>
          {mapOpen && <BodyMap className="tappable" load={fatigue} thresholds={FATIGUE_BANDS} body={S.body}
            selected={sore} onMuscle={live ? undefined : slug => toggleSore(slug)} />}
          {sore.length > 0 && <div className="th-sore">
            {sore.map(m => <button key={m} type="button" disabled={live} onClick={() => toggleSore(m)} aria-label={t('{0}: no longer sore', t(MUSCLE_NAME[m] || m))}>
              {t(MUSCLE_NAME[m] || m)}<Icon name="xmark" />
            </button>)}
          </div>}
        </div>
      </div>}
    </div>}
  </section>
}
