import { describe, expect, test } from 'vitest'
import { drawRecapCard } from './recap-card.js'
import { cardPalette } from './card-draw.js'

// A canvas context that only records what was written.
function fakeCtx() {
  const texts = []
  const noop = () => {}
  return {
    texts,
    fillText: t => texts.push(String(t)), measureText: t => ({ width: String(t).length * 10 }),
    fillRect: noop, beginPath: noop, moveTo: noop, arcTo: noop, closePath: noop, fill: noop, save: noop, restore: noop, translate: noop, scale: noop,
  }
}

describe('the recap picture', () => {
  test('carries the title, the dates, the four tiles, the top muscle and the brand', () => {
    const ctx = fakeCtx()
    drawRecapCard(ctx, { title: 'Your week', dates: '19–25 Oct', tiles: [{ label: 'workouts', value: '4' }, { label: 'Volume', value: '12,300 kg' }, { label: 'new bests', value: '2' }, { label: 'weeks in a row', value: '6' }], top: 'Most work: Chest, 14 sets' },
      { width: 1080, height: 1920, colors: cardPalette('dark') })
    expect(ctx.texts).toEqual(expect.arrayContaining(['Your week', '19–25 Oct', '4', 'workouts', '12,300 kg', 'Volume', '2', '6', 'Most work: Chest, 14 sets', 'PTD ', 'AI', ' Coach', 'ptdcoach.ai']))
  })

  test('a long volume shrinks to stay inside its tile (#1102)', () => {
    // Width follows the font size here, like a real canvas: 0.6 of the size per character.
    const ctx = fakeCtx()
    const drawn = []
    ctx.font = ''
    ctx.measureText = t => ({ width: String(t).length * parseInt(ctx.font.match(/(\d+)px/)[1], 10) * 0.6 })
    ctx.fillText = (t, x) => drawn.push({ t: String(t), x, w: ctx.measureText(t).width })
    drawRecapCard(ctx, { title: 'Your week', dates: 'Mon 2 Nov – Sun 8 Nov', tiles: [{ label: 'workouts', value: '4' }, { label: 'Volume', value: '40,282.3 kg' }, { label: 'new bests', value: '6' }, { label: 'weeks in a row', value: '8' }], top: 'Most work: Shoulders, 16.4 sets' },
      { width: 1080, height: 1080, colors: cardPalette('dark') })
    const volume = drawn.find(d => d.t === '40,282.3 kg')
    // The right tile's inner edge: tile left + tile width - its 44 px padding.
    const tw = (1080 - 160 - 28) / 2
    expect(volume.x + volume.w).toBeLessThanOrEqual(80 + tw + 28 + tw - 44)
    // All four numbers keep one size.
    expect(drawn.find(d => d.t === '4').w).toBeCloseTo(volume.w / 11, 5)
  })
})

