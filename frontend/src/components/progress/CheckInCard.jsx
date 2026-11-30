import { useState } from 'react'
import { t } from '../../lib/i18n.js'
import { fmtNum } from '../../lib/format.js'
import { checkInDone, checkInFor, checkInWeek } from '../../lib/ptd-checkin.js'
import Icon from '../Icon.jsx'

// The weekly check-in: last week's weight trend and logged meals against the calorie target, and
// one tap to take the proposed change. `day` is the nutrition day the Food room reads (targets and
// the service's adaptive estimate); `applied` is S.ptdCheckIn; `onApply(next)` saves the targets
// and answers a promise. Nothing is proposed while the service has too little data.
export default function CheckInCard({ day, applied, today, onApply }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!day || day.linked === false) return null
  const r = checkInFor({ adaptive: day.adaptive, targets: day.targets })
  if (!r) return null
  const done = checkInDone(applied, today)
  const apply = async () => {
    setBusy(true); setFailed(false)
    try { await onApply({ kcal: r.kcal, protein_g: r.protein_g, carbs_g: r.carbs_g, fat_g: r.fat_g }, checkInWeek(today)) } catch { setFailed(true) }
    setBusy(false)
  }
  const trend = day.adaptive?.trendWeightKg
  return (
    <section className="ptd-card progress-checkin">
      <div className="progress-eye">{t('WEEKLY CHECK-IN')}</div>
      {!r.ready ? <>
        <div className="progress-big sm">{t('Not enough data yet')}</div>
        <p className="progress-note">{t('Log meals on 3 days and weigh in twice. Then your target is checked against your real trend every week.')}</p>
      </> : done ? <>
        <div className="progress-big sm">{t('This week is set')}</div>
        <p className="progress-note">{t('Your target is {0} kcal. The next check-in is on Monday.', fmtNum(applied.kcal))}</p>
      </> : r.kind === 'hold' ? <>
        <div className="progress-big sm">{t('On track. Keep your target.')}</div>
        <p className="progress-note">{trend != null ? t('Your trend weight is {0} kg and your intake fits your goal.', fmtNum(trend)) : t('Your intake fits your goal.')}</p>
      </> : <>
        <div className="progress-big sm">{r.kind === 'up' ? t('Eat a little more: +{0} kcal', fmtNum(r.delta)) : t('A small trim: {0} kcal', fmtNum(r.delta))}</div>
        <p className="progress-note">{trend != null ? t('Your trend weight is {0} kg. A small change keeps you moving without hunger.', fmtNum(trend)) : t('A small change keeps you moving without hunger.')}</p>
        <dl className="progress-checkin-n">
          <div><dt>{t('Calories')}</dt><dd>{fmtNum(r.kcal)}</dd></div>
          <div><dt>{t('Protein')}</dt><dd>{fmtNum(r.protein_g)} g</dd></div>
          <div><dt>{t('Carbs')}</dt><dd>{fmtNum(r.carbs_g)} g</dd></div>
          <div><dt>{t('Fat')}</dt><dd>{fmtNum(r.fat_g)} g</dd></div>
        </dl>
        <button type="button" className="btn primary progress-checkin-go" disabled={busy} onClick={apply}>
          <Icon name="check" /><span>{busy ? t('Saving…') : t('Apply new target')}</span>
        </button>
        {failed && <p className="progress-note" role="alert">{t('That did not save. Check your connection and try again.')}</p>}
      </>}
    </section>
  )
}
