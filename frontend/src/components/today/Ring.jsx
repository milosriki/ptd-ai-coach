import { useEffect, useState } from 'react'

// A progress ring that draws itself: it mounts empty and, a frame later, runs to its value on a
// slightly springy curve (today-room.css). `progress` is 0 to 1. Decoration: the figure it shows
// is read from the text inside it, so the ring itself is hidden from a screen reader.
export default function Ring({ progress = 0, color, size = 76, stroke = 9, children }) {
  const [drawn, setDrawn] = useState(false)
  useEffect(() => { const id = requestAnimationFrame(() => setDrawn(true)); return () => cancelAnimationFrame(id) }, [])
  const r = (size - stroke) / 2, c = 2 * Math.PI * r
  const p = Math.min(1, Math.max(0, progress))
  return (
    <span className="today-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="today-ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <circle className="today-ring-arc" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke}
          stroke={color} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={drawn ? c * (1 - p) : c}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span className="today-ring-in">{children}</span>
    </span>
  )
}
