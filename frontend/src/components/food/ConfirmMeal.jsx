import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../../lib/i18n.js'
import { fmtNum, todayISO } from '../../lib/format.js'
import { logMemberMeal } from '../../lib/api.js'
import { normaliseMealPhoto, saveThumb } from '../../lib/meal-image.js'
import { readMealPhoto } from '../../lib/photo-consent.js'
import {
  FAT_CHIPS, addFatChip, draftFromAnalyzed, mealHealth, mealPayload, mealTotals, previousFoodData, provenanceOf,
  quickFix, rowTotals, setPortion, slotAt, stepFor, stepPortion,
} from '../../lib/nutrition-studio.js'
import { useUI } from '../../store/useUI.js'
import { useStore } from '../../store/useStore.js'
import { foodContext } from '../../lib/onboarding-v2.js'
import { Button, TextField } from '../ui.jsx'
import Icon from '../Icon.jsx'
import CountUp from './CountUp.jsx'

// A photo reading goes out with the member's own day (so "left today" is their today, not the
// server's) and with what they said about their food (diet, allergies, liked foods), so the tip
// that comes back can fit them. No food answers, nothing about them is added.
const withMember = body => { const member = foodContext(useStore.getState()?.S); return { ...body, logged_date: todayISO(), ...(member ? { member } : {}) } }

/** The pill that says where a meal's numbers came from. */
export function provenanceLabel(source) {
  switch (provenanceOf(source)) {
    case 'photo': return t('Photo reading · editable')
    case 'barcode': return t('Barcode')
    case 'label': return t('Nutrition label')
    case 'voice': return t('From your words · editable')
    case 'recipe': return t('PTD recipe')
    case 'staple': return t('Saved food')
    default: return t('Entered by hand')
  }
}

/** Why a reading or a save did not happen, in words a member can act on. */
export function foodError(e) {
  // api() puts the server's error code in e.data.code (lib/api.js); e.code is a network one.
  const code = e?.data?.code ?? e?.code
  // The server's own refusal of a photo sent before the member allowed AI photo reading.
  if (code === 'photo-consent') return t('Allow AI photo reading first.')
  if (code === 'limit' || e?.status === 429) return t('You have used today\'s photo readings. Type the meal instead, or try again tomorrow.')
  if (code === 'membership' || e?.status === 403) return t('An active membership is needed to log meals.')
  if (code === 'not-image') return t('That file is not a picture.')
  if (code === 'unreadable') return t('That picture could not be opened. Try another one.')
  if (e?.status === 503) return t('Your meal totals are unavailable right now')
  if (e?.code === 'timeout' || !e?.status) return t('No connection. Check your signal and try again.')
  return t('That did not work. Try again.')
}

const unitLabel = unit => {
  switch (unit) {
    case 'g': return t('g')
    case 'ml': return t('ml')
    case 'tbsp': return t('tbsp')
    case 'cup': return t('cup')
    case 'scoop': return t('scoop')
    case 'piece': return t('pc')
    case 'slice': return t('slice')
    default: return t('serving')
  }
}
const chipLabel = id => (id === 'oil' ? t('+Oil +119') : id === 'butter' ? t('+Butter +102') : t('+Sauce +90'))
const factorName = id => {
  switch (id) {
    case 'processing': return t('Whole food')
    case 'sugar': return t('Sugar')
    case 'netCarbs': return t('Net carbs')
    case 'sodium': return t('Sodium')
    default: return t('Fibre')
  }
}
const qualityLabel = q => (q === 'good' ? t('Good') : q === 'fair' ? t('Fair') : t('Watch'))
const tipText = id => {
  switch (id) {
    case 'proteinGood': return t('Plenty of protein in this meal.')
    case 'proteinMore': return t('A little light on protein. Add eggs, chicken, fish or yogurt next time.')
    case 'sugarLow': return t('Low in sugar.')
    case 'sugarTrim': return t('Sugar is on the high side. Sauces and drinks are the usual cause.')
    case 'fibreGood': return t('Good fibre, which keeps you full.')
    default: return t('Add greens or beans for more fibre.')
  }
}
const STAGES = () => [t('Finding the plate'), t('Splitting the ingredients'), t('Working out the macros')]

