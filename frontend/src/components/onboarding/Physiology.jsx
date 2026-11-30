// Screen 5: the baseline the blueprint is worked out from. Sex as pills, the three figures as
// steppers. The green badge shows only when the weight really came in from Health just now.
import { t } from '../../lib/i18n.js'
import { BODY_STEP, SEXES, clampBody } from '../../lib/onboarding-v2.js'
import Icon from '../Icon.jsx'
import { NumStepper } from './bits.jsx'

const SEX_TEXT = { female: () => t('Female'), male: () => t('Male') }

export default function Physiology({ body, onChange, fromHealth = null }) {
  const step = (field, dir) => onChange({ [field]: clampBody(field, body[field] + dir * BODY_STEP[field]) })
  return <>
    <div className="ob-eyebrow">{t('Your baseline')}</div>
    <h1 tabIndex={-1} className="ob-h">{t('Confirm your baseline')}</h1>
    <p className="ob-p">{t('Used to work out your daily calories and protein. You can change it any time.')}</p>
    {fromHealth && <p className="ob2-ok ob2-badge" role="status"><Icon name="checkCircle" />{t('Weight pre-filled from {0}, editable', fromHealth)}</p>}
    <div className="ob-group" role="group" aria-labelledby="ob2-sex-l">
      <div className="ob-sub ob-sub-first" id="ob2-sex-l">{t('Sex')}</div>
      <div className="ob2-pills">
        {SEXES.map(s => <button key={s} type="button" className={'ob2-pillb' + (body.sex === s ? ' on' : '')} aria-pressed={body.sex === s} onClick={() => onChange({ sex: s })}>{SEX_TEXT[s]()}</button>)}
        <button type="button" className={'ob2-pillb' + (body.sex === null ? ' on' : '')} aria-pressed={body.sex === null} onClick={() => onChange({ sex: null })}>{t('Rather not say')}</button>
      </div>
    </div>
    <div className="ob-group ob2-steps">
      <NumStepper id="ob2-age" label={t('Age')} unit={t('years')} value={body.age} onStep={d => step('age', d)} />
      <NumStepper id="ob2-height" label={t('Height')} unit="cm" value={body.heightCm} onStep={d => step('heightCm', d)} />
      <NumStepper id="ob2-weight" label={t('Weight')} unit="kg" value={body.weightKg.toFixed(1)} onStep={d => step('weightKg', d)} />
    </div>
  </>
}
