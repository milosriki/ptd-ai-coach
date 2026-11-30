// Screen 7: what usually gets in the way, and two switches for how forgiving the calorie target
// is. Adding back training burn is shown as three choices side by side, with the training-day
// target each one gives, before anything is chosen.
import { t } from '../../lib/i18n.js'
import { OBSTACLES } from '../../lib/onboarding-v2.js'
import Icon from '../Icon.jsx'
import { Switch } from '../ui.jsx'

export const OBSTACLE_TEXT = {
  schedule: () => [t('Busy schedule'), 'clock'],
  eatingOut: () => [t('Eating out and brunches'), 'heart'],
  travel: () => [t('Travel and hotel gyms'), 'rocket'],
  tracking: () => [t('Tracking fatigue'), 'battery'],
}
const BURN_TEXT = { false: () => t('Off'), half: () => t('Half'), full: () => t('Full') }

export default function Guardrails({ obstacles, onObstacle, rollover, onRollover, burnBack, onBurnBack, options }) {
  return <>
    <div className="ob-eyebrow">{t('Real life')}</div>
    <h1 tabIndex={-1} id="ob2-obs-h" className="ob-h">{t('What usually trips you up?')}</h1>
    <p className="ob-p">{t('Pick any that fit. Your plan bends around them.')}</p>
    <div className="ob-choices" role="group" aria-labelledby="ob2-obs-h">
      {OBSTACLES.map(o => { const [title, icon] = OBSTACLE_TEXT[o](); const on = obstacles.includes(o); return (
        <button key={o} type="button" aria-pressed={on} className={'ob-choice' + (on ? ' on' : '')} onClick={() => onObstacle(o)}>
          <Icon name={icon} /><span className="ob-choice-t">{title}</span><Icon name="check" className="ob-k" />
        </button>
      ) })}
    </div>
    <div className="ob-group ob2-toggles">
      <div className="ob2-toggle">
        <div><b id="ob2-roll-l">{t('Rollover calories')}</b><span>{t('Up to 200 kcal you did not eat today carry into tomorrow.')}</span></div>
        <Switch aria-labelledby="ob2-roll-l" checked={rollover} onChange={onRollover} />
      </div>
      <div className="ob2-toggle">
        <div><b id="ob2-burn-l">{t('Add back training burn')}</b><span>{t('Training days get some of the session back as food.')}</span></div>
        <Switch aria-labelledby="ob2-burn-l" checked={burnBack !== false} onChange={on => onBurnBack(on ? 'half' : false)} />
      </div>
      {burnBack !== false && <div className="ob2-burn" role="radiogroup" aria-label={t('How much to add back on a training day')}>
        {options.map(o => (
          <button key={String(o.id)} type="button" role="radio" aria-checked={burnBack === o.id} className={'ob2-burn-o' + (burnBack === o.id ? ' on' : '')} onClick={() => onBurnBack(o.id)}>
            <b>{BURN_TEXT[String(o.id)]()}</b>
            <span className="ob2-burn-k">{o.kcal} kcal</span>
            <span className="ob2-burn-a">{o.add ? '+' + o.add : t('no change')}</span>
          </button>
        ))}
      </div>}
    </div>
  </>
}
