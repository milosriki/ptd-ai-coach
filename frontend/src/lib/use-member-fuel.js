import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { todayISO } from './format.js'

// Nutrition stays in memory and is bound to the signed-in workout account. A slow
// response from the previous account must never appear on a shared phone.
export function useMemberFuel(memberId) {
  const [result, setResult] = useState(null)
  const request = useRef(0)
  const refresh = useCallback(async () => {
    if (!memberId) return
    const id = ++request.current
    try {
      const data = await api('/api/me/nutrition?date=' + todayISO())
      if (id !== request.current) return
      if (data.memberId !== memberId) throw new Error('Member session changed')
      const days = Object.fromEntries(data.days.map(day => [day.date, day]))
      setResult({ memberId, at: Date.now(), days, status: data.linked ? 'ready' : 'unlinked' })
    } catch {
      if (id === request.current) setResult({ memberId, days: {}, status: 'unavailable' })
    }
  }, [memberId])
  useEffect(() => {
    if (!memberId) return
    refresh()
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      request.current++
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [memberId, refresh])
  return [result?.memberId === memberId ? result : null, refresh]
}
