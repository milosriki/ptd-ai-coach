/* The Today brief: at most two short sentences the Coach writes once a day for the top of the
 * members' Today room (api/coach/jobs.js `brief`, frontend/src/components/today/CoachBrief.jsx).
 *
 * The validator is strict on purpose. Whatever passes here is shown as it is, under the coach's
 * name, with no card to review it first, so the shape is closed: one or two plain sentences,
 * 220 characters together, no address to follow and no markup. An answer outside it is dropped
 * whole, nothing is stored, and the app keeps its own fixed sentences for the day.
 *
 * The payload never carries the member's name (payload.js excludes it permanently), so the model
 * writes the placeholder `{name}` and the app fills in the first name on the phone. It is counted
 * at NAME_ALLOWANCE characters, so a usual first name still fits the limit once filled in. */

export const BRIEF_MAX_CHARS = 220;
export const BRIEF_MAX_LINES = 2;
export const NAME_TOKEN = '{name}';
export const NAME_ALLOWANCE = 12;

const fail = errors => ({ ok: false, errors });
// A sentence ends at . ! or ? followed by a space or the end. "2.5 kg" is not an ending.
const sentences = s => s.split(/[.!?]+(?=\s|$)/).filter(x => x.trim()).length;
const URL_LIKE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|ai|ae|co|app|me|info|biz|dev|uk|us)\b)/i;
const MARKUP = /[<>*_`#[\]|\\]|\]\(|&[a-z]+;/i;

/** Returns { ok:true, proposal:{ lines } } | { ok:false, errors }. */
export function validateBrief(data) {
  if (!data || typeof data !== 'object') return fail(['the answer was not an object']);
  if (!Array.isArray(data.lines)) return fail(['lines is required: one or two short sentences']);
  if (data.lines.some(l => typeof l !== 'string')) return fail(['every line must be a string']);
  const lines = data.lines.map(l => l.trim()).filter(Boolean);
  const errors = [];
  if (!lines.length) errors.push('lines is empty: write one or two short sentences');
  if (lines.length > BRIEF_MAX_LINES) errors.push(`at most ${BRIEF_MAX_LINES} lines`);
  const joined = lines.join(' ');
  const length = joined.split(NAME_TOKEN).join('x'.repeat(NAME_ALLOWANCE)).length;
  if (length > BRIEF_MAX_CHARS) errors.push(`${length} characters, at most ${BRIEF_MAX_CHARS} together`);
  if (sentences(joined) > BRIEF_MAX_LINES) errors.push(`at most ${BRIEF_MAX_LINES} sentences`);
  if (lines.some(l => /[\r\n\t]/.test(l))) errors.push('plain sentences, no line breaks');
  if (URL_LIKE.test(joined)) errors.push('no web addresses');
  const rest = joined.split(NAME_TOKEN).join('');
  if (MARKUP.test(rest) || /[{}]/.test(rest)) errors.push('plain text only: no markup, and no placeholder other than {name}');
  if (errors.length) return fail(errors);
  return { ok: true, proposal: { lines } };
}
