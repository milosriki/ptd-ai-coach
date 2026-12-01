// The two cards at the top of the Progress room the day after something happened to the streak
// (lib/ptd-restore.js): a shield covered yesterday, or a streak of 3 days or more ended and can be
// won back today with three meals. Neither blames: a missed day is a fact, and the way back is one
// tap away. A restore is never bought; nothing here names a price.
import { t } from '../../lib/i18n.js'
import { RESTORE_MEALS } from '../../lib/ptd-restore.js'
import Icon from '../Icon.jsx'
import { Button } from '../ui.jsx'

/** The day after a shield covered a missed day: { shields, streak } from lib/ptd-restore.js shieldCover. */
export function ShieldUsedCard({ cover }) {
  // One fixed sentence per count, so each reads right without a plural rule.
  const left = cover.shields <= 0 ? t('You have no shields left. Your streak stands at {0}.', String(cover.streak))
    : cover.shields === 1 ? t('You have 1 shield left. Your streak stands at {0}.', String(cover.streak))
      : t('You have 2 shields left. Your streak stands at {0}.', String(cover.streak))
  return (
    <section className="ptd-card progress-notice progress-shield-used" role="status">
      <div className="progress-notice-top">
        <span className="ptd-pill ice">{t('Covered')}</span>
        <span className="progress-notice-i ice" aria-hidden="true"><Icon name="shield" /></span>
      </div>
      <h3 className="progress-notice-t">{t('Shield used. Your streak is safe.')}</h3>
      <p className="progress-notice-p">{t('You missed yesterday, so one shield covered it.')}</p>
      <p className="progress-notice-meta">{left}</p>
    </section>
  )
}

/** The restore, offered or just completed: `restore` is lib/ptd-restore.js restoreState's answer. */
export function RestoreCard({ restore, onRestore, onDecline }) {
  if (restore.kind === 'restored') {
    return (
      <section className="ptd-card progress-notice progress-restore done" role="status">
        <div className="progress-notice-top">
          <span className="ptd-pill mint">{t('Restored')}</span>
          <span className="progress-notice-i mint" aria-hidden="true"><Icon name="checkCircle" /></span>
        </div>
        <h3 className="progress-notice-t">{t('Your streak is back.')}</h3>
        <p className="progress-notice-p">{t('Three meals logged today, so yesterday is covered.')}</p>
      </section>
    )
  }
  const n = String(restore.n)
  const known = Number.isInteger(restore.meals)
  return (
    <section className="ptd-card progress-notice progress-restore" aria-labelledby="ptd-restore-t">
      <div className="progress-notice-top">
        <span className="ptd-pill violet">{t('Today only')}</span>
        <span className="progress-notice-i violet" aria-hidden="true"><Icon name="repeat" /></span>
      </div>
      <h3 id="ptd-restore-t" className="progress-notice-t">{t('Your {0} day streak ended.', n)}</h3>
      <p className="progress-notice-p">{t('No shields left. Log three meals today and the {0} days come back.', n)}</p>
      {known && <>
        <div className="progress-restore-bar" role="progressbar" aria-label={t('Meals logged today')}
          aria-valuemin={0} aria-valuemax={RESTORE_MEALS} aria-valuenow={restore.meals}>
          {Array.from({ length: RESTORE_MEALS }, (_, i) => <span key={i} className={i < restore.meals ? 'on' : ''} />)}
        </div>
        <div className="progress-restore-n">{t('{0} of 3 meals logged', String(restore.meals))}</div>
      </>}
      <Button variant="primary" icon="camera" className="progress-notice-go" onClick={onRestore}>{t('Restore my streak')}</Button>
      <button type="button" className="progress-notice-link" onClick={onDecline}>{t('Start a new streak instead')}</button>
    </section>
  )
}
