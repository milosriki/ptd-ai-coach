// A toast shown in the Coach chat ("Your plan is live") used to sit at its usual place above the
// tab bar, which in the chat is the chip row ("Talk to your coach") and the composer: it covered
// them for its whole life. In the chat it now sits under the pinned title bar.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./coach.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

describe('the toast in the Coach chat', () => {
  it('moves to the top while the composer is on screen', () => {
    const rule = css.match(/body:has\(\.composer\)\s*#toast\s*\{([^}]*)\}/)
    expect(rule).toBeTruthy()
    expect(rule[1]).toMatch(/top:\s*calc\(var\(--sat\)/)
    expect(rule[1]).toMatch(/bottom:\s*auto/)
  })
})