// The picture while it is being read: viewfinder corners and a line of light moving up and down
// it (food-studio.css), with the stage named underneath. Still under Reduce Motion.
export function ScanStage({ photo, stage, label }) {
  const stages = STAGES()
  return (
    <div className="fs-scan" role="status" aria-live="polite">
      <div className="fs-scan-frame">
        {photo ? <img src={photo} alt="" /> : <span className="fs-scan-blank"><Icon name="camera" /></span>}
        <i className="fs-corner tl" /><i className="fs-corner tr" /><i className="fs-corner bl" /><i className="fs-corner br" />
        <span className="fs-laser" />
      </div>
      <div className="fs-scan-title">{label || t('Reading your meal')}</div>
      <ol className="fs-stages">
        {stages.map((s, i) => <li key={s} className={i < stage ? 'done' : i === stage ? 'on' : ''}>
          <Icon name={i < stage ? 'checkCircle' : 'dot'} /><span>{s}</span>
        </li>)}
      </ol>
    </div>
  )
}

/** Steps through the named stages while something is awaited. Purely a sign of life. */
export function useStages(running, count = 3, ms = 1400) {
  const [stage, setStage] = useState(0)
  useEffect(() => {
    if (!running) { setStage(0); return }
    const id = setInterval(() => setStage(s => Math.min(count - 1, s + 1)), ms)
    return () => clearInterval(id)
  }, [running, count, ms])
  return stage
}

/**
 * Confirm a meal once. It opens on a photo to read (`file`) or on a draft that is already known
 * (`draft`: words, a recipe, a stored meal). The photo is shrunk on the device and read without
 * being stored; what comes back is a list of ingredients the member corrects. The meal's totals
 * are always the sum of that list. Nothing is written until Confirm.
 */
