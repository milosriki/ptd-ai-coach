// Findings of the 1 Dec 2026 iOS design review (WebKit at 440x956, an elementFromPoint tap probe and
// alpha-blended contrast; report in ~/.gstack/projects/milosriki-ptd-ai-coach/). Painted heights there:
// .qchip 35, .pcard-tab 34, .ob-wd 38, the inline segmented control 28. Each keeps its painted size
// and gets an invisible ::before that brings the tap to 44 or more, the way .iconbtn and .chip do
// (tap-targets.test.js). The Coach's small grey text measured 2.49:1 and 3.02:1 at 11 px; it moves to
// --label-2 and caption size so it clears AA's 4.5:1.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = f => readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const coach = read('./coach.css')
const index = read('./index.css')
const rulesFor = (css, sel) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].split(',').map(s => s.trim()).includes(sel)).map(m => m[2]).join(';')
// vertical growth of the last inset a ::before of `sel` gets, in px per side
const growY = (css, sel) => { const all = [...rulesFor(css, sel + '::before').matchAll(/inset:(-?\d+)px/g)]; return all.length ? -Number(all.at(-1)[1]) : 0 }

describe('Coach tap targets reach 44 pt', () => {
  for (const [sel, painted] of [['.qchip', 35], ['.pcard-tab', 34], ['.ob-wd', 38]]) {
    it(`${sel} (painted ${painted}) taps like 44 or more`, () => {
      expect(rulesFor(coach, sel)).toMatch(/position:relative/)
      expect(rulesFor(coach, sel + '::before')).toMatch(/content:''/)
      expect(painted + 2 * growY(coach, sel)).toBeGreaterThanOrEqual(44)
    })
  }
  // index.css pins every strip child's ::before to top:0;bottom:0 (no vertical overflow in a sideways
  // scroller), which silently undid the two rules above in the first attempt: the strips must give
  // the extension back, and have the padding to hold it.
  // The override must outweigh (0,3,1): :is() counts as its heaviest argument, .seg.seg-scroll.
  for (const [box, strip, sel, padBelow] of [['.composer', '.chips-row', '.qchip', /padding:6px 2px/], ['.pcard', '.pcard-tabs', '.pcard-tab', /padding:12px 18px 6px/]]) {
    it(`${sel} keeps its extension inside the ${strip} strip`, () => {
      expect(index).toMatch(new RegExp(`:is\\([^)]*\\.${strip.slice(1)}[,)][^{]*:is\\(\\.chip,button\\)::before\\{top:0;bottom:0\\}`))
      expect(rulesFor(coach, `${box} ${strip} ${sel}${sel}::before`)).toMatch(/top:-6px;bottom:-6px/)
      expect(rulesFor(coach, strip)).toMatch(padBelow)
    })
  }

  it('the inline segmented control (Fixed Week / Rotation, painted 28) taps like 44', () => {
    expect(28 + 2 * growY(index, '.seg-inline button')).toBeGreaterThanOrEqual(44)
  })
})

describe('Coach small text clears AA', () => {
  for (const sel of ['.msg-t', '.pcard-wd']) {
    it(`${sel} is --label-2 at caption size or larger`, () => {
      const r = rulesFor(coach, sel)
      expect(r).toMatch(/color:var\(--label-2\)/)
      expect(r).not.toMatch(/font-size:var\(--fs-caption2\)/)
    })
  }
})
