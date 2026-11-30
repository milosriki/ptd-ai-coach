import { useEffect, useRef, useState } from 'react'

// A number that counts to its value instead of jumping: from 0 when it first appears, from where
// it stood when it changes (a spoon of oil added to a meal). 420 ms on an ease-out curve, in
// tabular figures so nothing beside it moves. With Reduce Motion on, or where there are no
// animation frames, the number is simply the number. `format` turns the figure into text.
const still = () => typeof window === 'undefined' || typeof requestAnimationFrame !== 'function'
  || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export const COUNT_MS = 420
/** Where the count stands at `k` (0 to 1) of the way: fast first, settling at the end. */
export const countAt = (from, to, k) => from + (to - from) * (1 - (1 - Math.min(1, Math.max(0, k))) ** 3)

export default function CountUp({ value, format = v => String(Math.round(v)), decimals = 0, className = '' }) {
  const target = Number(value) || 0
  const [shown, setShown] = useState(() => (still() ? target : 0))
  const at = useRef(shown)
  useEffect(() => {
    if (still() || at.current === target) { at.current = target; setShown(target); return }
    const from = at.current, start = performance.now()
    let raf = 0
    const step = now => {
      const k = (now - start) / COUNT_MS
      const v = k >= 1 ? target : countAt(from, target, k)
      at.current = v
      setShown(v)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target])
  const k = 10 ** decimals
  return <span className={'fs-count ' + className}>{format(Math.round(shown * k) / k)}</span>
}
