import { useEffect, useRef } from 'react'
import { BURST_MS, SET_SPARKS, burstFrame } from '../lib/particles.js'

// The spark burst over a ticked set (18 sparks) and a finished workout (44): a canvas laid over
// its parent that draws lib/particles.js for under a second and then clears itself. It erupts
// each time `burstKey` changes to a new truthy value, from the parent's centre unless `origin`
// ({ x, y } as fractions of the box) says otherwise. It never takes a tap, and with Reduce Motion
// on it draws nothing: the tick itself is the feedback.
const still = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export default function ParticleBurst({ burstKey, count = SET_SPARKS, origin = { x: 0.5, y: 0.5 }, className = '' }) {
  const ref = useRef(null)
  useEffect(() => {
    const cv = ref.current
    if (!burstKey || !cv || still()) return
    const ctx = cv.getContext?.('2d')
    if (!ctx) return
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    const w = cv.clientWidth, h = cv.clientHeight
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr)
    const ox = w * origin.x, oy = h * origin.y
    const start = performance.now()
    let raf = 0
    const draw = now => {
      const t = (now - start) / BURST_MS
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      if (t >= 1) return
      for (const s of burstFrame(count, t)) {
        ctx.globalAlpha = s.a
        ctx.fillStyle = s.color
        ctx.beginPath()
        ctx.arc(ox + s.x, oy + s.y, s.r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(raf); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height) }
  }, [burstKey]) // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} className={'ptd-burst ' + className} aria-hidden="true" />
}
