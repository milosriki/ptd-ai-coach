// Three screens, one question each: what usually gets in the way, whether unused calories carry
// into tomorrow, and how much of a session is added back as food. Adding back training burn shows
// the training-day target each choice gives before anything is chosen.
import { t } from '../../lib/i18n.js'
import { OBSTACLES } from '../../lib/onboarding-v2.js'
import Icon from '../Icon.jsx'

export const OBSTACLE_TEXT = {
  schedule: () => [t('Busy schedule'), 'clock'],
  eatingOut: () => [t('Eating out and brunches'), 'heart'],
  travel: () => [t('Travel and hotel gyms'), 'rocket'],
  tracking: () => [t('Tracking fatigue'), 'battery'],
}
const BURN_TEXT = { false: () => t('Off'), half: () => t('Half'), full: () => t('Full') }

export function Obstacles({ obstacles, onObstacle }) {
  return <>
    <div className="ob-eyebrow">{t('Real life')}</div>
    <h1 tabIndex={-1} id="ob2-obs-h" className="ob-h">{t('What usually trips you up?')}</h1>
    <p className="ob-p">{t('Pick any that fit. Your plan bends around them.')}</p>
    <div className="ob-choices ob2-low" role="group" aria-labelledby="ob2-obs-h">
      {OBSTACLES.map(o => { const [title, icon] = OBSTACLE_TEXT[o](); const on = obstacles.includes(o); return (
        <button key={o} type="button" aria-pressed={on} className={'ob-choice' + (on ? ' on' : '')} onClick={() => onObstacle(o)}>
          <Icon name={icon} /><span className="ob-choice-t">{title}</span>
        </button>
      ) })}
    </div>
  </>
}

export function Rollover({ rollover, onRollover }) {
  const rows = [
    [true, t('Yes, roll them over'), t('Built for consistency, not perfection.'), 'reset'],
    [false, t('No, every day starts fresh'), null, 'calendar'],
  ]
  return <>
    <div className="ob-eyebrow">{t('Daily calories')}</div>
    <h1 tabIndex={-1} id="ob2-roll-h" className="ob-h">{t('Carry unused calories into tomorrow?')}</h1>
    <p className="ob-p">{t('Up to 200 kcal you did not eat today carry into tomorrow.')}</p>
    <div className="ob-choices ob2-low" role="radiogroup" aria-labelledby="ob2-roll-h">
      {rows.map(([value, title, sub, icon]) => (
        <button key={String(value)} type="button" role="radio" aria-checked={rollover === value} className={'ob-choice' + (rollover === value ? ' on' : '')} onClick={() => onRollover(value)}>
          <Icon name={icon} /><span className="ob-choice-t">{title}{sub && <span className="ob-choice-s">{sub}</span>}</span>
        </button>
      ))}
    </div>
  </>
}

export function BurnBack({ burnBack, onBurnBack, options }) {
  return <>
    <div className="ob-eyebrow">{t('Daily calories')}</div>
    <h1 tabIndex={-1} id="ob2-burn-h" className="ob-h">{t('Add back training burn?')}</h1>
    <p className="ob-p">{t('Training days get some of the session back as food.')}</p>
    <div className="ob-choices ob2-low ob2-burn" role="radiogroup" aria-labelledby="ob2-burn-h">
      {options.map(o => (
        <button key={String(o.id)} type="button" role="radio" aria-checked={burnBack === o.id} className={'ob-choice' + (burnBack === o.id ? ' on' : '')} onClick={() => onBurnBack(o.id)}>
          <span className="ob-choice-t"><b>{BURN_TEXT[String(o.id)]()}</b><span className="ob-choice-s ob2-burn-k">{o.kcal} kcal</span></span>
          <span className="ob2-burn-a">{o.add ? '+' + o.add : t('no change')}</span>
        </button>
      ))}
    </div>
  </>
}
