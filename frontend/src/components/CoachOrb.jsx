import { useEffect, useState } from 'react'

// The coach's orb: a glass sphere in the persona's two colours that breathes, blinks now and then
// and ripples when tapped. Decoration with a job: it marks where the coach speaks. As a button
// (`onTap`) it needs a `label`; without one it is hidden from a screen reader. The breathing, the
// blink and the ripple are CSS (ptd-v2.css) and stand still under Reduce Motion.
export default function CoachOrb({ colors = ['#8ce0ff', '#2b9ad8'], size = 68, face = true, onTap, label, className = '' }) {
  const [ripple, setRipple] = useState(0)
  useEffect(() => {
    if (!ripple) return
    const id = setTimeout(() => setRipple(0), 600)
    return () => clearTimeout(id)
  }, [ripple])
  const style = { '--orb-a': colors[0], '--orb-b': colors[1], '--orb-size': size + 'px' }
  const body = <>
    <span className="orb-halo" />
    <span className="orb-ball">
      <span className="orb-shine" />
      {face && <span className="orb-face"><i /><i /></span>}
    </span>
    {!!ripple && <span key={ripple} className="orb-ripple" />}
  </>
  if (!onTap) return <span className={'ptd-orb ' + className} style={style} aria-hidden="true">{body}</span>
  return (
    <button type="button" className={'ptd-orb tap ' + className} style={style} aria-label={label}
      onClick={() => { setRipple(n => n + 1); onTap() }}>
      {body}
    </button>
  )
}
