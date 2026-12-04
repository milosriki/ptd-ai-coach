// Screen 2: who guides your day. One coach in front at a time; a swipe on the card, the row of
// faces, the arrow keys or a tap on the orb brings the next one, and the whole screen takes that
// coach's colours (the aura is CoachIntake's layer).
import { useRef, useState } from 'react'
import { t } from '../../lib/i18n.js'
import { COACH_GENDERS, coachOf, coachPortrait, coachesFor } from '../../lib/ptd-coaches.js'
import CoachOrb from '../CoachOrb.jsx'

// Each line through a literal t(), so the string checker sees it (lib/ptd-coaches.js holds the
// same English as plain data; CoachCarousel.test.jsx keeps the two the same).
export const COACH_TEXT = {
  alex: () => ({ role: t('Strategist'), focus: t('Precision and longevity'), tagline: t('Clear numbers, no fluff, built around your week.'), quote: t('Keep protein high and give me thirty focused minutes before your evening.') }),
  maya: () => ({ role: t('Warmth'), focus: t('Consistency without guilt'), tagline: t('Encouraging, steady momentum that fits real life.'), quote: t('One brunch never breaks progress. Your week has plenty of room today.') }),
  marcus: () => ({ role: t('Commander'), focus: t('Strength and drive'), tagline: t('High energy, progressive overload, new bests.'), quote: t('Good week so far. Lock in four focused sets and beat your last session.') }),
  elena: () => ({ role: t('Flow'), focus: t('Mobility and recovery'), tagline: t('Easy joints, deep sleep, energy that lasts.'), quote: t('Let us open up your upper back and move smoothly today.') }),
}
const SWIPE_PX = 40
const GENDER_LABEL = { male: () => t('A man'), female: () => t('A woman'), any: () => t('No preference') }

// `gender` and `onGender` are the member's "Who do you want to train with?" answer (saved as
// ptdCoachGender); without them the choice lives only on this screen.
export default function CoachCarousel({ value, onChange, gender, onGender }) {
  const [ownGender, setOwnGender] = useState('any')
  const pick = gender || ownGender
  const list = coachesFor(pick)
  const chosen = coachOf(value)
  // A coach outside the chosen group is not the one in front: the group's first is.
  const coach = list.some(c => c.id === chosen.id) ? chosen : list[0]
  const at = list.findIndex(c => c.id === coach.id)
  const text = COACH_TEXT[coach.id]()
  const go = d => onChange(list[(at + d + list.length) % list.length].id)
  const choose = g => {
    if (onGender) onGender(g); else setOwnGender(g)
    const next = coachesFor(g)
    if (!next.some(c => c.id === chosen.id)) onChange(next[0].id)
  }
  const down = useRef(null)
  const onKey = e => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!d) return
    e.preventDefault()
    go(d)
    const row = e.currentTarget.parentElement
    requestAnimationFrame(() => row.querySelector('[aria-checked="true"]')?.focus())
  }
  return <>
    <div className="ob-eyebrow ob2-center">{t('Choose your coach')}</div>
    <h1 tabIndex={-1} id="ob2-coach-h" className="ob-h ob2-serif ob2-center">{t('Who should guide your day?')}</h1>
    <p className="ob-p ob2-center">{t('Swipe to meet each one. You can switch any time.')}</p>
    <div className="ob2-gender" role="radiogroup" aria-label={t('Who do you want to train with?')}>
      {COACH_GENDERS.map(g => (
        <button key={g} type="button" role="radio" aria-checked={pick === g} className={'ob2-gender-opt' + (pick === g ? ' on' : '')} onClick={() => choose(g)}>
          {GENDER_LABEL[g]()}
        </button>
      ))}
    </div>
    <div className="ob2-orb-row"><CoachOrb colors={coach.orb} size={84} onTap={() => go(1)} label={t('Next coach')} /></div>
    <div className="ob2-coach-card" aria-live="polite" style={{ '--ob2-ink': coach.ink }}
      onPointerDown={e => { down.current = e.clientX }}
      onPointerUp={e => { const dx = e.clientX - (down.current ?? e.clientX); down.current = null; if (Math.abs(dx) >= SWIPE_PX) go(dx < 0 ? 1 : -1) }}
      onPointerCancel={() => { down.current = null }}>
      <div className="ob2-coach-top">
        <img className="ob2-coach-pic" src={coachPortrait(coach)} width="96" height="96" alt="" draggable="false" />
        <div className="ob2-coach-who">
          <b>{coach.name}</b>
          <span className="ob2-coach-role">{text.role} · {text.focus}</span>
          <span className="ob2-coach-tag">{text.tagline}</span>
        </div>
      </div>
      <blockquote className="ob2-quote ob2-serif">{text.quote}</blockquote>
    </div>
    <div className="ob2-coach-row" role="radiogroup" aria-labelledby="ob2-coach-h">
      {list.map(c => (
        <button key={c.id} type="button" role="radio" aria-checked={c.id === coach.id} tabIndex={c.id === coach.id ? 0 : -1}
          className={'ob2-face' + (c.id === coach.id ? ' on' : '')} style={{ '--ob2-ink': c.ink }} onClick={() => onChange(c.id)} onKeyDown={onKey}>
          <img src={coachPortrait(c)} width="56" height="56" alt="" />
          <span>{c.name}</span>
        </button>
      ))}
    </div>
  </>
}
