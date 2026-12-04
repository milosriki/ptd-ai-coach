// Three screens, one question each: the session's length as four named tiers, the muscle zones
// that come first, and what there is to train with. The tier is also the intake's session length,
// and a preset the intake's equipment list, so the Coach is told the same thing the rows say.
import { useState } from 'react'
import { t } from '../../lib/i18n.js'
import { EQUIP_PRESETS, FOCUS_ZONES, TIER_MINUTES } from '../../lib/onboarding-v2.js'
import Icon from '../Icon.jsx'

export const TIER_TEXT = {
  20: () => [t('Burst 20'), t('Hotel express')],
  30: () => [t('Boost 30'), t('Lean momentum')],
  45: () => [t('Power 45'), t('Flagship strength')],
  60: () => [t('Endurance 60'), t('Deep volume')],
}
export const ZONE_TEXT = {
  chest: () => t('Chest'), back: () => t('Back'), shoulders: () => t('Shoulders'), arms: () => t('Arms'),
  core: () => t('Core'), glutes: () => t('Glutes'), legs: () => t('Legs'),
}
export const EQUIP_TEXT = { gym: () => t('Full gym'), dumbbells: () => t('Dumbbells'), bodyweight: () => t('Bodyweight') }
const EQUIP_ICON = { gym: 'barbell', dumbbells: 'arm', bodyweight: 'person' }

export function TierPick({ tier, onTier }) {
  return <>
    <div className="ob-eyebrow">{t('Training rhythm')}</div>
    <h1 tabIndex={-1} id="ob2-tier-h" className="ob-h">{t('How long is a session?')}</h1>
    <p className="ob-p">{t('The Coach fits the work to the time you really have.')}</p>
    <div className="ob-choices ob2-low" role="group" aria-labelledby="ob2-tier-h">
      {TIER_MINUTES.map(m => { const [title, sub] = TIER_TEXT[m](); return (
        <button key={m} type="button" className={'ob-choice ob2-tier' + (tier === m ? ' on' : '')} aria-pressed={tier === m} onClick={() => onTier(m)}>
          <span className="ob2-num" aria-hidden="true" data-n={m} />
          <span className="ob-choice-t"><b>{title}</b><span className="ob-choice-s">{sub}</span></span>
        </button>
      ) })}
    </div>
  </>
}

export function FocusPick({ focus, onFocus }) {
  return <>
    <div className="ob-eyebrow">{t('Training rhythm')}</div>
    <h1 tabIndex={-1} id="ob2-zone-h" className="ob-h">{t('Which muscle zones come first?')}</h1>
    <p className="ob-p">{t('Pick any, or skip and train everything evenly.')}</p>
    <div className="ob2-pills" role="group" aria-labelledby="ob2-zone-h">
      {FOCUS_ZONES.map(z => <button key={z} type="button" className={'ob2-pillb' + (focus.includes(z) ? ' on' : '')} aria-pressed={focus.includes(z)} onClick={() => onFocus(z)}>{ZONE_TEXT[z]()}</button>)}
    </div>
  </>
}

export function EquipPick({ equip, onEquip, allEquipment, equipment, onToggleEquipment }) {
  const [fine, setFine] = useState(false)
  return <>
    <div className="ob-eyebrow">{t('Equipment')}</div>
    <h1 tabIndex={-1} id="ob2-equip-h" className="ob-h">{t('What can you train with?')}</h1>
    <div className={fine ? undefined : 'ob2-low'}>
      <div className="ob-choices" role="group" aria-labelledby="ob2-equip-h">
        {Object.keys(EQUIP_PRESETS).map(e => (
          <button key={e} type="button" className={'ob-choice' + (equip === e ? ' on' : '')} aria-pressed={equip === e} onClick={() => onEquip(e)}>
            <Icon name={EQUIP_ICON[e]} /><span className="ob-choice-t">{EQUIP_TEXT[e]()}</span>
          </button>
        ))}
      </div>
      <button type="button" className="ob2-more" aria-expanded={fine} onClick={() => setFine(v => !v)}>{t('Fine-tune the list')}<Icon name={fine ? 'minus' : 'plus'} /></button>
      {fine && <div className="ob-chips">
        {allEquipment.map(e => <button key={e} type="button" className={'chip' + (equipment.includes(e) ? ' on' : '')} aria-pressed={equipment.includes(e)} onClick={() => onToggleEquipment(e)}>{t(e)}</button>)}
      </div>}
    </div>
  </>
}
