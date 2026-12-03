import { useEffect, useRef, useState } from 'react'
import { t } from '../../lib/i18n.js'
import { fmtNum } from '../../lib/format.js'
import { memberFoodBarcode, setMemberTargets } from '../../lib/api.js'
import { normaliseMealPhoto } from '../../lib/meal-image.js'
import { startDictation, stopDictation, cancelDictation, voiceSupported } from '../../lib/coach-voice.js'
import { FAST_PLANS, draftFromRecipe, makeRow, parseMealText, recipeTotals, recipesFor } from '../../lib/nutrition-studio.js'
import { hasPhotoConsent, readMealPhoto } from '../../lib/photo-consent.js'
import { useUI } from '../../store/useUI.js'
import { useStore } from '../../store/useStore.js'
import { Button, NumberField, Segmented, TextArea, TextField } from '../ui.jsx'
import Icon from '../Icon.jsx'
import { ScanStage, foodError, useStages } from './ConfirmMeal.jsx'
import PhotoConsentSheet from './PhotoConsent.jsx'

const asset = path => (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/') + path

// A file input behind a real button: the tap that opens the camera is the member's own, so every
// browser allows it. `capture` asks a phone for the camera; without it, the photo library.
// Every photo way in (a meal, the library, the fridge) is this button, so this is where the member
// is asked, once, whether an AI model may read their photos (PhotoConsent.jsx). Until they allow
// it the picker does not open; the ask opens on top, and Allow opens it from that same tap.
export function PhotoButton({ onFile, capture = true, variant = 'primary', icon = 'camera', children }) {
  const ref = useRef(null)
  const pick = () => {
    if (hasPhotoConsent(useStore.getState().S)) { ref.current?.click(); return }
    useUI.getState().openSheet(close => <PhotoConsentSheet close={close} onAllow={() => ref.current?.click()} />)
  }
  return <>
    <input ref={ref} type="file" accept="image/*" {...(capture ? { capture: 'environment' } : {})} hidden
      onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} />
    <Button variant={variant} icon={icon} onClick={pick}>{children}</Button>
  </>
}

/** The four ways to log a meal, each one tap from here. `only` narrows it to one when the dock asked for it. */
export function QuickLogSheet({ close, only, onPhoto, onWords, onBarcode, onFridge }) {
  const pick = fn => (...a) => { close(); fn(...a) }
  const show = k => !only || only === k
  return <>
    <h3>{only === 'photo' ? t('Photo of your meal') : only === 'fridge' ? t('What is in your fridge?') : t('Log a meal')}</h3>
    {only === 'fridge' && <div className="muted fs-lead">{t('Take a photo of your fridge or counter. You get meals you can make from it.')}</div>}
    <div className="fs-quick">
      {show('photo') && <>
        <PhotoButton onFile={pick(onPhoto)}>{t('Take a photo')}</PhotoButton>
        <PhotoButton onFile={pick(onPhoto)} capture={false} variant="plain" icon="image">{t('Choose a photo')}</PhotoButton>
      </>}
      {show('voice') && <Button icon="mic" onClick={pick(onWords)}>{t('Say or type it')}</Button>}
      {show('barcode') && <Button icon="qr" onClick={pick(onBarcode)}>{t('Scan a barcode')}</Button>}
      {show('fridge') && (only === 'fridge'
        ? <>
          <PhotoButton onFile={pick(onFridge)}>{t('Photo of my fridge')}</PhotoButton>
          <PhotoButton onFile={pick(onFridge)} capture={false} variant="plain" icon="image">{t('Choose a photo')}</PhotoButton>
        </>
        : <Button icon="sparkles" onClick={pick(() => onFridge(null))}>{t('Meals from my fridge')}</Button>)}
    </div>
    <div style={{ height: 8 }} />
    <Button onClick={close}>{t('Cancel')}</Button>
  </>
}