// A member's food week adds one line to the picture (components/Recap.jsx builds it with
// lib/recap.js foodLineOf). Without one, the picture is drawn exactly as before: the baseline
// below was recorded from the card as it was before the food line existed.
describe('the food line on the recap picture', () => {
  const words = { title: 'Your week', dates: '19–25 Oct', tiles: [{ label: 'workouts', value: '4' }, { label: 'Volume', value: '12,300 kg' }, { label: 'new bests', value: '2' }, { label: 'weeks in a row', value: '6' }], top: 'Most work: Chest, 14 sets' }
  const record = (w, size) => {
    const ctx = fakeCtx()
    const drawn = []
    ctx.font = ''
    ctx.fillText = (t, x, y) => drawn.push(`${t}|${x}|${Math.round(y)}|${ctx.font}`)
    drawRecapCard(ctx, w, { ...size, colors: cardPalette('dark') })
    return drawn
  }
  const story = { width: 1080, height: 1920 }, square = { width: 1080, height: 1080 }

  test('without a food week, the picture is the one it was before', () => {
    expect(record(words, story)).toMatchInlineSnapshot(`
      [
        "19–25 Oct|80|300|700 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "Your week|80|410|800 104px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "4|124|656|800 96px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "workouts|124|726|600 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "12,300 kg|598|656|800 96px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "Volume|598|726|600 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "2|124|984|800 96px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "new bests|124|1054|600 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "6|598|984|800 96px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "weeks in a row|598|1054|600 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "Most work: Chest, 14 sets|80|1248|600 44px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "PTD |150.8|1780|700 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "AI|190.8|1780|700 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        " Coach|210.8|1780|700 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "ptdcoach.ai|1000|1780|600 29px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
      ]
    `)
    expect(record(words, square)).toMatchInlineSnapshot(`
      [
        "19–25 Oct|80|170|700 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "Your week|80|266|800 92px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "4|124|435|800 76px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "workouts|124|491|600 34px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "12,300 kg|598|435|800 76px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "Volume|598|491|600 34px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "2|124|673|800 76px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "new bests|124|729|600 34px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "6|598|673|800 76px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "weeks in a row|598|729|600 34px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "Most work: Chest, 14 sets|80|850|600 36px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "PTD |150.8|1000|700 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "AI|190.8|1000|700 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        " Coach|210.8|1000|700 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "ptdcoach.ai|1000|1000|600 29px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
      ]
    `)
    expect(record({ ...words, top: null }, square)).toMatchInlineSnapshot(`
      [
        "19–25 Oct|80|170|700 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "Your week|80|266|800 92px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "4|124|435|800 76px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "workouts|124|491|600 34px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "12,300 kg|598|435|800 76px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "Volume|598|491|600 34px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "2|124|673|800 76px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "new bests|124|729|600 34px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "6|598|673|800 76px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "weeks in a row|598|729|600 34px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "PTD |150.8|1000|700 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "AI|190.8|1000|700 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        " Coach|210.8|1000|700 40px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
        "ptdcoach.ai|1000|1000|600 29px -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif",
      ]
    `)
    // an empty food line is no food line
    expect(record({ ...words, food: null }, square)).toEqual(record(words, square))
    expect(record({ ...words, food: '' }, story)).toEqual(record(words, story))
  })

  const food = 'Food: 5 of 7 days logged, 4 at the protein goal'
  const yOf = line => Number(line.split('|')[2])
  test('with a food week, one more line under the muscle line, everything else where it was', () => {
    for (const size of [story, square]) {
      const drawn = record({ ...words, food }, size)
      expect(drawn.filter(l => !l.startsWith('Food:'))).toEqual(record(words, size))
      const line = drawn.find(l => l.startsWith(food + '|'))
      expect(line).toBeTruthy()
      expect(line.split('|')[1]).toBe('80')
      const top = drawn.find(l => l.startsWith('Most work'))
      const brand = drawn.find(l => l.startsWith('ptdcoach.ai'))
      expect(yOf(line)).toBeGreaterThan(yOf(top) + 40)
      // clear of the brand at the foot, by more than a line of the brand's own type
      expect(yOf(line)).toBeLessThan(yOf(brand) - 60)
    }
  })

  test('with no muscle line, the food line takes its place', () => {
    const drawn = record({ ...words, top: null, food }, square)
    expect(yOf(drawn.find(l => l.startsWith('Food:')))).toBe(850)
  })

  test('a long food line shrinks to stay inside the padding', () => {
    const ctx = fakeCtx()
    const drawn = []
    ctx.font = ''
    ctx.measureText = t => ({ width: String(t).length * parseInt(ctx.font.match(/(\d+)px/)[1], 10) * 0.6 })
    ctx.fillText = (t, x) => drawn.push({ t: String(t), x, w: ctx.measureText(t).width })
    // a long translation; the shared fitSize floor (24 px) is the limit for anything longer
    const long = 'Comida: 5 de 7 días registrados, 4 con la meta de proteína'
    drawRecapCard(ctx, { ...words, food: long }, { ...square, colors: cardPalette('dark') })
    const d = drawn.find(x => x.t === long)
    expect(d.w).toBeLessThan(long.length * 36 * 0.6)
    expect(d.x + d.w).toBeLessThanOrEqual(1080 - 80)
  })
})
