// Two screens: sex, then the three figures the blueprint is worked out from, as steppers. The
// green badge shows only when the weight really came in from Health just now.
import { t } from '../../lib/i18n.js'
import { BODY_STEP, SEXES, clampBody } from '../../lib/onboarding-v2.js'
import Icon from '../Icon.jsx'
import { NumStepper } from './bits.jsx'

const SEX_TEXT = { female: () => t('Female'), male: () => t('Male') }

export function SexPick({ sex, onSex }) {
  return <>
    <div className="ob-eyebrow">{t('Your baseline')}</div>
    <h1 tabIndex={-1} id="ob2-sex-h" className="ob-h">{t('What is your sex?')}</h1>
    <p className="ob-p">{t('Used to work out your daily calories and protein. You can change it any time.')}</p>
    <div className="ob-choices ob2-low" role="radiogroup" aria-labelledby="ob2-sex-h">
      {SEXES.map(s => (
        <button key={s} type="button" role="radio" aria-checked={sex === s} className={'ob-choice' + (sex === s ? ' on' : '')} onClick={() => onSex(s)}>
          <Icon name="person" /><span className="ob-choice-t">{SEX_TEXT[s]()}</span>
        </button>
      ))}
      <button type="button" role="radio" aria-checked={sex === null} className={'ob-choice' + (sex === null ? ' on' : '')} onClick={() => onSex(null)}>
        <Icon name="lock" /><span className="ob-choice-t">{t('Rather not say')}</span>
      </button>
    </div>
  </>
}

export function Baseline({ body, onChange, fromHealth = null }) {
  const step = (field, dir) => onChange({ [field]: clampBody(field, body[field] + dir * BODY_STEP[field]) })
  return <>
    <div className="ob-eyebrow">{t('Your baseline')}</div>
    <h1 tabIndex={-1} className="ob-h">{t('Confirm your baseline')}</h1>
    {fromHealth && <p className="ob2-ok ob2-badge" role="status"><Icon name="checkCircle" />{t('Weight pre-filled from {0}, editable', fromHealth)}</p>}
    <div className="ob2-steps ob2-low">
      <NumStepper id="ob2-age" label={t('Age')} unit={t('years')} value={body.age} onStep={d => step('age', d)} />
      <NumStepper id="ob2-height" label={t('Height')} unit="cm" value={body.heightCm} onStep={d => step('heightCm', d)} />
      <NumStepper id="ob2-weight" label={t('Weight')} unit="kg" value={body.weightKg.toFixed(1)} onStep={d => step('weightKg', d)} />
    </div>
    <div className="ob-note">{t('An estimate from your age, height, weight and training days. It is not medical advice.')}</div>
  </>
}
