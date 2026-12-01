import { useEffect, useState } from 'react'

// A ring that draws itself from empty to its value on a springy curve (food-studio.css), and
// again whenever the value changes. `progress` is 0 to 1. The figure it stands for is in the text
// beside or inside it, so the drawing itself is hidden from a screen reader. Under Reduce Motion
// it is simply there.
export default function FoodRing({ progress = 0, color, size = 96, stroke = 10, children, className = '' }) {
  const [drawn, setDrawn] = useState(false)
  useEffect(() => {
    if (typeof requestAnimationFrame !== 'function') { setDrawn(true); return }
    const id = requestAnimationFrame(() => setDrawn(true))
    return () => cancelAnimationFrame(id)
  }, [])
  const r = (size - stroke) / 2, c = 2 * Math.PI * r
  const p = Math.min(1, Math.max(0, Number(progress) || 0))
  return (
    <span className={'fs-ring ' + className} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="fs-ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <circle className="fs-ring-arc" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke}
          style={{ stroke: color }} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={drawn ? c * (1 - p) : c}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      {children != null && <span className="fs-ring-in">{children}</span>}
    </span>
  )
}
