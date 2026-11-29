import { useEffect, useState } from 'react'
import { shareOf } from '../../../api/coach/core/categories.js'
import { fmtNum, isoOf, todayISO } from './format.js'
import { lastBW } from './history.js'
import { ptdCoachApp } from './ptd-member.js'
import { daysIn, FRESH_MS, loadLink, nutritionSummary, onNutritionChange } from './sister-nutrition.js'
import { useMemberFuel } from './use-member-fuel.js'

// The settings preview and chat header reflect the same opt-in as the outgoing model request.
export function useCoachNutritionLine(S, config, user) {
  const enabled = shareOf(S).nutrition
  const managed = ptdCoachApp(config)
  const [memberFuel] = useMemberFuel(enabled && managed ? user?.id : null)
  const [localFuel, setLocalFuel] = useState(null)
  useEffect(() => {
    if (!enabled || managed) return
    setLocalFuel(loadLink())
    return onNutritionChange(setLocalFuel)
  }, [enabled, managed])
  const link = managed ? memberFuel : localFuel
  if (!enabled || !link || !(link.at > Date.now() - Math.max(FRESH_MS, 24 * 3600e3))) return null
  const to = todayISO()
  const start = new Date()
  start.setDate(start.getDate() - 13)
  const from = isoOf(start)
  const sum = nutritionSummary(daysIn(link, from, to), { from, to })
  if (!sum || (sum.kcal == null && sum.protein == null)) return null
  const parts = []
  if (sum.kcal != null) parts.push(`${fmtNum(sum.kcal)} kcal`)
  if (sum.protein != null) parts.push(`${fmtNum(sum.protein)}g P avg`)
  const bw = lastBW(S)
  if (bw?.w != null) parts.push(`${fmtNum(bw.w)} ${S?.unit || 'kg'}`)
  return `Synced: ${parts.join(' · ')}`
}
