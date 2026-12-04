import { describe, expect, it } from 'vitest'
import { drawProgressCard, firstName } from './ptd-progress-card.js'
import { cardPalette } from './card-draw.js'

// A canvas context that only records what was written.
function fakeCtx() {
  const texts = []
  const noop = () => {}
  return {
    texts,
    fillText: t => texts.push(String(t)), measureText: t => ({ width: String(t).length * 10 }),
    fillRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, arc: noop, arcTo: noop, closePath: noop, fill: noop, stroke: noop,
    save: noop, restore: noop, translate: noop, scale: noop,
  }
}
const BRAND = ['PTD ', 'AI', ' Coach', 'ptdcoach.ai']

describe('the progress share picture', () => {
  it('a milestone carries the first name, the streak, its marks and the app name, nothing else', () => {
    for (const [format, size] of [['story', { width: 1080, height: 1920 }], ['square', { width: 1080, height: 1080 }]]) {
      const ctx = fakeCtx()
      drawProgressCard(ctx, { name: 'Ana', big: '10', title: '10 days in a row', marks: [{ label: '3', on: true }, { label: '10', on: true }, { label: '50', on: false }] },
        { ...size, colors: cardPalette('dark') })
      expect(new Set(ctx.texts), format).toEqual(new Set(['Ana', '10', '10 days in a row', '3', '50', ...BRAND]))
    }
  })

  it('a badge carries the first name, the badge and the app name', () => {
    const ctx = fakeCtx()
    drawProgressCard(ctx, { name: 'Ana', title: 'Locked in', sub: '10 days in a row' }, { width: 1080, height: 1920, colors: cardPalette('light') })
    expect(new Set(ctx.texts)).toEqual(new Set(['Ana', 'Locked in', '10 days in a row', ...BRAND]))
  })

  it('draws without a name rather than inventing one', () => {
    const ctx = fakeCtx()
    drawProgressCard(ctx, { name: '', big: '3', title: '3 days in a row' }, { width: 1080, height: 1080, colors: cardPalette('dark') })
    expect(ctx.texts).not.toContain('')
    expect(ctx.texts).toEqual(expect.arrayContaining(['3', '3 days in a row', ...BRAND]))
  })
})

describe('firstName: the only part of the member on the picture', () => {
  it('is the first word of the name, never an email or a surname', () => {
    expect(firstName('Ana Petrovic')).toBe('Ana')
    expect(firstName('  milos  ')).toBe('milos')
    expect(firstName('ana.p@example.com')).toBe('')
    expect(firstName(null)).toBe('')
    expect(firstName('A'.repeat(40))).toBe('A'.repeat(24))
  })
})