/** A meal in words: dictated where the device can, typed everywhere. The words become a list to confirm. */
export function WordsSheet({ close, onDraft, initialText = '' }) {
  const [text, setText] = useState(initialText)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const canListen = voiceSupported()
  useEffect(() => () => { cancelDictation().catch(() => {}) }, [])
  const listen = async () => {
    if (listening) { await stopDictation().catch(() => {}); return }
    setError('')
    const r = await startDictation({
      onPartial: p => setText(p),
      onFinal: f => setText(f),
      onError: () => setError(t('Could not hear you. Type the meal instead.')),
      onEnd: () => setListening(false),
    }).catch(() => ({ ok: false }))
    if (r?.ok === false && !r.busy) { setError(t('Could not hear you. Type the meal instead.')); return }
    setListening(true)
  }
  const use = () => {
    const draft = parseMealText(text)
    close()
    onDraft(draft)
  }
  return <>
    <h3>{t('Say or type your meal')}</h3>
    <label className="lbl2" htmlFor="fs-words">{t('What did you eat?')}</label>
    <TextArea id="fs-words" rows={3} value={text} maxLength={300} placeholder={t('two eggs on toast with labneh')} onChange={e => setText(e.target.value)} />
    {listening && <div className="fs-note" role="status"><Icon name="mic" /><span>{t('Listening. Tap stop when you are done.')}</span></div>}
    {error && <div className="fs-note warn" role="alert"><Icon name="warning" /><span>{error}</span></div>}
    <div className="fs-quick">
      {canListen && <Button icon={listening ? 'stop' : 'mic'} onClick={listen}>{listening ? t('Stop') : t('Speak')}</Button>}
      <Button variant="primary" icon="chevronRight" disabled={!text.trim()} onClick={use}>{t('Review meal')}</Button>
    </div>
    <div style={{ height: 8 }} />
    <Button onClick={close}>{t('Cancel')}</Button>
  </>
}

/**
 * A scanned barcode looked up before anything else: a product the food database knows opens on
 * the confirm sheet (onFound) for the member to check and edit; one it does not know, or a lookup
 * that could not be made, falls back to typing the numbers from the pack (onMissing). Nothing is
 * stored here.
 */
