import { t } from '../../lib/i18n.js'
import { allowPhotoReading } from '../../lib/photo-consent.js'
import { Button } from '../ui.jsx'
import Icon from '../Icon.jsx'

/**
 * Asked once, before the first meal photo of any kind leaves the phone (Apple 5.1.2(i)): who reads
 * it and what for, and that typing and barcodes still work without it. Allow keeps the answer
 * (lib/photo-consent.js) and goes on to the photo the member asked for (`onAllow`, called inside
 * the same tap so the browser lets the picker open). Not now only closes: the member stays in the
 * Food room. Nothing here says the photo is kept out of model training: that is not something this
 * app can show is true.
 */
export default function PhotoConsentSheet({ close, onAllow }) {
  const allow = () => {
    allowPhotoReading()
    onAllow?.()
    close()
  }
  return <div className="fs-consent">
    <span className="fs-consent-ic" aria-hidden="true"><Icon name="sparkles" /></span>
    <h3>{t('Your photo is read by AI')}</h3>
    <p className="fs-lead">{t('To work out what is on your plate, the photo is sent to Google\'s Gemini AI model through PTD\'s service.')}</p>
    <div className="fs-note"><Icon name="info" /><span>{t('You can still log meals by typing or with a barcode.')}</span></div>
    <div className="fs-quick">
      <Button variant="primary" icon="check" onClick={allow}>{t('Allow')}</Button>
      <button type="button" className="fs-link fs-consent-later" onClick={close}>{t('Not now')}</button>
    </div>
  </div>
}
