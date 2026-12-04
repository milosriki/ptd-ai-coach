import { useState } from 'react'
import { coachPortrait } from '../lib/ptd-coaches.js'
import CoachOrb from './CoachOrb.jsx'

// The chosen coach as a person: the portrait, round, with the coach's name for a screen reader
// (or hidden, when a name is written right beside it). A portrait that fails to load falls back
// to the coach's orb in the same size, so the spot is never empty. Used where the coach speaks:
// the chat header and Today's brief.
export default function CoachFace({ coach, size = 40, named = false, className = '' }) {
  const [broken, setBroken] = useState(false)
  if (broken) return <CoachOrb colors={coach.orb} size={size} />
  return (
    <img className={'coach-face ' + className} src={coachPortrait(coach)} width={size} height={size}
      alt={named ? coach.name : ''} aria-hidden={named ? undefined : 'true'} draggable="false"
      onError={() => setBroken(true)} style={{ width: size, height: size, objectFit: 'cover', objectPosition: 'center 18%', background: '#eee8fc' }} />
  )
}
