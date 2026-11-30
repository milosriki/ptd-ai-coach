// The Today brief written by the coach (components/today/CoachBrief.jsx), pure so it can be
// tested. The server writes it once a day (api/coach/jobs.js `brief`) and checks it there
// (api/coach/core/brief.js); this side only decides whether an answer is today's and in shape,
// and fills in the member's name, which the model is never given and marks as {name}.

const NAME = '{name}'
const MAX_CHARS = 220
const NAME_ALLOWANCE = 12

/** The first word of the profile's name, or '' when there is none. */
export const firstName = name => String(name || '').trim().split(/\s+/)[0] || ''

/** One line with the name in its place; without a name the sentence closes around the gap. */
export function fillName(line, name) {
  const s = String(line || '')
  if (name) return s.split(NAME).join(name)
  const out = s
    .replace(/^\s*\{name\}\s*[,:]?\s*/, '')
    .replace(/[,\s]*\{name\}/g, '')
    .trim()
  return out.charAt(0).toUpperCase() + out.slice(1)
}

/** The small label under the coach's name: a locale key for t(). */
export const writtenLabel = hour => (Number(hour) < 12 ? 'Written this morning' : 'Written today')

/**
 * The lines to show from the server's answer ({ d, lines }), filled with the name, or null when
 * the answer is not for `today` or not in the brief's shape (then the fixed sentences stay).
 */
export function briefLines(answer, today, name) {
  if (!answer || answer.d !== today || !Array.isArray(answer.lines)) return null
  const lines = answer.lines.filter(l => typeof l === 'string' && l.trim()).map(l => l.trim())
  if (!lines.length || lines.length > 2 || lines.length !== answer.lines.length) return null
  const joined = lines.join(' ')
  if (joined.split(NAME).join('x'.repeat(NAME_ALLOWANCE)).length > MAX_CHARS || /[<>]/.test(joined)) return null
  return lines.map(l => fillName(l, name))
}
