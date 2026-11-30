// "Your week" / "Your month" (lib/recap.js): the Home card, and the sheet behind it with the
// numbers, Share as image (components/ShareCard.jsx) and Save as PDF (the performance report for
// that stretch, lib/report-print.js).
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t, tn } from '../lib/i18n.js'
import { fmtNum, fmtVol, fmtDateRange } from '../lib/format.js'
import { foodLineOf, foodWeekOf, recapDue, recapOf } from '../lib/recap.js'
import { api } from '../lib/api.js'
import { ptdMember } from '../lib/ptd-member.js'
import { recapCardImage } from '../lib/recap-card.js'
import { printReport } from '../lib/report-print.js'
import ShareCardSheet from './ShareCard.jsx'
import Icon from './Icon.jsx'
import CardHead from './CardHead.jsx'
import { Button } from './ui.jsx'
import { openMonthStory } from '../lib/wrapped-ui.js'
import { isOn } from '../lib/modules.js'
import { useEffect, useState } from 'react'
import { sessionVolume, setsDone } from '../lib/history.js'
import { streakInfo } from '../lib/streak.js'
import { stampWorkout } from '../lib/sync-merge.js'
import { CELEBRATION_SPARKS } from '../lib/particles.js'
import { SESSION_EFFORTS, effortSuggestion, recordEffort } from '../lib/session-effort.js'
import ParticleBurst from './ParticleBurst.jsx'
import '../train-hub.css'

const titleOf = r => (r.kind === 'month' ? t('Your month') : t('Your week'))
const datesOf = r => fmtDateRange(r.from, r.to, true)

/** The four headline tiles, translated, for the sheet and the picture. */
function tilesOf(r, unit) {
  return [
    { label: tn('workout', 'workouts', r.workouts), value: fmtNum(r.workouts) },
    { label: t('Volume'), value: fmtVol(r.volume, unit) },
    { label: tn('new best', 'new bests', r.prs), value: fmtNum(r.prs) },
    { label: tn('week in a row', 'weeks in a row', r.streak), value: fmtNum(r.streak) },
  ]
}
const topOf = r => (r.top ? t('Most work: {0}, {1} sets', t(r.top.name), fmtNum(r.top.sets)) : null)

/** One line for the Home card: "4 workouts · 12,300 kg · 2 new bests". */
function lineOf(r, unit) {
  return [tn('{0} workout', '{0} workouts', r.workouts), fmtVol(r.volume, unit), r.prs ? tn('{0} new best', '{0} new bests', r.prs) : null].filter(Boolean).join(' · ')
}

/** Home: the recap due today, or nothing. */
export function RecapHomeCard({ S }) {
  const update = useStore(s => s.update)
  const r = recapDue(S)
  if (!r) return null
  const dismiss = () => update(s => { s.recapSeen = r.key })
  // The card is not a button: its text is (CardHead open), and the × sits beside it (card dismiss pass).
  return <div className="card tap-host recap-card" data-recap={r.kind}>
    <CardHead icon="chart" tint="var(--purple)" eyebrow={datesOf(r)} title={titleOf(r)} sub={lineOf(r, S.unit)}
      open={{ onClick: () => recapSheet(r), haspopup: 'dialog' }}
      action={<button type="button" className="iconbtn" aria-label={t('Put it away')} onClick={dismiss}><Icon name="xmark" /></button>} />
  </div>
}

/** A member's food over the recap's week, or null: asked once from the linked food service. */
function useFoodWeek(period) {
  const member = useStore(s => ptdMember(s.config, s.user))
  const [food, setFood] = useState(null)
  const ask = member && period.kind === 'week'
  useEffect(() => {
    if (!ask) return
    let live = true
    Promise.resolve().then(() => api('/api/me/nutrition?date=' + period.to))
      .then(data => { if (live) setFood(foodWeekOf(data?.days, period)) })
      .catch(() => { /* the training week stands on its own */ })
    return () => { live = false }
  }, [ask, period.from, period.to]) // eslint-disable-line react-hooks/exhaustive-deps
  return ask ? food : null
}

