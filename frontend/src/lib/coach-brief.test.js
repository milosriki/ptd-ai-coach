import { describe, expect, it } from 'vitest'
import { briefLines, fillName, firstName, writtenLabel } from './coach-brief.js'

describe('coach-brief', () => {
  it('fills the name the Coach left a place for', () => {
    expect(fillName('{name}, legs are on the plan today.', 'Milos')).toBe('Milos, legs are on the plan today.')
    expect(fillName('Rest day today, {name}.', 'Milos')).toBe('Rest day today, Milos.')
  })

  it('reads well without a name', () => {
    expect(fillName('{name}, legs are on the plan today.', '')).toBe('Legs are on the plan today.')
    expect(fillName('Rest day today, {name}.', null)).toBe('Rest day today.')
    expect(fillName('Good work {name}!', '')).toBe('Good work!')
  })

  it('takes the first word of the profile name', () => {
    expect(firstName('  Milos Vukovic ')).toBe('Milos')
    expect(firstName(undefined)).toBe('')
  })

  it('labels the brief by the time of day it is read', () => {
    expect(writtenLabel(7)).toBe('Written this morning')
    expect(writtenLabel(11)).toBe('Written this morning')
    expect(writtenLabel(12)).toBe('Written today')
    expect(writtenLabel(21)).toBe('Written today')
  })

  it("uses the server's answer only for today and only in the brief's shape", () => {
    const ok = { d: '2026-12-01', lines: ['{name}, squats first today.', 'You are 40 g short on protein.'] }
    expect(briefLines(ok, '2026-12-01', 'Milos')).toEqual(['Milos, squats first today.', 'You are 40 g short on protein.'])
    expect(briefLines(ok, '2026-12-02', 'Milos')).toBeNull()
    expect(briefLines({ d: '2026-12-01', lines: null }, '2026-12-01', 'Milos')).toBeNull()
    expect(briefLines({ d: '2026-12-01', lines: [] }, '2026-12-01', 'Milos')).toBeNull()
    expect(briefLines({ d: '2026-12-01', lines: ['a', 'b', 'c'] }, '2026-12-01', 'Milos')).toBeNull()
    expect(briefLines({ d: '2026-12-01', lines: ['x'.repeat(300)] }, '2026-12-01', 'Milos')).toBeNull()
    expect(briefLines({ d: '2026-12-01', lines: ['<b>hi</b>'] }, '2026-12-01', 'Milos')).toBeNull()
    expect(briefLines(null, '2026-12-01', 'Milos')).toBeNull()
  })
})
