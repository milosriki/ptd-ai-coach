// The rest dial of the dark studio (components/train/StudioHeader.jsx): how much of the rest is
// left as a fraction, and the ring of tick marks that shows it. Pure, so the header only draws.

export const DIAL_TICKS = 36

/** The rest still to go, 0 to 1. No total, or junk, is an empty dial. */
export function restFraction(left, total) {
  const l = Number(left), tot = Number(total)
  if (!Number.isFinite(l) || !Number.isFinite(tot) || tot <= 0) return 0
  return Math.min(1, Math.max(0, l / tot))
}

/**
 * The tick marks of a dial in an 80 by 80 box, clockwise from the top: each one's two ends and
 * whether it is still lit. The lit ones are the rest that is left, so the ring empties as it runs.
 */
export function dialTicks(fraction, count = DIAL_TICKS, { cx = 40, cy = 40, inner = 32, outer = 37 } = {}) {
  const lit = Math.round(Math.min(1, Math.max(0, Number(fraction) || 0)) * count)
  const out = []
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 - Math.PI / 2
    const r4 = v => Math.round(v * 100) / 100
    out.push({ x1: r4(cx + Math.cos(a) * inner), y1: r4(cy + Math.sin(a) * inner), x2: r4(cx + Math.cos(a) * outer), y2: r4(cy + Math.sin(a) * outer), on: i < lit })
  }
  return out
}