function RecapSheet({ period, close }) {
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const food = useFoodWeek(period)
  const r = recapOf(S, period)
  const tiles = tilesOf(r, S.unit)
  // A member's food week adds one line to the picture; without one the words are as they were.
  const words = { title: titleOf(r), dates: datesOf(r), tiles, top: topOf(r), ...(food ? { food: foodLineOf(food, r, { t, num: fmtNum }) } : {}) }
  const shareImage = () => useUI.getState().openSheet(c => <ShareCardSheet title={titleOf(r)} close={c} toast={m => useUI.getState().toast(m)}
    name={`opengym-${r.kind}-${r.from}.png`} shareTitle={titleOf(r)} render={pref => recapCardImage(words, pref)} />)
  const pdf = () => printReport(S, { range: 'custom', from: r.from, to: r.to, owner: user?.name || '' })
  return <>
    <div className="lbl2">{datesOf(r)}</div>
    <h3 style={{ marginTop: 2 }}>{titleOf(r)}</h3>
    <div className="recap-tiles">
      {tiles.map(tile => <div key={tile.label} className="recap-tile"><div className="recap-v">{tile.value}</div><div className="small muted">{tile.label}</div></div>)}
    </div>
    {r.top && <div className="small muted recap-most"><Icon name="figureStrength" /><span>{topOf(r)}</span></div>}
    {/* A member's food over the same week: days logged, days at the protein goal, the daily average. */}
    {food && <>
      <div className="lbl2" style={{ marginTop: 14 }}>{t('Food')}</div>
      <div className="recap-tiles recap-food">
        <div className="recap-tile"><div className="recap-v">{fmtNum(food.logged)}</div><div className="small muted">{t('Days logged')}</div></div>
        <div className="recap-tile"><div className="recap-v">{fmtNum(food.proteinDays)}</div><div className="small muted">{t('Days at your protein goal')}</div></div>
        <div className="recap-tile"><div className="recap-v">{t('{0} kcal', fmtNum(food.avgKcal))}</div><div className="small muted">{t('Average a day')}</div></div>
      </div>
    </>}
    {/* The month as stories (v1.4.5, lib/month-story.js), on the year's engine. */}
    {r.kind === 'month' && isOn(S, 'motivation') && <>
      <Button variant="primary" icon="sparkles" onClick={() => { close(); openMonthStory(r.from.slice(0, 7)) }}>{t('Play your month')}</Button>
      <div style={{ height: 8 }} />
    </>}
    <Button variant={r.kind === 'month' ? 'plain' : 'primary'} icon="share" onClick={shareImage}>{t('Share as image')}</Button>
    <div style={{ height: 8 }} />
    <Button icon="note" onClick={pdf}>{t('Save as PDF')}</Button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={close}>{t('Done')}</Button>
  </>
}
export const recapSheet = period => useUI.getState().openSheet(close => <RecapSheet period={period} close={close} />)

/* ---------------------------------------------------------------------------------------------
   The card a member sees when a workout ends (PTD v2): a burst of 44 sparks, what the session
   came to, and one question, how it felt. The answer is recorded on the workout and read back as
   a suggestion; what you lift next stays the progression rule's decision (lib/session-effort.js).
   --------------------------------------------------------------------------------------------- */
const EFFORT_LABEL = () => ({ easy: t('Easy'), right: t('Just right'), hard: t('Hard'), max: t('Max effort') })

function effortLine(effort, unit) {
  const s = effortSuggestion(effort, unit)
  if (!s) return null
  if (s.delta > 0) return t('Suggestion: try {0} more on your main lifts next time.', fmtNum(s.delta) + ' ' + s.unit)
  if (s.delta < 0) return t('Suggestion: take {0} off your main lifts next time.', fmtNum(-s.delta) + ' ' + s.unit)
  return t('Suggestion: hold the same loads next time.')
}

export function WorkoutCelebration({ workoutId, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const [burst] = useState(() => Date.now())
  const w = S.workouts.find(x => x.id === workoutId)
  if (!w) return null
  const weeks = streakInfo(S).current
  const labels = EFFORT_LABEL()
  const pick = effort => update(s => {
    const x = s.workouts.find(y => y.id === workoutId)
    if (x && recordEffort(x, effort)) stampWorkout(x)
  })
  const line = effortLine(w.ptdEffort, S.unit)
  return <div className="wc-card ptd-burst-host" data-testid="workout-celebration">
    <ParticleBurst burstKey={burst} count={CELEBRATION_SPARKS} origin={{ x: 0.5, y: 0.28 }} />
    <span className="wc-flame" aria-hidden="true"><Icon name="trophy" /></span>
    <h3>{t('Workout complete')}</h3>
    <p className="wc-sub">{w.name || t('Workout')}</p>
    <div className="wc-tiles">
      <div className="wc-tile"><b>{fmtVol(sessionVolume(w, S), S.unit)}</b><span>{t('Volume')}</span></div>
      <div className="wc-tile"><b>{fmtNum(setsDone(w))}</b><span>{t('Sets done')}</span></div>
      <div className="wc-tile"><b>{fmtNum(weeks)}</b><span>{tn('week in a row', 'weeks in a row', weeks)}</span></div>
    </div>
    <div className="wc-effort" role="group" aria-label={t('How did that session feel?')}>
      <h4>{t('How did that session feel?')}</h4>
      <div className="wc-effort-row">
        {SESSION_EFFORTS.map(e => <button key={e} type="button" className={w.ptdEffort === e ? 'on' : ''} aria-pressed={w.ptdEffort === e} onClick={() => pick(e)}>{labels[e]}</button>)}
      </div>
      {line && <p className="wc-suggest" role="status">{line} {t('Your progression rule still decides.')}</p>}
    </div>
    <Button variant="primary" onClick={close}>{t('Done')}</Button>
  </div>
}
export const workoutCelebrationSheet = workoutId => useUI.getState().openSheet(close => <WorkoutCelebration workoutId={workoutId} close={close} />, { kind: 'center' })
