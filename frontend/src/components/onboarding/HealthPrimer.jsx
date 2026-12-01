// Screen 4: the health permission, primed. A drawing of the system's own sheet shows where
// "Turn On All" is before the real one opens, so the answer is not a reflex. On the web there is
// no Health to ask, and the screen says so.
import { useEffect, useState } from 'react'
import { t } from '../../lib/i18n.js'
import { MOBILE } from '../../lib/mobile.js'
import { useStore } from '../../store/useStore.js'
import { enableHealth, enableRead, healthStatus } from '../../lib/health-sync.js'
import Icon from '../Icon.jsx'
import { Button } from '../ui.jsx'

const lastWeighIn = S => (S?.bodyweight?.length ? S.bodyweight[S.bodyweight.length - 1] : null)

export default function HealthPrimer({ onResult }) {
  const [status, setStatus] = useState(null)
  const [state, setState] = useState('idle')   // idle | asking | on | off
  useEffect(() => {
    let live = true
    healthStatus().then(s => { if (live) setStatus(s) }).catch(() => { if (live) setStatus({ status: 'unsupported' }) })
    return () => { live = false }
  }, [])
  const can = MOBILE && status?.status === 'available'
  const store = status?.platform === 'android' ? t('Health Connect') : t('Apple Health')
  const rows = [t('Steps'), t('Active energy'), t('Weight'), t('Workouts')]

  const connect = async () => {
    setState('asking')
    const getS = () => useStore.getState().S
    const before = lastWeighIn(getS())
    const wrote = await enableHealth(getS()).catch(() => ({ ok: false }))
    const read = await enableRead('weight', getS).catch(() => ({ ok: false }))
    await enableRead('vitals', getS).catch(() => {})
    const after = lastWeighIn(getS())
    // Only a weigh-in that arrived with this read counts as "from Health".
    const arrived = read.ok && after && (!before || after.t !== before.t || after.d !== before.d) ? after : null
    const connected = !!(wrote.ok || read.ok)
    setState(connected ? 'on' : 'off')
    onResult?.({ connected, weighIn: arrived, store })
  }

  return <>
    <div className="ob-eyebrow">{t('Health data')}</div>
    <h1 tabIndex={-1} className="ob-h">{can ? t('Connect {0} for an easier start', store) : t('Health data lives on your phone')}</h1>
    {can
      ? <p className="ob-p">{t('Your weight comes in on the next screen, and the workouts you log here are written back.')}</p>
      : <p className="ob-p">{t('Apple Health and Health Connect work in the phone app. Here you can type your numbers on the next screen.')}</p>}
    {can && <>
      <div className="ob2-sheet" aria-hidden="true">
        <div className="ob2-sheet-h"><span className="ob2-sheet-ic"><Icon name="heart" /></span><b>{store}</b></div>
        <div className="ob2-sheet-all"><span>{t('Turn On All')}</span><span className="ob2-point"><Icon name="chevronLeft" />{t('Tap this')}</span></div>
        {rows.map(r => <div key={r} className="ob2-sheet-row"><span>{r}</span><i className="ob2-sw" /></div>)}
      </div>
      <p className="ob2-note">{t('On the sheet that opens, choose Turn On All: steps, active energy, weight and workouts.')}</p>
      {state === 'on'
        ? <p className="ob2-ok" role="status"><Icon name="checkCircle" />{t('Connected')}</p>
        : <Button variant="tinted" icon="heart" disabled={state === 'asking'} onClick={connect}>{t('Connect {0}', store)}</Button>}
      {state === 'off' && <p className="ob2-note" role="status">{t('Not connected. You can turn it on later in Settings.')}</p>}
    </>}
  </>
}
