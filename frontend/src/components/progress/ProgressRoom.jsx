import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../../store/useStore.js'
import { t, tn, dateLocale } from '../../lib/i18n.js'

// A weekday's short name in the app's language (0 Sunday). The pack key "Sun" names the sun
// icon of the streak picker, so the flex-day picker takes its names from Intl instead.
const dayShort = n => {
  try { return new Intl.DateTimeFormat(dateLocale(), { weekday: 'short' }).format(new Date(2024, 0, 7 + n)) } catch { return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][n] }
}
import { todayISO } from '../../lib/format.js'
import { ptdMember } from '../../lib/ptd-member.js'
import { useMemberFuel } from '../../lib/use-member-fuel.js'
import { memberFoodDay, setMemberTargets } from '../../lib/api.js'
import { streakInfo } from '../../lib/streak.js'
import { HABIT_DAYS, automaticity, badgesFor, gridActiveDays, habitDays, habitWalk, heatGrid, newBadges } from '../../lib/ptd-habit.js'
import { restoreState, restoredDaysOf, restoresOf, shieldCover, todayMealCount, withRestore } from '../../lib/ptd-restore.js'
import { milestoneDue, seenAfter } from '../../lib/ptd-milestones.js'
import { firstName } from '../../lib/ptd-progress-card.js'
import { adaptedWorkoutCount } from '../../lib/quick-adapt.js'
import { SET_SPARKS } from '../../lib/particles.js'
import { Segmented } from '../ui.jsx'
import Icon from '../Icon.jsx'
import ParticleBurst from '../ParticleBurst.jsx'
import CheckInCard from './CheckInCard.jsx'
import { RestoreCard, ShieldUsedCard } from './StreakNotice.jsx'
import { milestoneSheet, shareProgress } from './MilestoneSheet.jsx'
import Ring from '../today/Ring.jsx'
import '../../progress-room.css'

// Room 4, Progress, for members: the day streak with its shields and the flex day, the 12-week
// grid with the 66-day habit figure, and the twelve badges. Stats (views/Stats.jsx) renders it
// under its header. All of it is read back from what was logged (lib/ptd-habit.js); a day with
// no data is an empty square. Above it, the day after something happened to the streak: a shield
// used, or a streak to restore with three meals today (lib/ptd-restore.js). A streak milestone is
// shown once as a sheet to share (lib/ptd-milestones.js), and an unlocked badge can be shared.
const BADGE_ICON = {
  'first-spark': 'flame', 'speed-logger': 'camera', hydration: 'snowflake', 'hotel-warrior': 'dumbbell', 'clean-precision': 'target',
  'locked-in': 'shield', 'private-baseline': 'person', 'iron-consistency': 'barbell', 'younger-engine': 'heart',
  'fasting-discipline': 'hourglass', 'monthly-standard': 'crown', 'century-club': 'trophy',
}
const LEVEL_NAME = ['Nothing logged', 'Partly logged', 'Logged', 'Peak day', 'Shield used']
const streakTier = days => (days >= 100 ? 'Top 1%' : days >= 30 ? 'Top 5%' : days >= 10 ? 'Top 15%' : days >= 3 ? 'On a roll' : null)

