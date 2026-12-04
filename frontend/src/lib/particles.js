// The spark burst behind a ticked set and a finished workout (components/ParticleBurst.jsx).
// Pure: where spark `i` of `count` is at time `t` (0 to 1), so the canvas only draws. There is no
// randomness, so a burst looks the same every time and a test can pin it.

export const BURST_MS = 920
export const SET_SPARKS = 18
export const CELEBRATION_SPARKS = 44
// solar gold, emerald, ice blue, streak flame
export const SPARK_PALETTE = ['#f5b042', '#34e0a1', '#8ce0ff', '#ec9838']

/**
 * Spark `i` at time `t`: its offset from the burst's origin in px, its radius and its opacity.
 * Sparks leave evenly around the circle with a small fixed jitter, slow sparks beside fast ones,
 * rise for a moment and then fall, shrinking and fading as they go.
 */
export function sparkAt(i, count, t) {
  const k = Math.min(1, Math.max(0, t))
  const angle = (i / count) * Math.PI * 2 + ((i * 37) % 10) * 0.08
  const speed = 52 + ((i * 53) % 95)
  return {
    x: Math.cos(angle) * speed * k,
    y: Math.sin(angle) * speed * k - 22 * k + 68 * k * k,
    r: Math.max(1.5, (5.2 - (i % 3)) * (1 - k * 0.75)),
    a: Math.max(0, 1 - k ** 1.4),
    color: SPARK_PALETTE[i % SPARK_PALETTE.length],
  }
}

/** Every spark of a burst at time `t`. */
export function burstFrame(count, t) {
  const out = []
  for (let i = 0; i < count; i++) out.push(sparkAt(i, count, t))
  return out
}
