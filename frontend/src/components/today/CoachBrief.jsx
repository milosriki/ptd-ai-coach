import { useEffect, useState } from 'react'
import { useStore } from '../../store/useStore.js'
import { api } from '../../lib/api.js'
import { t, getLang } from '../../lib/i18n.js'
import { todayISO } from '../../lib/format.js'
import { DEMO } from '../../lib/demo.js'
import { ptdMember } from '../../lib/ptd-member.js'
import { consentTarget, hasAiConsent } from '../../lib/coach-consent.js'
import { briefLines, firstName, writtenLabel } from '../../lib/coach-brief.js'

// The Today brief, written by the coach once a day (api/coach/jobs.js `brief`). Until it arrives,
// on any error, and for anyone the server does not write one for, the app's own two sentences
// (`fallback`) show exactly as they always did: no spinner, nothing moves. One request per member
// per day on this device; the server answers the same day's brief from its record without asking
// the model again.

let held = null      // { key, lines }: today's answer, kept across opens of Today
let asking = null    // { key, promise }: the request in flight, shared by two mounts at once

/** Test seam. */
export function _resetCoachBrief() { held = null; asking = null }

// The device's yes to the AI service is asked about where a person asks the Coach something
// (lib/coach-api.js ensureAiConsent). The brief never asks: without that yes it does not send.
async function deviceAllows() {
  const target = consentTarget(await api('/api/coach/disclosure'), 'server')
  return !target || target.local || await hasAiConsent(target)
}

async function fetchBrief(d) {
  if (!await deviceAllows()) return null
  return api('/api/coach/brief', { method: 'POST', body: JSON.stringify({ d, lang: getLang() }) })
}

export default function CoachBrief({ fallback = [] }) {
  const user = useStore(s => s.user)
  const member = useStore(s => ptdMember(s.config, s.user))
  const coachOn = useStore(s => !!s.config?.coach?.enabled)
  const agreed = useStore(s => !!s.S?.coach?.consent?.agreedAt)
  const d = todayISO()
  const key = (user?.id || '') + '|' + d
  const name = firstName(user?.name)
  const [answer, setAnswer] = useState(() => (held?.key === key ? held.answer : null))
  const eligible = !DEMO && member && coachOn && agreed

  useEffect(() => {
    if (!eligible) return
    if (held?.key === key) { setAnswer(held.answer); return }
    let gone = false
    if (asking?.key !== key) {
      const promise = fetchBrief(d).catch(() => null)
      asking = { key, promise }
      promise.then(a => { held = { key, answer: a }; if (asking?.key === key) asking = null })
    }
    asking.promise.then(a => { if (!gone) setAnswer(a) })
    return () => { gone = true }
  }, [eligible, key]) // eslint-disable-line react-hooks/exhaustive-deps

  const lines = eligible ? briefLines(answer, d, name) : null
  if (!lines) return <p>{fallback.join(' ')}</p>
  return <>
    <span className="today-brief-by" style={{ display: 'block', fontSize: '0.75em', opacity: 0.7 }}>{writtenLabel(new Date().getHours()) === 'Written this morning' ? t('Written this morning') : t('Written today')}</span>
    <p>{lines.join(' ')}</p>
  </>
}
