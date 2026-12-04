import { useStore } from '../store/useStore.js'
import { logMemberMeal } from './api.js'

// A meal photo is read by Google's Gemini model through PTD's service (the server forwards it to
// the nutrition service, which asks the model). The member is told and asked once, before the
// first photo of any kind leaves the phone (components/food/PhotoConsent.jsx), and the answer is
// kept in their own document as S.ptdPhotoConsent = { at, v }. The server reads the same field and
// refuses a photo without it (api/server.js, photoReadingAllowed). Change the sheet's wording in a
// way that matters and raise the version here and there: every member is asked again.
export const PHOTO_CONSENT_VERSION = 1

export function hasPhotoConsent(S) {
  const c = S?.ptdPhotoConsent
  return !!c && typeof c === 'object' && c.v === PHOTO_CONSENT_VERSION && Number.isFinite(c.at)
}

// Allow: kept, and sent to the server now rather than after the usual pause before a sync. A photo
// picked from the library can follow within a second, and the server checks the stored copy.
export function allowPhotoReading(now = Date.now()) {
  const store = useStore.getState()
  store.update(s => { s.ptdPhotoConsent = { at: now, v: PHOTO_CONSENT_VERSION } })
  store.pushState?.()
}

// A photo (or a correction that goes back with one) to read. When the server refuses it for want of
// a yes this phone has, the yes has not reached the server yet: pushed, then asked once more.
export async function readMealPhoto(body) {
  try {
    return await logMemberMeal(body)
  } catch (e) {
    // api() puts the server's error code in e.data.code (lib/api.js); e.code is a network one.
    if ((e?.data?.code ?? e?.code) !== 'photo-consent' || !hasPhotoConsent(useStore.getState()?.S)) throw e
    await useStore.getState().pushState?.()
    return logMemberMeal(body)
  }
}
