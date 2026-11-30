// The Progress room's picture to share (a streak milestone, or a badge): the member's first name,
// a medallion with the number (or a star for a badge), one line, the row of milestone marks, and
// the brand lockup every share card ends on (lib/card-draw.js drawBrand). Nothing else about the
// member is drawn: no surname, no email, no meals, no weights. Shared through
// components/ShareCard.jsx, in its 9:16 and 1:1 formats and dark and light looks.
import { BRAND, FORMATS, cardPalette, drawBrand } from './card-draw.js'
import { makeCanvas, toPng, currentAccent, isRtl } from './share-image.js'
import { CARD_FONT, fitSize } from './workout-card.js'
import { isoRun } from './bidi.js'

const GOLD = '#f5b042'

/** The first word of a name, for the picture: '' for an email address, at most 24 characters. */
export function firstName(name) {
  const word = String(name ?? '').trim().split(/\s+/)[0] || ''
  return word.includes('@') ? '' : word.slice(0, 24)
}

function star(ctx, cx, cy, r) {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const rr = i % 2 ? r * 0.45 : r
    const x = cx + rr * Math.cos(a), y = cy + rr * Math.sin(a)
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y)
  }
  ctx.closePath()
}

/**
 * `words`, already translated by the caller: { name, big?, title, sub?, marks?: [{ label, on }] }.
 * With `big` the medallion holds the number; without it, it is a badge's gold star.
 */
export function drawProgressCard(ctx, words, { width, height, colors, family = CARD_FONT, rtl = false }) {
  const run = text => (rtl ? isoRun(String(text ?? ''), true) : String(text ?? ''))
  const measure = (text, weight, size) => { ctx.font = `${weight} ${size}px ${family}`; return ctx.measureText(String(text)).width }
  const font = (text, weight, max, room) => { ctx.font = `${weight} ${fitSize(String(text ?? ''), room, measure, weight, max)}px ${family}` }
  const story = height > width * 1.4
  const pad = 96
  const cx = width / 2
  const room = width - pad * 2
  const marks = Array.isArray(words.marks) ? words.marks : []

  ctx.fillStyle = colors.bg
  ctx.fillRect(0, 0, width, height)
  ctx.direction = rtl ? 'rtl' : 'ltr'
  ctx.textAlign = 'center'

  const L = story
    ? { name: 420, cy: 790, r: 230, title: 1170, sub: 1250, marks: 1380, mr: 52, gap: 70, brand: height - 140 }
    : { name: 170, cy: 390, r: 160, title: 650, sub: 730, marks: 790, mr: 40, gap: 58, brand: height - 80 }

  if (words.name) {
    ctx.fillStyle = colors.accText || colors.acc
    font(words.name, 700, story ? 52 : 44, room)
    ctx.fillText(run(words.name), cx, L.name)
  }

  // the medallion: the brand violet with the number in white, or a badge's gold with a star
  ctx.beginPath()
  ctx.arc(cx, L.cy, L.r, 0, Math.PI * 2)
  ctx.fillStyle = words.big ? BRAND.green : GOLD
  ctx.fill()
  if (words.big) {
    ctx.fillStyle = '#ffffff'
    const size = fitSize(String(words.big), L.r * 1.4, measure, 800, story ? 210 : 150)
    ctx.font = `800 ${size}px ${family}`
    ctx.fillText(run(words.big), cx, L.cy + size * 0.36)
  } else {
    star(ctx, cx, L.cy, L.r * 0.5)
    ctx.fillStyle = BRAND.ink
    ctx.fill()
  }

  ctx.fillStyle = colors.label
  font(words.title, 800, story ? 92 : 72, room)
  ctx.fillText(run(words.title), cx, L.title)
  if (words.sub) {
    ctx.fillStyle = colors.label2
    font(words.sub, 600, story ? 46 : 38, room)
    ctx.fillText(run(words.sub), cx, L.sub)
  }

  if (marks.length) {
    const step = room / marks.length
    marks.forEach((m, i) => {
      const x = rtl ? width - pad - step * (i + 0.5) : pad + step * (i + 0.5)
      ctx.beginPath()
      ctx.arc(x, L.marks, L.mr, 0, Math.PI * 2)
      if (m.on) { ctx.fillStyle = BRAND.green; ctx.fill() } else { ctx.strokeStyle = colors.sep; ctx.lineWidth = 6; ctx.stroke() }
      ctx.fillStyle = m.on ? colors.label : colors.label2
      ctx.font = `700 ${story ? 38 : 30}px ${family}`
      ctx.fillText(run(m.label), x, L.marks + L.mr + L.gap * 0.75)
    })
  }

  drawBrand(ctx, { x: pad, y: L.brand, width: room, colors, family })
}

/** The picture as a PNG blob, or null where there is no canvas. */
export async function progressCardImage(words, { format = 'story', style = 'dark' } = {}) {
  const { width, height } = FORMATS[format] || FORMATS.story
  const c = makeCanvas(width, height, CARD_FONT)
  if (!c) return null
  drawProgressCard(c.ctx, words, { width, height, colors: cardPalette(style, currentAccent()), rtl: isRtl() })
  return toPng(c.canvas)
}
