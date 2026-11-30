// A streak milestone (3, 10, 50, 100 or 365 days in a row) or the 66-day habit, shown once
// (lib/ptd-milestones.js): the number in a medallion, one line, the row of milestones with the
// reached ones filled, Share and Keep going. Share makes a picture with the member's first name,
// the number and the brand only (lib/ptd-progress-card.js), through the sheet every shared
// picture goes out through (components/ShareCard.jsx). A badge in the Progress room shares the same way.
import { useState } from 'react'
import { useUI } from '../../store/useUI.js'
import { t } from '../../lib/i18n.js'
import { milestoneMarks } from '../../lib/ptd-milestones.js'
import { progressCardImage } from '../../lib/ptd-progress-card.js'
import { CELEBRATION_SPARKS } from '../../lib/particles.js'
import ShareCardSheet from '../ShareCard.jsx'
import ParticleBurst from '../ParticleBurst.jsx'
import Icon from '../Icon.jsx'
import { Button } from '../ui.jsx'
import '../../progress-room.css'

/** Opens the share sheet for a progress picture: `words` as drawProgressCard takes them. */
export function shareProgress(words, { title, file }) {
  const ui = useUI.getState()
  ui.openSheet(close => <ShareCardSheet title={title} close={close} toast={m => useUI.getState().toast(m)}
    name={file} shareTitle={title} render={pref => progressCardImage(words, pref)} />)
}

function lineOf(m) {
  if (m.kind === 'habit') return t('That is about how long a habit takes to stick.')
  if (m.n >= 365) return t('A full year of showing up, day after day.')
  if (m.n >= 100) return t('A hundred days of showing up. Keep it rolling.')
  if (m.n >= 50) return t('Fifty days of showing up. That is real commitment.')
  if (m.n >= 10) return t('Ten days of showing up. The habit is forming.')
  return t('Three days of showing up. A strong start.')
}

export function MilestoneSheet({ milestone, streak, name, close }) {
  const [burst] = useState(() => Date.now())
  const habit = milestone.kind === 'habit'
  const n = String(milestone.n)
  const marks = milestoneMarks(streak)
  const share = () => shareProgress({
    name,
    big: n,
    title: habit ? t('{0} active days', n) : t('{0} days in a row', n),
    marks: marks.map(m => ({ label: String(m.n), on: m.on })),
  }, { title: habit ? t('Share your habit') : t('Share your streak'), file: `ptd-${milestone.id}.png` })
  return (
    <div className="progress-ms ptd-burst-host" data-testid="milestone-sheet">
      <ParticleBurst burstKey={burst} count={CELEBRATION_SPARKS} origin={{ x: 0.5, y: 0.22 }} />
      <div className="progress-ms-medal" aria-hidden="true">
        <Icon name={habit ? 'sparkles' : 'flame'} />
        <b>{n}</b>
      </div>
      <h3 className="progress-ms-t">{habit ? t('{0} active days.', n) : t('{0} days in a row.', n)}</h3>
      <p className="progress-ms-p">{lineOf(milestone)}</p>
      <ul className="progress-ms-marks" aria-label={t('Streak milestones')}>
        {marks.map(m => (
          <li key={m.n} className={'progress-ms-mark' + (m.on ? ' on' : '')}>
            <span className="progress-ms-dot" aria-hidden="true"><Icon name={m.on ? 'flame' : 'lock'} /></span>
            <span className="progress-ms-n">{m.n}</span>
            <span className="sr-only">{m.on ? t('Reached') : t('Not reached yet')}</span>
          </li>
        ))}
      </ul>
      <Button variant="primary" icon="share" className="progress-ms-go" onClick={share}>{t('Share')}</Button>
      <button type="button" className="progress-notice-link" onClick={close}>{t('Keep going')}</button>
    </div>
  )
}

export const milestoneSheet = props => useUI.getState().openSheet(close => <MilestoneSheet {...props} close={close} />, { kind: 'center' })
