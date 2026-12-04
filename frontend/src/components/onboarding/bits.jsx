// Small pieces the onboarding screens share: a - / + stepper, a ring that fills, a number that
// counts up, and where a picture in public/brand/ lives.
import { useEffect, useRef, useState } from 'react'
import { t } from '../../lib/i18n.js'
import Icon from '../Icon.jsx'

export const reduceMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** A picture under public/brand/, at the app's base path (the phone build is served from a file path). */
export function brandAsset(name, base = import.meta.env?.BASE_URL || '/') {
  return (base.endsWith('/') ? base : base + '/') + 'brand/' + name
}

/** One labelled figure with a minus and a plus. `onStep` gets -1 or 1; the caller clamps. */
export function NumStepper({ id, label, unit, value, onStep, className = '' }) {
  return (
    <div className={'ob2-step ' + className} role="group" aria-labelledby={id}>
      <span className="ob2-step-l" id={id}>{label}</span>
      <button type="button" className="ob2-step-b" aria-label={t('Less: {0}', label)} onClick={() => onStep(-1)}><Icon name="minus" /></button>
      <output className="ob2-step-v" aria-live="polite">{value}{unit && <small> {unit}</small>}</output>
      <button type="button" className="ob2-step-b" aria-label={t('More: {0}', label)} onClick={() => onStep(1)}><Icon name="plus" /></button>
    </div>
  )
}

/**
 * A number that runs to its value: from 0 the first time, from where it stands after that. With
 * Reduce Motion on it is simply the value.
 */
export function useCountUp(target, ms = 600) {
  const [shown, setShown] = useState(() => (reduceMotion() ? target : 0))
  const at = useRef(reduceMotion() ? target : 0)
  useEffect(() => {
    if (reduceMotion() || typeof requestAnimationFrame !== 'function') { at.current = target; setShown(target); return }
    const from = at.current, start = performance.now()
    let raf = 0
    const tick = now => {
      const k = Math.min(1, (now - start) / ms)
      const cur = from + (target - from) * (1 - (1 - k) ** 3)
      at.current = k >= 1 ? target : cur
      setShown(at.current)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return shown
}

/** A whole number that counts up to `value`. */
export function CountUp({ value, ms }) {
  return <>{Math.round(useCountUp(value, ms))}</>
}

/**
 * A ring filled to `progress` (0 to 1). Decoration: what it means is in the text beside or inside
 * it. `live` follows the value frame by frame (a hold, a loader); without it the ring draws itself
 * to the value on a slightly springy curve.
 */
export function ProgressRing({ progress = 0, size = 120, stroke = 10, live = false, className = '', children }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r
  const p = Math.min(1, Math.max(0, progress))
  return (
    <span className={'ob2-ring ' + (live ? 'live ' : '') + className} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ob2-ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <circle className="ob2-ring-arc" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span className="ob2-ring-in">{children}</span>
    </span>
  )
}
