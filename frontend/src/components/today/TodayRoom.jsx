import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../../store/useStore.js'
import { t, tn, dateLocale } from '../../lib/i18n.js'
import { fmtNum, todayISO } from '../../lib/format.js'
import { COACHES, coachOf, coachPortrait } from '../../lib/ptd-coaches.js'
import { READINESS, briefFor, comebackFor, dayPart, firstMission, flavorOf, nextFlavor, readinessOf, ringsFor, stageFor, stagesSeenAfter } from '../../lib/ptd-today.js'
import { FIXED_MEAL, prescribeNextMeal } from '../../lib/ptd-meal-pick.js'
import { plannedMinutes } from '../../lib/quick-adapt.js'
import { habitDays, habitWalk, reconcileFoodDays } from '../../lib/ptd-habit.js'
import { Button, Slider } from '../ui.jsx'
import Icon from '../Icon.jsx'
import CoachFace from '../CoachFace.jsx'
import Ring from './Ring.jsx'
import CoachBrief from './CoachBrief.jsx'
import { restoredDaysOf } from '../../lib/ptd-restore.js'
import { isOn } from '../../lib/modules.js'
import '../../today-room.css'

// Room 1, Today, for members: the header (streak and shields, atmosphere, coach), the three rings,
// the coach's brief, the readiness slider and the two cards that lead into Food and Train. Home
// (views/Home.jsx) renders it above the week card; everything it shows is read from the profile
// and from the member's nutrition, and a figure that is not there is left out, never made up.
const GREETING = { morning: 'Good morning, {0}', afternoon: 'Good afternoon, {0}', evening: 'Good evening, {0}' }
const FLAVOR_NAME = { sky: 'Sunlit sky', apricot: 'Warm apricot', teal: 'Evening teal' }
const RING_COLOR = { fuel: '#de6969', strength: '#6d4aff', recovery: '#f59e0b' }
const MISSION_STEP = { meal: ['utensils', 'Log your first meal to get a score'], session: ['dumbbell', 'Do your first session'] }
const base = () => { const b = import.meta.env?.BASE_URL || '/'; return b.endsWith('/') ? b : b + '/' }

/** Ask the dock to open its quick-log menu (components/RoomDock.jsx listens). */
export const openQuickLog = () => window.dispatchEvent(new CustomEvent('ptd:quicklog'))