export function BarcodeLookup({ close, code, onFound, onMissing }) {
  const alive = useRef(true)
  const started = useRef(false)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => {
    if (started.current) return
    started.current = true
    ;(async () => {
      let product = null, why = 'not-found'
      try { const r = await memberFoodBarcode(code); product = r?.found ? r.product : null }
      catch (e) { why = e?.status === 404 || e?.code === 'not-found' ? 'not-found' : 'unavailable' }
      if (!alive.current) return
      close()
      if (product) onFound(product); else onMissing(why)
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <h3>{t('Barcode scanned')}</h3>
    <div className="fs-note" role="status"><Icon name="qr" /><span>{t('Looking up code {0}…', code)}</span></div>
    <div style={{ height: 8 }} />
    <Button onClick={() => { alive.current = false; close(); onMissing('cancel') }}>{t('Type it in instead')}</Button>
  </>
}

/**
 * A meal typed in by hand, for a barcode whose pack is in front of you or anything the other ways
 * do not fit. The numbers typed are the numbers stored.
 */
export function ManualSheet({ close, barcode, title: startTitle = '', onDraft }) {
  const [title, setTitle] = useState(startTitle)
  const [v, setV] = useState({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 })
  const set = k => n => setV(x => ({ ...x, [k]: Math.max(0, Number(n) || 0) }))
  const ok = title.trim() && v.kcal > 0
  const use = () => {
    close()
    onDraft({ title: title.trim(), source: barcode ? 'barcode' : 'manual', barcode, rows: [makeRow({ name: title.trim(), unit: 'serving', qty: 1, baseQty: 1, ...v })], coachTip: '', labelBetter: false })
  }
  const field = (k, label, unit) => <div className="fs-field">
    <label className="lbl2" htmlFor={'fs-m-' + k}>{label}</label>
    <div className="fs-field-in"><NumberField id={'fs-m-' + k} value={v[k]} onChange={set(k)} /><span>{unit}</span></div>
  </div>
  return <>
    <h3>{barcode ? t('Barcode scanned') : t('Enter a meal')}</h3>
    {barcode && <div className="fs-note"><Icon name="qr" /><span>{t('Code {0}. Type the numbers from the pack for the amount you ate.', barcode)}</span></div>}
    <label className="lbl2" htmlFor="fs-m-title">{t('Meal name')}</label>
    <TextField id="fs-m-title" value={title} maxLength={140} onChange={e => setTitle(e.target.value)} />
    <div className="fs-fields">
      {field('kcal', t('Energy'), t('kcal'))}
      {field('protein_g', t('Protein'), t('g'))}
      {field('carbs_g', t('Carbs'), t('g'))}
      {field('fat_g', t('Fat'), t('g'))}
    </div>
    <Button variant="primary" icon="chevronRight" disabled={!ok} onClick={use}>{t('Review meal')}</Button>
    <div style={{ height: 8 }} />
    <Button onClick={close}>{t('Cancel')}</Button>
  </>
}

/**
 * Meals from what is in the fridge. With a photo: the foods in it are read (nothing is stored) and
 * the recipes that use them come first. Without one: the whole recipe list. A recipe opens on the
 * confirm sheet like any other meal.
 */
export function FridgeSheet({ close, file, onDraft }) {
  const [phase, setPhase] = useState(file ? 'reading' : 'list')
  const [found, setFound] = useState([])
  const [error, setError] = useState('')
  const [photo, setPhoto] = useState(null)
  const [open, setOpen] = useState(null)
  const alive = useRef(true)
  const started = useRef(false)
  const stage = useStages(phase === 'reading')
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => {
    if (!file || started.current) return
    started.current = true
    ;(async () => {
      try {
        const shot = await normaliseMealPhoto(file)
        if (!alive.current) return
        setPhoto(shot.dataUrl)
        const r = await readMealPhoto({ imageBase64: shot.base64, mimeType: shot.mimeType, save: false, hint: 'This is a photo of a fridge or kitchen counter, not a plate. List each food you can see as an item.' })
        if (!alive.current) return
        setFound((r?.analyzed?.items || []).map(i => i.name).filter(Boolean).slice(0, 12))
      } catch (e) { if (alive.current) setError(foodError(e)) }
      if (alive.current) setPhase('list')
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (phase === 'reading') return <>
    <h3>{t('Meals from my fridge')}</h3>
    <ScanStage photo={photo} stage={stage} label={t('Looking at what you have')} />
    <Button onClick={close}>{t('Cancel')}</Button>
  </>
  const list = recipesFor(found)
  return <>
    <h3>{t('Meals from my fridge')}</h3>
    {error && <div className="fs-note warn" role="alert"><Icon name="warning" /><span>{error}</span></div>}
    {found.length > 0
      ? <div className="fs-found"><span className="lbl2">{t('Found')}</span>{found.map(n => <span key={n} className="ptd-pill">{n}</span>)}</div>
      : <div className="muted fs-lead">{t('High-protein meals that take twenty minutes or less.')}</div>}
    <ul className="fs-recipes">
      {list.map(({ recipe, uses }) => {
        const x = recipeTotals(recipe)
        return <li key={recipe.id}>
          <button type="button" className="fs-recipe" aria-expanded={open === recipe.id} onClick={() => setOpen(o => (o === recipe.id ? null : recipe.id))}>
            <img src={asset(recipe.image)} alt="" loading="lazy" />
            <span className="fs-recipe-body">
              <span className="ttl">{recipe.title}</span>
              <span className="small muted">{fmtNum(x.kcal)} {t('kcal')} · {fmtNum(x.protein_g)}{t('g')} {t('protein')} · {t('{0} min', String(recipe.minutes))}</span>
              {uses > 0 && <span className="ptd-pill mint">{t('Uses {0} of your foods', String(uses))}</span>}
            </span>
            <Icon name={open === recipe.id ? 'chevronUp' : 'chevronDown'} />
          </button>
          {open === recipe.id && <div className="fs-recipe-open">
            <ol>{recipe.steps.map(s => <li key={s}>{s}</li>)}</ol>
            <Button size="sm" variant="primary" icon="plus" onClick={() => { close(); onDraft(draftFromRecipe(recipe)) }}>{t('Log this meal')}</Button>
          </div>}
        </li>
      })}
    </ul>
    <PhotoButton variant="plain" onFile={f => { close(); onDraft(null, f) }}>{found.length ? t('Scan again') : t('Photo of my fridge')}</PhotoButton>
    <div style={{ height: 8 }} />
    <Button onClick={close}>{t('Close')}</Button>
  </>
}

/** Daily targets, typed. Saved to the member's nutrition profile; the screen reloads with them. */
export function TargetsSheet({ close, targets, onSaved }) {
  const toast = useUI(s => s.toast)
  const [v, setV] = useState({ kcal: targets?.kcal || 2000, protein_g: targets?.protein_g || 140, carbs_g: targets?.carbs_g || 200, fat_g: targets?.fat_g || 65 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = k => n => setV(x => ({ ...x, [k]: Math.max(0, Number(n) || 0) }))
  const fromMacros = Math.round(v.protein_g * 4 + v.carbs_g * 4 + v.fat_g * 9)
  const valid = v.kcal >= 800 && v.kcal <= 6000 && v.protein_g >= 20 && v.protein_g <= 400 && v.carbs_g <= 900 && v.fat_g >= 10 && v.fat_g <= 300
  const save = async () => {
    setBusy(true); setError('')
    try { await setMemberTargets(v); close(); toast(t('Targets saved')); onSaved?.() }
    catch (e) { setError(foodError(e)); setBusy(false) }
  }
  const field = (k, label, unit) => <div className="fs-field">
    <label className="lbl2" htmlFor={'fs-t-' + k}>{label}</label>
    <div className="fs-field-in"><NumberField id={'fs-t-' + k} value={v[k]} decimal={false} onChange={set(k)} /><span>{unit}</span></div>
  </div>
  return <>
    <h3>{t('Daily targets')}</h3>
    <div className="fs-fields">
      {field('kcal', t('Calories'), t('kcal'))}
      {field('protein_g', t('Protein'), t('g'))}
      {field('carbs_g', t('Carbs'), t('g'))}
      {field('fat_g', t('Fat'), t('g'))}
    </div>
    <div className="small muted fs-lead">{t('Your macros add up to {0} kcal.', fmtNum(fromMacros))}</div>
    {!valid && <div className="fs-note warn" role="alert"><Icon name="warning" /><span>{t('Calories 800 to 6,000, protein 20 to 400 g, fat 10 to 300 g.')}</span></div>}
    {error && <div className="fs-note warn" role="alert"><Icon name="warning" /><span>{error}</span></div>}
    <Button variant="primary" icon="check" disabled={busy || !valid} onClick={save}>{t('Save targets')}</Button>
    <div style={{ height: 8 }} />
    <Button onClick={close}>{t('Cancel')}</Button>
  </>
}

/** The fasting window: which one, and start or end it. */
export function FastSheet({ close, fast, state, onChange }) {
  const [plan, setPlan] = useState(state.plan)
  return <>
    <h3>{t('Fasting window')}</h3>
    <div className="muted fs-lead">{t('Hours fasting, then hours to eat. Pick what fits your day.')}</div>
    <Segmented value={plan} onChange={p => { setPlan(p); onChange({ ...(fast || {}), plan: p }) }} options={FAST_PLANS.map(p => ({ value: p.id, label: p.id }))} />
    <div style={{ height: 14 }} />
    {state.running
      ? <Button variant="primary" icon="stop" onClick={() => { onChange({ plan, startedAt: 0 }); close() }}>{t('End fast')}</Button>
      : <Button variant="primary" icon="play" onClick={() => { onChange({ plan, startedAt: Date.now() }); close() }}>{t('Start fast now')}</Button>}
    <div style={{ height: 8 }} />
    <Button onClick={close}>{t('Close')}</Button>
  </>
}