export default function ConfirmMeal({ file, draft: given, date, slot = '', onSaved, close }) {
  const toast = useUI(s => s.toast)
  const [phase, setPhase] = useState(given ? 'edit' : 'reading')
  const [draft, setDraft] = useState(given || null)
  const [photo, setPhoto] = useState(null)        // { base64, dataUrl, thumb }
  const [error, setError] = useState('')
  const [issue, setIssue] = useState('')
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)
  const started = useRef(false)
  // Set again on every mount: a development build mounts twice, and the first unmount must not
  // leave the sheet deaf to its own answers.
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const stage = useStages(phase === 'reading' || busy)

  const read = async () => {
    setPhase('reading'); setError('')
    try {
      const shot = photo || await normaliseMealPhoto(file)
      if (!alive.current) return
      setPhoto(shot)
      const r = await readMealPhoto(withMember({ imageBase64: shot.base64, mimeType: shot.mimeType, save: false }))
      if (!alive.current) return
      if (!r?.analyzed) throw Object.assign(new Error('no reading'), { status: 502 })
      setDraft(draftFromAnalyzed(r.analyzed, 'photo_ai'))
      setPhase('edit')
    } catch (e) {
      if (!alive.current) return
      setError(foodError(e)); setPhase('error')
    }
  }
  // Once: a photo reading is not free, and a double mount must not ask for two.
  useEffect(() => { if (!given && file && !started.current) { started.current = true; read() } }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const rows = draft?.rows || []
  const totals = useMemo(() => mealTotals(rows), [rows])
  const health = useMemo(() => mealHealth({ rows, source: draft?.source, labelBetter: draft?.labelBetter }), [rows, draft?.source, draft?.labelBetter])
  const edit = next => setDraft(d => ({ ...d, rows: next }))

  // A correction in words. "Half" and "no rice" need no second look; anything else goes back with
  // the photo and the list as it stands, to be read again.
  const fix = async () => {
    const words = issue.trim()
    if (!words || busy) return
    const quick = quickFix(rows, words)
    if (quick) { edit(quick); setIssue(''); return }
    if (!photo) { toast(t('Try "half", "double" or "no rice", or change the portions above.')); return }
    setBusy(true); setError('')
    try {
      const r = await readMealPhoto(withMember({ save: false, fixResults: { previousFoodData: previousFoodData(draft), issue: words, imageBase64: photo.base64 } }))
      if (!alive.current) return
      if (!r?.analyzed) throw Object.assign(new Error('no reading'), { status: 502 })
      setDraft(draftFromAnalyzed(r.analyzed, 'photo_ai'))
      setIssue('')
    } catch (e) { if (alive.current) setError(foodError(e)) }
    finally { if (alive.current) setBusy(false) }
  }

  const confirm = async () => {
    if (busy || !rows.some(r => r.qty > 0)) return
    setBusy(true); setError('')
    try {
      const chosenSlot = ['breakfast', 'lunch', 'dinner', 'snack', 'meal'].includes(slot) ? slot : slotAt(new Date().getHours())
      const r = await logMemberMeal(mealPayload({ ...draft, title: draft.title.trim() || t('Meal') }, { date, slot: chosenSlot }))
      if (!r?.meal) throw Object.assign(new Error('not saved'), { status: 502 })
      if (photo?.thumb) saveThumb(r.meal.id, photo.thumb)
      onSaved?.(r.meal)
      close()
      toast(t('Meal logged'))
    } catch (e) { if (alive.current) { setError(foodError(e)); setBusy(false) } }
  }

  if (phase === 'reading') return <>
    <h3>{t('Confirm meal')}</h3>
    <ScanStage photo={photo?.dataUrl} stage={stage} />
    <Button onClick={close}>{t('Cancel')}</Button>
  </>

  if (phase === 'error') return <>
    <h3>{t('Confirm meal')}</h3>
    <div className="fs-note warn" role="alert"><Icon name="warning" /><span>{error}</span></div>
    {file && <Button variant="primary" icon="reset" onClick={read}>{t('Try again')}</Button>}
    <div style={{ height: 8 }} />
    <Button onClick={close}>{t('Close')}</Button>
  </>

  return <>
    <h3>{t('Confirm meal')}</h3>
    {busy && photo ? <ScanStage photo={photo.dataUrl} stage={stage} label={t('Reading it again')} /> : <>
      <div className="fs-confirm-head">
        {photo && <img className="fs-confirm-photo" src={photo.dataUrl} alt="" />}
        <div className="fs-confirm-title">
          <label className="lbl2" htmlFor="fs-meal-title">{t('Meal name')}</label>
          <TextField id="fs-meal-title" value={draft.title} maxLength={140} onChange={e => setDraft(d => ({ ...d, title: e.target.value }))} />
          <span className="ptd-pill violet">{provenanceLabel(draft.source)}</span>
        </div>
      </div>

      <div className="fs-totals" aria-live="polite">
        <div className="fs-totals-kcal"><CountUp value={totals.kcal} format={fmtNum} /><span>{t('kcal')}</span></div>
        <div className="fs-totals-macros">
          <span><i className="fs-dot p" />{t('Protein')} <b><CountUp value={totals.protein_g} decimals={1} format={fmtNum} />{t('g')}</b></span>
          <span><i className="fs-dot c" />{t('Carbs')} <b><CountUp value={totals.carbs_g} decimals={1} format={fmtNum} />{t('g')}</b></span>
          <span><i className="fs-dot f" />{t('Fat')} <b><CountUp value={totals.fat_g} decimals={1} format={fmtNum} />{t('g')}</b></span>
        </div>
      </div>

      {draft.labelBetter && <div className="fs-note"><Icon name="info" /><span>{t('This looks packaged. Scanning its nutrition label gives exact numbers.')}</span></div>}

      <div className="lbl2 fs-section">{t('Ingredients')}</div>
      <ul className="fs-rows">
        {rows.map(r => {
          const x = rowTotals(r), step = stepFor(r.unit)
          return <li key={r.id} className={r.qty > 0 ? '' : 'off'}>
            <div className="fs-row-name"><span>{t(r.name)}</span><span className="small muted">{fmtNum(x.kcal)} {t('kcal')} · {fmtNum(x.protein_g)}{t('g')} {t('P')}</span></div>
            <div className="fs-stepper" role="group" aria-label={t('Portion of {0}', r.name)}>
              <button type="button" aria-label={t('Less {0}', r.name)} disabled={r.qty <= 0} onClick={() => edit(stepPortion(rows, r.id, -1))}><Icon name="minus" /></button>
              <input inputMode="decimal" aria-label={t('Amount of {0}', r.name)} value={String(r.qty)} onFocus={e => e.target.select()}
                onChange={e => { const v = Number(String(e.target.value).replace(',', '.')); if (Number.isFinite(v)) edit(setPortion(rows, r.id, v)) }} />
              <span className="fs-unit">{unitLabel(r.unit)}</span>
              <button type="button" aria-label={t('More {0}', r.name)} onClick={() => edit(setPortion(rows, r.id, r.qty + step))}><Icon name="plus" /></button>
            </div>
          </li>
        })}
      </ul>

      <div className="fs-chips">
        <span className="lbl2">{t('Cooking fat?')}</span>
        {FAT_CHIPS.map(c => <button type="button" key={c.id} className="fs-chip" onClick={() => edit(addFatChip(rows, c.id))}>{chipLabel(c.id)}</button>)}
      </div>

      <div className="fs-health">
        {/* No figure when sugar, salt and fibre were not measured: a score for that would be made up. */}
        <div className="fs-health-score">{health.score != null ? <><b>{health.score}</b><span>/10</span></> : <b aria-label={t('No score')}>·</b>}</div>
        <div className="fs-health-body">
          <div className="ttl">{health.score != null ? t('Meal score') : t('No score yet')}</div>
          {health.score == null && <div className="muted">{t('This reading has no sugar, salt or fibre figures, so the meal is not scored.')}</div>}
          <ul className="fs-factors">
            {health.factors.map(f => <li key={f.id} className={f.quality}>
              <span>{factorName(f.id)}</span><span>{f.value == null ? t('not measured') : <>{fmtNum(f.value)}{f.unit === '/10' ? '/10' : f.unit === 'mg' ? ' ' + t('mg') : t('g')} · {qualityLabel(f.quality)}</>}</span>
            </li>)}
          </ul>
        </div>
      </div>
      <ul className="fs-tips">{health.tips.map(id => <li key={id}><Icon name="lightbulb" /><span>{tipText(id)}</span></li>)}</ul>
      {draft.coachTip && <div className="fs-note"><Icon name="sparkles" /><span>{draft.coachTip}</span></div>}

      <details className="fs-facts">
        <summary>{t('Nutrition facts')}</summary>
        <table>
          <tbody>
            <tr><th scope="row">{t('Energy')}</th><td>{fmtNum(totals.kcal)} {t('kcal')}</td></tr>
            <tr><th scope="row">{t('Protein')}</th><td>{fmtNum(totals.protein_g)} {t('g')}</td></tr>
            <tr><th scope="row">{t('Carbs')}</th><td>{fmtNum(totals.carbs_g)} {t('g')}</td></tr>
            <tr className="sub"><th scope="row">{t('of which sugars')}</th><td>{fmtNum(totals.sugar_g)} {t('g')}</td></tr>
            <tr className="sub"><th scope="row">{t('Fibre')}</th><td>{fmtNum(totals.fibre_g)} {t('g')}</td></tr>
            <tr><th scope="row">{t('Fat')}</th><td>{fmtNum(totals.fat_g)} {t('g')}</td></tr>
            <tr><th scope="row">{t('Sodium')}</th><td>{fmtNum(totals.sodium_mg)} {t('mg')}</td></tr>
            {totals.ethanol_g > 0 && <tr><th scope="row">{t('Alcohol')}</th><td>{fmtNum(totals.ethanol_g)} {t('g')}</td></tr>}
          </tbody>
        </table>
        <div className="small muted">{t('Values a photo cannot see, such as sugar and sodium, show as 0 until a label or a recipe supplies them.')}</div>
      </details>

      <div className="fs-fix">
        <label className="lbl2" htmlFor="fs-fix-in">{t('Something off? Say what to fix')}</label>
        <div className="fs-fix-row">
          <TextField id="fs-fix-in" value={issue} maxLength={500} placeholder={t('grilled, not fried')} onChange={e => setIssue(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); fix() } }} />
          <Button size="sm" variant="tinted" disabled={!issue.trim()} onClick={fix}>{t('Fix results')}</Button>
        </div>
      </div>
    </>}

    {error && <div className="fs-note warn" role="alert"><Icon name="warning" /><span>{error}</span></div>}
    <Button variant="primary" icon="check" disabled={busy || !rows.some(r => r.qty > 0)} onClick={confirm}>{t('Confirm and log')}</Button>
    <div style={{ height: 8 }} />
    <Button onClick={close}>{t('Cancel')}</Button>
  </>
}