export default function TodayRoom({ fuel, tally, session, restDay, done, onStart, coachAction, trouble }) {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const update = useStore(s => s.update)
  const loaded = useStore(s => s.ready) !== false
  const today = todayISO()
  const fuelDay = fuel?.days?.[today] || null
  const [pickCoach, setPickCoach] = useState(false)
  const coach = coachOf(S.ptdCoach)
  const theme = typeof document !== 'undefined' ? document.documentElement.dataset.theme : 'dark'
  const flavor = flavorOf(theme, S.ptdFlavor)
  const first = String(user?.name || '').trim().split(/\s+/)[0] || t('there')

  // The day streak and its shields, from what was really logged (lib/ptd-habit.js).
  const [habit, mealDays, activeDays] = useMemo(() => {
    const { days, activeDays } = habitDays(S, fuel?.days)
    return [habitWalk({ activeDays, flexWeekday: Number.isInteger(S.ptdFlexDay) ? S.ptdFlexDay : null, restoredDays: restoredDaysOf(S), today }), Object.values(days).filter(d => d.meal).length, activeDays]
  }, [S.workouts, S.ptdFoodDays, S.ptdFlexDay, S.ptdRestores, fuel, today]) // eslint-disable-line react-hooks/exhaustive-deps
  // The service answers for two weeks only; remember logged days and drop days explicitly marked
  // logged: false. Check live store state first so unchanged fuel loads never trigger a PUT /api/data.
  useEffect(() => {
    if (!fuel?.days || !reconcileFoodDays(useStore.getState().S, fuel.days).changed) return
    update(s => {
      const { changed, next } = reconcileFoodDays(s, fuel.days)
      if (changed) s.ptdFoodDays = next
    })
  }, [fuel, update])

  const ready = S.ptdReadiness?.d === today ? S.ptdReadiness.v : null
  const [slide, setSlide] = useState(ready ?? 1)
  useEffect(() => { if (ready != null) setSlide(ready) }, [ready])

  // The day-1 mission (lib/ptd-today.js): a member who has logged nothing yet gets two first
  // steps. It is remembered the moment it is first shown, so it stays for the second step after
  // the first is done; never before the profile has loaded, when everyone looks new.
  const mission = firstMission({ workouts: Array.isArray(S.workouts) ? S.workouts.length : 0, mealDays, started: S.ptdMission })
  const startMission = loaded && mission.start
  useEffect(() => { if (startMission) update(s => { s.ptdMission = today }) }, [startMission]) // eslint-disable-line react-hooks/exhaustive-deps

  // After three quiet days the comeback card takes the mission's place, and the stage cards
  // (day 7, 14, 30 and 66) introduce one new thing at a time; both rules are in lib/ptd-today.js.
  // `put` hides a card the moment it is put away, before the profile save comes back.
  const [put, setPut] = useState({})
  const comeback = comebackFor({ activeDays, today, dismissed: S.ptdComebackDismissed })
  const showComeback = loaded && comeback.show && !put.comeback
  // The day-30 card opens the progress photos, which the Body module owns: with Body off it is skipped.
  const staged = loaded && !showComeback && !put.stage ? stageFor({ commitAt: S.ptdCommitAt, activeDays, today, seen: S.ptdStagesSeen }) : null
  const stage = staged && staged.to === '/progress-photos' && !isOn(S, 'body') ? null : staged
  const named = String(user?.name || '').trim().split(/\s+/)[0]
  const hideComeback = () => { update(s => { s.ptdComebackDismissed = today }); setPut(p => ({ ...p, comeback: true })) }
  const seeStage = go => {
    update(s => { s.ptdStagesSeen = stagesSeenAfter(s.ptdStagesSeen, stage.day) })
    setPut(p => ({ ...p, stage: true }))
    if (go) nav(stage.to)
  }
  // Macro- and time-aware next-meal prescription from the member's onboarding prefs + live food log.
  const remainingKcal = fuelDay?.target?.kcal != null && fuelDay?.kcal != null ? Math.max(0, Math.round(fuelDay.target.kcal - fuelDay.kcal)) : null
  const remainingProtein = fuelDay?.target?.protein != null && fuelDay?.protein != null ? Math.max(0, Math.round(fuelDay.target.protein - fuelDay.protein)) : null
  const nextMeal = prescribeNextMeal({
    liked: S.ptdLikedFoods, diet: S.ptdDiet, allergies: S.ptdAllergies,
    remainingKcal, remainingProtein, hour: new Date().getHours(), today,
  })
  const meal = nextMeal?.meal || FIXED_MEAL
  const level = readinessOf(slide)
  const [fuelRing, strengthRing, recoveryRing] = ringsFor({ fuel: fuelDay, tally, readiness: ready })
  const [food, train] = briefFor({ fuel: fuelDay, session, restDay, done, active: !!S.active })
  const waterMl = Number(S.ptdWater?.[today]) || 0
  const estMin = session && !done && !S.active ? plannedMinutes(S, today) : 0
  const tier = estMin > 0 ? estMin : ([20, 30, 45, 60].includes(S.ptdTier) ? S.ptdTier : null)

  const cycleFlavor = () => {
    const n = nextFlavor(flavor)
    update(s => { s.theme = n.theme; s.ptdThemeChosen = true; if (n.flavor) s.ptdFlavor = n.flavor })
  }
  const setReadiness = v => update(s => { s.ptdReadiness = { d: today, v } })
  // Sync plan: the session length the readiness asks for becomes the member's tier, which the
  // Train room's adapter applies to today's session (lib/quick-adapt.js, there with its Undo).
  const [synced, setSynced] = useState(null)
  const syncPlan = () => {
    update(s => { s.ptdReadiness = { d: today, v: slide }; s.ptdTier = level.minutes; s.ptdSyncAsk = { d: today, minutes: level.minutes } })
    setSynced(level.minutes)
    nav('/plan')
  }

  const weekStrip = useMemo(() => {
    const activeSet = new Set(activeDays)
    const shieldSet = new Set(habit.shieldDays || [])
    const anchor = new Date(today + 'T12:00:00')
    const out = []
    for (let i = 6; i >= 0; i--) {
      const d = new Date(anchor)
      d.setDate(anchor.getDate() - i)
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const wd = new Intl.DateTimeFormat(dateLocale(), { weekday: 'narrow' }).format(d)
      out.push({ iso, wd, dayNum: d.getDate(), done: activeSet.has(iso), shield: shieldSet.has(iso), isToday: iso === today })
    }
    return out
  }, [activeDays, habit.shieldDays, today])

  return (
    <div className={'today-room flavor-' + flavor}>
      <div className="today-top">
        <span className="today-eyebrow">PTD AI COACH<span className="today-eyebrow-place"> · DUBAI</span></span>
        <span className="today-top-r">
          <button type="button" className="ptd-pill flame today-streak-btn" onClick={() => nav('/stats')}
            aria-label={tn('{0} day streak', '{0} day streak', habit.streak) + ', ' + tn('{0} shield', '{0} shields', habit.shields)}>
            <Icon name="flame" /><span>{t('{0}d', String(habit.streak))}</span>
            <span className="today-pill-sep" aria-hidden="true" />
            <Icon name="snowflake" /><span>{habit.shields}</span>
          </button>
          <button type="button" className="iconbtn today-flavor" onClick={cycleFlavor}
            aria-label={t('Atmosphere: {0}. Change', t(FLAVOR_NAME[flavor]))}>
            <Icon name={flavor === 'teal' ? 'moon' : flavor === 'apricot' ? 'sunrise' : 'sun'} />
          </button>
          <button type="button" className="today-avatar" onClick={() => setPickCoach(o => !o)} aria-expanded={pickCoach}
            aria-label={t('Your coach: {0}. Coach and settings', coach.name) + (trouble ? ', ' + t('Connection problem') : '')}>
            <img src={coachPortrait(coach)} alt="" width="40" height="40" />{trouble && <span className="tab-dot" aria-hidden="true" />}
          </button>
        </span>
      </div>
      {/* Behind the avatar: the four coach personas, and Settings (a dot on the avatar says the sync is stuck). */}
      {pickCoach && <div className="today-menu">
        <div className="today-coaches" role="radiogroup" aria-label={t('Your coach')}>
          {COACHES.map(c => (
            <button key={c.id} type="button" role="radio" aria-checked={c.id === coach.id} className={'today-coach' + (c.id === coach.id ? ' on' : '')}
              onClick={() => { update(s => { s.ptdCoach = c.id }); setPickCoach(false) }}>
              <img src={coachPortrait(c)} alt="" width="48" height="48" />
              <span className="today-coach-n">{c.name}</span>
              <span className="today-coach-r">{t(c.role)}</span>
            </button>
          ))}
        </div>
        <button type="button" className="today-settings" data-tour="settings-gear" onClick={() => nav('/settings', { state: { from: '/home' } })}>
          <Icon name="gear" /><span>{t('Settings')}</span>{trouble && <span className="ptd-pill gold">{t('Connection problem')}</span>}<Icon name="chevronRight" className="chev" />
        </button>
      </div>}
      <div className="hdr today-hdr"><div>
        <h1>{flavor === 'apricot' && habit.streak > 0 ? t('Great momentum, {0}', first) : t(GREETING[dayPart(new Date().getHours())], first)}</h1>
        <div className="sub">{flavor === 'apricot' ? t('Your daily coaching') : new Date().toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      </div></div>

      <button type="button" className="today-week" onClick={() => nav('/stats')} aria-label={t('Last 7 days activity')}>
        {weekStrip.map(d => (
          <span key={d.iso} className={'today-wday' + (d.done ? ' done' : d.shield ? ' shield' : '') + (d.isToday ? ' now' : '')}>
            <span className="today-wday-l">{d.wd}</span>
            <span className="today-wday-c" aria-hidden="true">
              {d.done ? <Icon name="check" /> : d.shield ? <Icon name="snowflake" /> : d.dayNum}
            </span>
          </span>
        ))}
      </button>

      {showComeback && <section className="ptd-card today-comeback" data-comeback aria-labelledby="today-comeback-h">
        <button type="button" className="today-card-x" onClick={hideComeback} aria-label={t('Hide for today')}><Icon name="xmark" /></button>
        <h2 id="today-comeback-h" className="today-comeback-h">{named ? t('Good to see you, {0}.', named) : t('Good to see you.')}</h2>
        <p className="today-comeback-p">{t('Nothing to catch up on. Your plan moved with you.')}</p>
        <div className="today-comeback-coach">
          <span className="today-comeback-who" style={{ color: coach.ink }}>{coach.name}</span>
          <p>{t('Today is one short session and one meal photo. That is all.')}</p>
        </div>
        <div className="today-comeback-rows">
          <button type="button" className="today-comeback-row" onClick={() => nav('/plan')}>
            <span className="today-comeback-ic" aria-hidden="true"><Icon name="dumbbell" /></span>
            <span className="today-comeback-t"><b>{t('One short session')}</b><span>{session && !done && !restDay ? session : t('Pick one that fits your day.')}</span></span>
            <Icon name="chevronRight" className="chev" />
          </button>
          <button type="button" className="today-comeback-row" onClick={() => nav('/food?log=photo')}>
            <span className="today-comeback-ic" aria-hidden="true"><Icon name="camera" /></span>
            <span className="today-comeback-t"><b>{t('One meal photo')}</b><span>{t('Lunch or dinner, your pick.')}</span></span>
            <Icon name="chevronRight" className="chev" />
          </button>
        </div>
        <button type="button" className="today-cta ink" onClick={() => nav('/plan')}>{t('Start small today')}</button>
        <button type="button" className="today-comeback-link" onClick={() => nav('/coach', { state: { from: '/home' } })}>{t('Change my plan')}</button>
      </section>}

      {!showComeback && loaded && mission.show && <section className="ptd-card today-menu" data-mission aria-label={t('Your first steps')}>
        <div className="today-eye-s">{t('YOUR FIRST STEPS')}</div>
        {mission.steps.map(step => (
          <button key={step.id} type="button" className="today-settings" data-done={step.done} onClick={() => nav(step.to)}>
            <Icon name={step.done ? 'checkCircle' : MISSION_STEP[step.id][0]} /><span>{t(MISSION_STEP[step.id][1])}</span>
            {step.done && <span className="ptd-pill mint">{t('Done')}</span>}<Icon name="chevronRight" className="chev" />
          </button>
        ))}
      </section>}

      {stage && <section className="ptd-card today-stage" data-stage aria-label={t('New for you')}>
        <button type="button" className="today-stage-go" onClick={() => seeStage(true)}>
          <span className="today-stage-ic" aria-hidden="true"><Icon name="sparkles" /></span>
          <span className="today-stage-t"><span className="today-eye-s">{t('NEW FOR YOU')}</span><span>{t(stage.text)}</span></span>
          <Icon name="chevronRight" className="chev" />
        </button>
        <button type="button" className="today-card-x" onClick={() => seeStage(false)} aria-label={t('Dismiss')}><Icon name="xmark" /></button>
      </section>}

      <section className="ptd-card today-coach-card">
        <div className="today-coach-row">
          <CoachFace coach={coach} size={64} />
          <div className="today-brief">
            <div className="today-eye-s" style={{ color: coach.ink }}>{t('{0} · DAILY BRIEF', coach.name.toUpperCase())}<i className="today-live" aria-hidden="true" /></div>
            <CoachBrief fallback={[t(food[0], ...food.slice(1)), t(train[0], ...train.slice(1))]} />
          </div>
        </div>
        <div className="today-coach-actions">
          {coachAction}
          <Button icon="camera" onClick={() => nav('/food?log=photo')}>{t('Scan meal')}</Button>
        </div>
      </section>

      <div className="today-split">
        <section className="today-session">
          <div className="today-session-ph">
            <img src={base() + 'brand/ptd_gym_hero.jpg'} alt="" fetchPriority="high" decoding="async" />
            {tier && session && !done && !S.active && <span className="today-session-min">{t('{0}m', String(tier))}</span>}
          </div>
          <span className="today-session-eye">{t('TODAY’S SESSION')}</span>
          <h2>{S.active ? S.active.name : done ? t('Session done') : session || t('Rest day')}</h2>
          <div className="today-session-in">
            <span className="today-session-k">{t('DAILY FUEL')}</span>
            <span className="today-session-v">{fuelDay?.kcal != null
              ? `${fmtNum(Math.round(fuelDay.kcal))} kcal` + (fuelDay.protein != null ? ` · ${fmtNum(Math.round(fuelDay.protein))} g P` : '')
              : t('No meals logged today')}</span>
          </div>
          <button type="button" className="today-cta gold" onClick={onStart}>
            {S.active ? t('Resume workout') : session && !done ? t('Start workout now') : t('Choose a workout')}
          </button>
          {!S.active && session && !done && (
            <button type="button" className="today-session-alt" onClick={() => nav('/plan?adapt=1')}>
              {t('Short on time or hotel gym? Adjust today')}
            </button>
          )}
        </section>
        <section className="today-meal" data-meal={meal.id}>
          {meal.img
            ? <img src={base() + 'brand/' + meal.img} alt="" decoding="async" />
            : <div className="today-meal-art" aria-hidden="true"><span><Icon name="utensils" /></span></div>}
          <div className="today-meal-b">
            <span className="ptd-pill rose">{remainingProtein != null && remainingProtein >= 25 ? t('{0} g protein left', fmtNum(remainingProtein)) : t('PTD pick')}</span>
            <h2>{t(meal.title)}</h2>
            <p>{t(meal.line)}</p>
            <button type="button" className="today-cta coral" onClick={openQuickLog}>{t('Snap or log meal')}</button>
            <button type="button" className="today-meal-swap"
              onClick={() => nav('/coach', { state: { from: '/home', prompt: t('Suggest a different meal that fits my remaining calories and protein today.') } })}>
              {t('Ask {0} to swap this meal', coach.name)}
            </button>
          </div>
        </section>
      </div>

      <section className="ptd-card today-rings" aria-label={t('Today at a glance')}>
        <div className="today-rings-row">
          <div className="today-ring-col">
            <Ring progress={fuelRing.progress} color={RING_COLOR.fuel}>
              <b>{fuelRing.known ? fmtNum(fuelRing.value) : '·'}</b>
            </Ring>
            <span className="today-ring-t">{t('Fuel')}</span>
            <span className="today-ring-s">{fuelRing.known ? (fuelRing.over ? t('target reached') : t('kcal left')) : t('no meals yet')}</span>
          </div>
          <div className="today-ring-col">
            <Ring progress={strengthRing.progress} color={RING_COLOR.strength}>
              <b>{strengthRing.planned ? `${strengthRing.done}/${strengthRing.planned}` : String(strengthRing.done)}</b>
            </Ring>
            <span className="today-ring-t">{t('Strength')}</span>
            <span className="today-ring-s">{t('this week')}</span>
          </div>
          <div className="today-ring-col">
            <Ring progress={recoveryRing.progress} color={RING_COLOR.recovery}>
              <b>{recoveryRing.known ? recoveryRing.value + '%' : '·'}</b>
            </Ring>
            <span className="today-ring-t">{t('Recovery')}</span>
            <span className="today-ring-s">{recoveryRing.known ? t(readinessOf(ready).label) : t('set below')}</span>
          </div>
        </div>
        <div className="today-pills">
          <span className="ptd-pill ice"><Icon name="snowflake" />{t('Hydration {0} L', fmtNum(Math.round(waterMl / 100) / 10))}</span>
          {fuelDay?.protein != null && <span className="ptd-pill rose">{t('Protein {0} g', fmtNum(Math.round(fuelDay.protein)))}{fuelDay.target?.protein ? ' / ' + fmtNum(Math.round(fuelDay.target.protein)) : ''}</span>}
          <span className="ptd-pill mint"><Icon name="shield" />{tn('{0} shield', '{0} shields', habit.shields)}</span>
        </div>
      </section>

      <section className="ptd-card today-ready">
        <div className="row between">
          <div>
            <div className="today-eye-s mint">{t('READINESS')}</div>
            <h2 className="today-ready-q">{t('How does your body feel?')}</h2>
          </div>
          <span className={'today-level tint-' + level.tint}>{t(level.label)}</span>
        </div>
        <div className={'today-slider tint-' + level.tint}>
          <Slider value={slide} min={0} max={2} step={0.05} onChange={setSlide} onEnd={() => setReadiness(slide)}
            ariaLabel={t('How does your body feel?')} ariaValueText={t(level.label)} />
        </div>
        <div className="today-ready-scale" aria-hidden="true">{READINESS.map(r => <span key={r.id}>{t(r.label)}</span>)}</div>
        <div className="today-ready-foot">
          <p className="today-ready-a">{t(level.advice)}</p>
          <button type="button" className={'today-sync tint-' + level.tint} onClick={syncPlan}>{synced ? t('{0} min set', String(synced)) : t('Sync plan')}</button>
        </div>
      </section>
    </div>
  )
}
