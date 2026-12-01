// Screen 1: a human welcome. A real photograph, the member's line and the coach's answer as two
// overlapping chat bubbles, the proof, and one sentence of what this is.
import { t } from '../../lib/i18n.js'
import { coachOf, coachPortrait } from '../../lib/ptd-coaches.js'
import Icon from '../Icon.jsx'
import { brandAsset } from './bits.jsx'

export default function Welcome({ name = '' }) {
  const maya = coachOf('maya')
  return (
    <div className="ob2-welcome">
      <div className="ob2-hero">
        <img className="ob2-hero-img" src={brandAsset('ptd_high_five.jpg')} width="765" height="520" alt={t('A coach and a member share a high five in the gym.')} />
        <div className="ob2-chat">
          <div className="ob2-bub me">
            <p>{t('I’m feeling good but planning a light workout day.')}</p>
            <span className="ob2-av me" aria-hidden="true">{(name || '').slice(0, 1).toUpperCase() || <Icon name="person" />}</span>
          </div>
          <div className="ob2-bub coach">
            <img className="ob2-av" src={coachPortrait(maya)} width="40" height="40" alt="" />
            <p><b>{maya.name}</b>{t('Meals in 8 seconds. Workouts that fit your real day.')}</p>
          </div>
        </div>
      </div>
      <div className="ob2-proof"><span className="ptd-pill gold"><Icon name="starFill" />{t('11,732+ Dubai clients coached since 2018')}</span></div>
      <h1 tabIndex={-1} className="ob-h ob2-serif">{t('Your coach, your food and your training in one place.')}</h1>
      <p className="ob-p">{t('Warm coaching, meals logged from a photo, workouts that adapt to a hotel gym, and momentum without guilt.')}</p>
      <p className="ob2-laurel">
        <span className="ob2-stars" aria-hidden="true"><Icon name="starFill" /><Icon name="starFill" /><Icon name="starFill" /><Icon name="starFill" /><Icon name="starFill" /></span>
        <span>{t('Trusted by 11,732+ PTD Dubai clients')}</span>
      </p>
    </div>
  )
}