export default function ProgressRoom() {
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const config = useStore(s => s.config)
  const update = useStore(s => s.update)
  const nav = useNavigate()
  const member = ptdMember(config, user)
  const [fuel] = useMemberFuel(member ? user.id : null)
  const today = todayISO()
  const flex = Number.isInteger(S.ptdFlexDay) ? S.ptdFlexDay : null
  // The weekly check-in reads the member's targets and the service's estimate (the Food room's day).
  const [foodDay, setFoodDay] = useState(null)
  const memberId = member ? user.id : null
  useEffect(() => {
    if (!memberId) return
    let live = true
    memberFoodDay(today).then(d => { if (live) setFoodDay(d) }).catch(() => { if (live) setFoodDay(null) })
    return () => { live = false }
  }, [memberId, today])
  const applyCheckIn = async (next, week) => {
    await setMemberTargets(next)
    update(s => { s.ptdCheckIn = { week, kcal: next.kcal } })
    setFoodDay(d => (d ? { ...d, targets: { ...d.targets, ...next } } : d))
  }

  const view = useMemo(() => {
    const { days, activeDays } = habitDays(S, fuel?.days)
    const habit = habitWalk({ activeDays, flexWeekday: flex, restoredDays: restoredDaysOf(S), today })
    // Today's meals come from the food day loaded above (memberFoodDay); null while it is not known.
    const restore = restoreState({ activeDays, flexWeekday: flex, restores: restoresOf(S), declined: S.ptdRestoreDeclined, today, mealsToday: todayMealCount(foodDay, today) })
    const grid = heatGrid({ days, shieldDays: habit.shieldDays, today })
    const active = gridActiveDays(grid)
    const water = Object.values(S.ptdWater && typeof S.ptdWater === 'object' ? S.ptdWater : {}).map(Number).filter(Number.isFinite)
    const stats = {
      best: habit.best,
      mealsLogged: Object.values(days).filter(d => d.meal).length,
      bestWaterMl: water.length ? Math.max(...water) : 0,
      adaptedWorkouts: adaptedWorkoutCount(S),
      highScoreMeals: Number.isFinite(S.ptdHighScoreMeals) ? S.ptdHighScoreMeals : undefined,
      bodyPhotos: (S.workouts || []).filter(w => Array.isArray(w.media) && w.media.length).length + Object.keys(S.dayPhotos || {}).length,
      streakWeeks: streakInfo(S, today).best,
      fastsDone: Number.isFinite(S.ptdFastsDone) ? S.ptdFastsDone : undefined,
    }
    return { habit, grid, active, pct: automaticity(active), stats, restore }
  }, [S, fuel, flex, today, foodDay])
  const { habit, grid, active, pct, stats, restore } = view
  const cover = restore.kind === 'none' ? shieldCover(habit, today) : null
  const name = firstName(user?.name)

  // The third meal of the day after the break completes the restore: saved once, read back above.
  const restoring = useRef('')
  useEffect(() => {
    if (!member || restore.kind !== 'offer' || !restore.ready || restoring.current === restore.day) return
    restoring.current = restore.day
    update(s => { s.ptdRestores = withRestore(restoresOf(s), restore.day, today) })
  }, [member, restore.kind, restore.ready, restore.day, today]) // eslint-disable-line react-hooks/exhaustive-deps
  const declineRestore = () => update(s => { s.ptdRestoreDeclined = restore.day })

  // A milestone reached is shown once and remembered as soon as it is shown.
  const due = member ? milestoneDue({ streak: habit.streak, habitDays: active, seen: S.ptdMilestonesSeen }) : null
  const shownMilestone = useRef('')
  useEffect(() => {
    if (!due || shownMilestone.current === due.id) return
    shownMilestone.current = due.id
    update(s => { s.ptdMilestonesSeen = seenAfter(s.ptdMilestonesSeen, due.covers) })
    milestoneSheet({ milestone: due, streak: habit.streak, name })
  }, [due?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const shareBadge = b => shareProgress({ name, title: t(b.title), sub: t(b.sub) }, { title: t('Share your badge'), file: `ptd-badge-${b.id}.png` })

  // A badge reached since the last look is celebrated once, then remembered.
  const badges = badgesFor(stats)
  const fresh = newBadges(stats, S.ptdBadgesSeen)
  const freshIds = fresh.map(b => b.id).join(',')
  const [burst, setBurst] = useState(0)
  const celebrated = useRef('')
  useEffect(() => {
    if (!member || !freshIds || celebrated.current === freshIds) return
    celebrated.current = freshIds
    setBurst(n => n + 1)
    const id = setTimeout(() => update(s => { s.ptdBadgesSeen = [...new Set([...(Array.isArray(s.ptdBadgesSeen) ? s.ptdBadgesSeen : []), ...freshIds.split(',')])] }), 1200)
    return () => clearTimeout(id)
  }, [member, freshIds]) // eslint-disable-line react-hooks/exhaustive-deps

  const foodWeek = useMemo(() => {
    const raw = Array.isArray(foodDay?.week) ? foodDay.week : []
    if (!raw.length) return null
    const recent = raw.slice(-7)
    const logged = recent.filter(d => Number(d?.kcal) > 0)
    if (!logged.length) return null
    const totalKcal = Math.round(logged.reduce((s, d) => s + Number(d.kcal || 0), 0))
    const avgKcal = Math.round(totalKcal / logged.length)
    const targetKcal = Number(foodDay?.targets?.kcal) || 2200
    const maxKcal = Math.max(targetKcal, ...recent.map(d => Number(d?.kcal || 0)), 1)
    return { days: recent, totalKcal, avgKcal, maxKcal, targetKcal }
  }, [foodDay])

  if (!member) return null
  // twelve columns of seven days, oldest week first
  const weeks = Array.from({ length: 12 }, (_, w) => grid.slice(w * 7, w * 7 + 7))
  const freshSet = new Set(fresh.map(b => b.id))
  const tierBadge = streakTier(habit.streak)

  return (
    <div className="progress-room">
      {restore.kind !== 'none' && <RestoreCard restore={restore} onRestore={() => nav('/food?log=photo')} onDecline={declineRestore} />}
      {cover && <ShieldUsedCard cover={cover} />}
      <section className="ptd-card progress-streak">
        <div className="progress-streak-top">
          <div>
            <div className="progress-eye">{t('DAILY HABIT')}</div>
            <div className="progress-big progress-streak-num">
              <Icon name="flame" className="progress-flame-ic" />
              {tn('{0} day in a row', '{0} days in a row', habit.streak)}
            </div>
            <div className="progress-sub">{habit.best > habit.streak ? t('Best run: {0} days', String(habit.best)) : habit.todayDone ? t('Today is logged.') : t('Log 1 meal or workout today.')}</div>
          </div>
          <div className="progress-pills">
            {tierBadge && <span className="ptd-pill flame">{t(tierBadge)}</span>}
            <span className="ptd-pill ice"><Icon name="snowflake" />{tn('{0} shield', '{0} shields', habit.shields)}</span>
          </div>
        </div>
        <div className="progress-flex">
          <span id="ptd-flex-l" className="progress-flex-l">{t('Weekly flex day')}</span>
          <Segmented ariaLabelledby="ptd-flex-l" value={flex == null ? 'off' : String(flex)}
            options={[{ value: 'off', label: t('None') }, { value: '5', label: dayShort(5) }, { value: '6', label: dayShort(6) }, { value: '0', label: dayShort(0) }]}
            onChange={v => update(s => { s.ptdFlexDay = v === 'off' ? null : Number(v) })} />
        </div>
        <p className="progress-note">
          {habit.shields > 0
            ? t('Free shield earned every 7 active days. Flex day never breaks your run.')
            : tn('No shields left. {0} more active day earns one.', 'No shields left. {0} more active days earn one.', habit.toNextShield)}
        </p>
      </section>

      <CheckInCard day={foodDay} applied={S.ptdCheckIn} today={today} onApply={applyCheckIn} />

      {foodWeek && (
        <section className="ptd-card progress-nutr" aria-label={t('Weekly calories')}>
          <div className="progress-nutr-top">
            <div>
              <div className="progress-eye">{t('THIS WEEK’S FUEL')}</div>
              <div className="progress-big sm">{foodWeek.avgKcal.toLocaleString()} {t('kcal/day avg')}</div>
            </div>
            <span className="ptd-pill mint">{foodWeek.totalKcal.toLocaleString()} {t('kcal total')}</span>
          </div>
          <div className="progress-bars" role="img" aria-label={t('Daily calories over the last 7 days')}>
            {foodWeek.days.map(d => {
              const kcal = Math.round(Number(d?.kcal || 0))
              const hPct = Math.max(kcal > 0 ? 10 : 4, Math.min(100, Math.round((kcal / foodWeek.maxKcal) * 100)))
              const pK = Number(d?.protein_g || d?.protein || 0) * 4
              const cK = Number(d?.carbs_g || d?.carbs || 0) * 4
              const fK = Number(d?.fat_g || d?.fat || 0) * 9
              const sum = pK + cK + fK
              const pShare = sum > 0 ? Math.round((pK / sum) * 100) : 34
              const cShare = sum > 0 ? Math.round((cK / sum) * 100) : 38
              const wd = d?.date ? dayShort(new Date(d.date + 'T12:00:00').getDay()).slice(0, 1) : ''
              return (
                <div key={d.date} className="progress-bar-col">
                  <div className="progress-bar-track">
                    <div className={'progress-bar-fill' + (kcal === 0 ? ' empty' : '')} style={{ height: hPct + '%' }}>
                      {kcal > 0 && <>
                        <i className="p" style={{ flex: pShare }} />
                        <i className="c" style={{ flex: cShare }} />
                        <i className="f" style={{ flex: Math.max(10, 100 - pShare - cShare) }} />
                      </>}
                    </div>
                  </div>
                  <span className="progress-bar-lbl">{wd}</span>
                </div>
              )
            })}
          </div>
          <div className="progress-legend" aria-hidden="true">
            <span><i className="progress-dot p" />{t('Protein')}</span>
            <span><i className="progress-dot c" />{t('Carbs')}</span>
            <span><i className="progress-dot f" />{t('Fats')}</span>
          </div>
        </section>
      )}

      <section className="ptd-card progress-grid-card" aria-label={t('The last 12 weeks')}>
        <div className="progress-grid-top">
          <div>
            <div className="progress-eye">{t('THE LAST 12 WEEKS')}</div>
            <div className="progress-big sm">{t('{0} of {1} active days', String(Math.min(HABIT_DAYS, active)), String(HABIT_DAYS))}</div>
            <div className="progress-sub">{t('66 active days builds a lasting routine.')}</div>
          </div>
          <Ring progress={pct / 100} color="#6d4aff" size={72} stroke={8}><b>{pct}%</b></Ring>
        </div>
        <div className="progress-grid" role="img" aria-label={t('{0} active days in the last 12 weeks', String(active))}>
          {weeks.map((week, w) => <div key={w} className="progress-week">
            {week.map(c => <span key={c.date} className={'progress-cell l' + c.level + (c.date === today ? ' today' : '')} title={c.date + ': ' + t(LEVEL_NAME[c.level])} />)}
          </div>)}
        </div>
        <div className="progress-legend" aria-hidden="true">
          <span><i className="progress-cell l2" />{t('Logged')}</span>
          <span><i className="progress-cell l3" />{t('Peak day')}</span>
          <span><i className="progress-cell l4" />{t('Shield used')}</span>
        </div>
      </section>

      <section className="ptd-card progress-badges ptd-burst-host">
        <ParticleBurst burstKey={burst} count={SET_SPARKS} origin={{ x: 0.5, y: 0.3 }} />
        <div className="progress-eye">{t('BADGES')}</div>
        <div className="progress-big sm">{t('{0} of {1} unlocked', String(badges.filter(b => b.unlocked).length), String(badges.length))}</div>
        <ul className="progress-badge-list">
          {badges.map(b => {
            const inner = <>
              <span className="progress-badge-i"><Icon name={b.unlocked ? BADGE_ICON[b.id] : 'lock'} /></span>
              <span className="progress-badge-x">
                <span className="progress-badge-t">{t(b.title)}</span>
                <span className="progress-badge-s">{t(b.sub)}</span>
              </span>
            </>
            return (
              <li key={b.id} className={'progress-badge' + (b.unlocked ? ' on' : '') + (freshSet.has(b.id) ? ' fresh' : '')}>
                {/* An unlocked badge is a button: tap it to share it as a picture. */}
                {b.unlocked
                  ? <button type="button" className="progress-badge-btn" aria-label={t('Share {0}', t(b.title))} onClick={() => shareBadge(b)}>
                    {inner}
                    <span className="progress-badge-share" aria-hidden="true"><Icon name="share" /></span>
                  </button>
                  : <>{inner}<span className="sr-only">{t('Locked')}</span></>}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
