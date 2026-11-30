// Screen 6: the session's length as four named tiers, the muscle zones that come first, and what
// there is to train with. The tier is also the intake's session length, and a preset the intake's
// equipment list, so the Coach is told the same thing the tiles say.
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
const TIER_ICON = { 20: 'bolt', 30: 'flame', 45: 'barbell', 60: 'figureRun' }
export const ZONE_TEXT = {
  chest: () => t('Chest'), back: () => t('Back'), shoulders: () => t('Shoulders'), arms: () => t('Arms'),
  core: () => t('Core'), glutes: () => t('Glutes'), legs: () => t('Legs'),
}
export const EQUIP_TEXT = { gym: () => t('Full gym'), dumbbells: () => t('Dumbbells'), bodyweight: () => t('Bodyweight') }

export default function Tiers({ tier, onTier, focus, onFocus, equip, onEquip, allEquipment, equipment, onToggleEquipment }) {
  const [fine, setFine] = useState(false)
  return <>
    <div className="ob-eyebrow">{t('Training rhythm')}</div>
    <h1 tabIndex={-1} className="ob-h">{t('Pick your rhythm and focus')}</h1>
    <p className="ob-p">{t('The Coach fits the work to the time you really have.')}</p>
    <div className="ob-group" role="group" aria-labelledby="ob2-tier-l">
      <div className="ob-sub ob-sub-first" id="ob2-tier-l">{t('Session length')}</div>
      <div className="ob2-tiers">
        {TIER_MINUTES.map(m => { const [title, sub] = TIER_TEXT[m](); return (
          <button key={m} type="button" className={'ob2-tier' + (tier === m ? ' on' : '')} aria-pressed={tier === m} onClick={() => onTier(m)}>
            <Icon name={TIER_ICON[m]} /><b>{title}</b><span>{sub}</span>
          </button>
        ) })}
      </div>
    </div>
    <div className="ob-group" role="group" aria-labelledby="ob2-zone-l">
      <div className="ob-sub ob-sub-first" id="ob2-zone-l">{t('Muscle zones that come first (optional)')}</div>
      <div className="ob2-pills">
        {FOCUS_ZONES.map(z => <button key={z} type="button" className={'ob2-pillb' + (focus.includes(z) ? ' on' : '')} aria-pressed={focus.includes(z)} onClick={() => onFocus(z)}>{ZONE_TEXT[z]()}</button>)}
      </div>
    </div>
    <div className="ob-group" role="group" aria-labelledby="ob2-equip-l">
      <div className="ob-sub ob-sub-first" id="ob2-equip-l">{t('What you train with')}</div>
      <div className="ob2-pills">
        {Object.keys(EQUIP_PRESETS).map(e => <button key={e} type="button" className={'ob2-pillb' + (equip === e ? ' on' : '')} aria-pressed={equip === e} onClick={() => onEquip(e)}>{EQUIP_TEXT[e]()}</button>)}
      </div>
      <button type="button" className="ob2-more" aria-expanded={fine} onClick={() => setFine(v => !v)}>{t('Fine-tune the list')}<Icon name={fine ? 'minus' : 'plus'} /></button>
      {fine && <div className="ob-chips">
        {allEquipment.map(e => <button key={e} type="button" className={'chip' + (equipment.includes(e) ? ' on' : '')} aria-pressed={equipment.includes(e)} onClick={() => onToggleEquipment(e)}>{t(e)}</button>)}
      </div>}
    </div>
  </>
}
