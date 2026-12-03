import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { nav } from '../lib/nav.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { fmtNum, todayISO, DAYS } from '../lib/format.js'
import { MOBILE } from '../lib/mobile.js'
import { startWebSignIn } from '../lib/oidc.js'
import { memberFoodDay, logMemberMeal, deleteMemberMeal, restoreMemberMeal } from '../lib/api.js'
import { thumbOf } from '../lib/meal-image.js'
import { coachOf } from '../lib/ptd-coaches.js'
import { FIXED_MEAL, prescribeNextMeal } from '../lib/ptd-meal-pick.js'
import CoachFace from '../components/CoachFace.jsx'
import {
  FAT_CHIPS, WATER_GOAL_ML, WATER_STEP_ML, addWater, calorieBudget, caloriesView, dailyScore, draftFromMeal, draftFromProduct, fastingState, goalOf,
  hoursMinutes, macroView, makeRow, mealHealth, mealPayload, provenanceOf, waterOn, weekStrip, weeklyBank, yesterdayUnused,
} from '../lib/nutrition-studio.js'
import { countEndedFast, countSavedMeal } from '../lib/ptd-badge-counts.js'
import { foodDaysToRemember, forgetFoodDay } from '../lib/ptd-habit.js'
import { restoreAfterMeal } from '../lib/ptd-restore.js'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'
import FoodRing from '../components/food/FoodRing.jsx'
import CountUp from '../components/food/CountUp.jsx'
import ConfirmMeal, { foodError, provenanceLabel } from '../components/food/ConfirmMeal.jsx'
import { BarcodeLookup, FastSheet, FridgeSheet, ManualSheet, QuickLogSheet, TargetsSheet, WordsSheet } from '../components/food/MealFlows.jsx'
import '../food-studio.css'

const FLOWS = ['photo', 'voice', 'barcode', 'fridge']
const BARCODE = /^\d{8,14}$/
const chipLabel = id => (id === 'oil' ? t('+Oil +119') : id === 'butter' ? t('+Butter +102') : t('+Sauce +90'))
const Drop = () => <svg className="fs-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.4c3.4 4.1 5.6 7.2 5.6 10.2a5.6 5.6 0 0 1-11.2 0c0-3 2.2-6.1 5.6-10.2Z" fill="currentColor" /></svg>
const Leaf = () => <svg className="fs-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.4 18.6c0-8 5-13 15.2-13.2.2 9.8-4.6 15-12.4 15-.9 0-1.9-.6-2.8-1.8Zm0 0 8.2-7.4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>

// Room 2, the Food Studio: what is left to eat today, the meals logged, and the ways to log one
// more. Every number comes from the member's own food log (the server reads it from the nutrition
// service) and from lib/nutrition-studio.js; when the log cannot be read the screen says so and
// shows no numbers at all. A meal is read, corrected and confirmed once (components/food/).
export default function FoodStudio() {
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const coach = coachOf(S.ptdCoach)
  const { openSheet, toast } = useUI.getState()
  const [params, setParams] = useSearchParams()
  const today = todayISO()
  const [date, setDate] = useState(today)
  const [day, setDay] = useState(null)
  const [status, setStatus] = useState('loading')   // loading | ready | unlinked | unavailable
  const [mode, setMode] = useState('left')          // the ring: calories left, or eaten
  const [now, setNow] = useState(() => Date.now())
  const request = useRef(0)
  const activeDateRef = useRef(date)
  activeDateRef.current = date
  const deletingIdsRef = useRef(new Set())
  const addingFatRef = useRef(false)
  const mealWriteEpochRef = useRef(0)

  const sameOwner = ownerId => {
    const liveUid = useStore.getState().user?.id
    return !ownerId || liveUid === ownerId
  }

  const rememberDayIfNeeded = (ownerId, targetDay, kcal = 0) => {
    if (!sameOwner(ownerId)) return
    if (!foodDaysToRemember(useStore.getState().S, { [targetDay]: { logged: true, kcal } }).fresh.length) return
    useStore.getState().update(s => {
      const { fresh, next } = foodDaysToRemember(s, { [targetDay]: { logged: true, kcal } })
      if (fresh.length) s.ptdFoodDays = next
    })
  }

  const forgetDayIfNeeded = (ownerId, targetDay) => {
    if (!sameOwner(ownerId)) return
    if (!forgetFoodDay(useStore.getState().S, targetDay).changed) return
    useStore.getState().update(s => {
      const { changed, next } = forgetFoodDay(s, targetDay)
      if (changed) s.ptdFoodDays = next
    })
  }

  const load = useCallback(async (d = date) => {
    const id = ++request.current
    const ownerId = useStore.getState().user?.id
    try {
      const data = await memberFoodDay(d)
      if (id !== request.current) return
      // A slow answer for the account that was signed in before must never show on a shared phone.
      const liveUid = useStore.getState().user?.id
      if ((ownerId && liveUid !== ownerId) || (liveUid && data.memberId && data.memberId !== liveUid)) {
        throw new Error('member changed')
      }
      setDay(data)
      setStatus(data.linked === false ? 'unlinked' : 'ready')
      // Reconcile empty days from every authoritative day read so a failed/cancelled
      // post-delete refresh self-heals on the very next read without spurious PUTs.
      if (data.linked !== false && data.date === d && Array.isArray(data.meals) && data.meals.length === 0) {
        forgetDayIfNeeded(liveUid, d)
      }
      return data
    } catch {
      if (id === request.current) { setDay(null); setStatus('unavailable') }
    }
  }, [date, user?.id])
  useEffect(() => { setStatus('loading'); load(date); return () => { request.current++ } }, [load, date])
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])
  // The fasting clock moves by the minute.
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(id) }, [])

  // ---- the ways to log a meal ----
  // Every way in ends on the one confirm sheet, which hands back the meal as it was stored. A meal
  // scored 8 or higher counts towards the Clean precision badge, once (lib/ptd-badge-counts.js).
  // The meal's day is a food day for the streak and the reminders (S.ptdFoodDays, the same list
  // the Today room writes), so it counts at once, before the Today room next reads the log.
  const mealSaved = meal => {
    mealWriteEpochRef.current += 1
    const day = typeof meal?.logged_date === 'string' ? meal.logged_date : date
    useStore.getState().update(s => {
      const counted = countSavedMeal(s, meal); if (counted) Object.assign(s, counted)
      const { fresh, next } = foodDaysToRemember(s, { [day]: { logged: true, kcal: Number(meal?.kcal) || 0 } })
      if (fresh.length) s.ptdFoodDays = next
    })
    // The third meal of the day after a broken streak restores it (lib/ptd-restore.js).
    load().then(data => {
      const now = todayISO()
      if (!data || day !== now) return
      const restores = restoreAfterMeal(useStore.getState().S, data, now)
      if (restores) useStore.getState().update(s => { s.ptdRestores = restores })
    })
  }
  const confirm = (props) => openSheet(close => <ConfirmMeal {...props} date={date} close={close} onSaved={mealSaved} />)
  const fridge = file => openSheet(close => <FridgeSheet close={close} file={file} onDraft={(draft, again) => (draft ? confirm({ draft }) : fridge(again))} />)
  const words = (initialText = '', slot = '') => openSheet(close => <WordsSheet close={close} initialText={typeof initialText === 'string' ? initialText : ''} onDraft={draft => confirm({ draft, slot })} />)
  const manual = (barcode) => openSheet(close => <ManualSheet close={close} barcode={barcode} onDraft={draft => confirm({ draft })} />)
  // A scanned code of 8 to 14 digits is looked up first: a known product opens on the confirm sheet
  // to check and edit, anything else falls back to typing the numbers from the pack, as before.
  const fromCode = value => {
    const code = typeof value === 'string' ? value.trim() : ''
    if (!BARCODE.test(code)) return manual(value)
    openSheet(close => <BarcodeLookup close={close} code={code} onFound={product => confirm({ draft: draftFromProduct(product, code) })}
      onMissing={why => {
        if (why === 'not-found') toast(t('No product found for that code. Type the numbers from the pack.'))
        else if (why === 'unavailable') toast(t('Barcode lookup is unavailable right now. Type the numbers from the pack.'))
        manual(code)
      }} />)
  }
  const barcode = async () => {
    try {
      const scan = await import('../lib/scan.js')
      if (await scan.webScanner()) {
        const { default: CameraScan } = await import('../components/CameraScan.jsx')
        openSheet(close => <CameraScan importPhoto onImportError={msg => toast(msg)} onCancel={() => { close(); manual() }} onFound={code => { close(); fromCode(code?.value) }} />)
        return
      }
      const code = await scan.scanCode()
      fromCode(code?.value)
    } catch {
      toast(t('Scanning is not available here. Type the meal instead.'))
      manual()
    }
  }
  const quickLog = only => openSheet(close => <QuickLogSheet close={close} only={only}
    onPhoto={file => confirm({ file })} onWords={words} onBarcode={barcode} onFridge={fridge} />)

  // The dock's + button or Coach's meal_log action lands here with ?log=photo | voice | barcode | fridge.
  const asked = params.get('log')
  const askedText = params.get('q') || ''
  const rawSlot = params.get('slot') || ''
  const askedSlot = ['breakfast', 'lunch', 'dinner', 'snack', 'meal'].includes(rawSlot) ? rawSlot : ''
  const handled = useRef(null)
  useEffect(() => {
    if (!asked) { handled.current = null; return }
    const sig = asked + ':' + askedText + ':' + askedSlot
    if (handled.current === sig) return
    handled.current = sig
    setParams({}, { replace: true })
    if (!FLOWS.includes(asked)) return
    if (asked === 'voice') words(askedText, askedSlot)
    else if (asked === 'barcode') barcode()
    else quickLog(asked)
  }, [asked, askedText, askedSlot]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- the day in numbers ----
  const targets = day?.targets || {}
  const totals = day?.totals || {}
  const meals = day?.meals || []
  const isToday = date === today
  const rolloverOn = S.ptdRollover === true
  const unused = useMemo(() => yesterdayUnused(day?.week, date, targets.kcal), [day, date, targets.kcal])
  const rolled = rolloverOn ? Math.min(200, unused) : 0
  const budget = calorieBudget({ base: targets.kcal, rollover: rolloverOn, yesterdayUnused: unused })
  const cal = caloriesView({ budget, eaten: totals.kcal })
  const score = useMemo(() => dailyScore({
    consumed: totals, targets, sex: S.ptdSex === 'female' ? 'female' : 'male', goal: goalOf(targets.goal_type),
  }), [day, S.ptdSex]) // eslint-disable-line react-hooks/exhaustive-deps
  const bank = useMemo(() => weeklyBank({ dailyTarget: targets.kcal, week: day?.week, rolloverBonus: rolled }), [day, rolled]) // eslint-disable-line react-hooks/exhaustive-deps
  const strip = useMemo(() => weekStrip(today, day?.week), [today, day])
  const remainingKcal = cal.known ? Math.max(0, Math.round(cal.left)) : null
  const remainingProtein = targets.protein_g != null && totals.protein_g != null ? Math.max(0, Math.round(targets.protein_g - totals.protein_g)) : null
  const nextMeal = useMemo(() => prescribeNextMeal({
    liked: S.ptdLikedFoods, diet: S.ptdDiet, allergies: S.ptdAllergies,
    remainingKcal, remainingProtein, hour: new Date().getHours(), today: date,
  }), [S.ptdLikedFoods, S.ptdDiet, S.ptdAllergies, remainingKcal, remainingProtein, date])
  const water = waterOn(S.ptdWater, date)
  const fast = fastingState(S.ptdFast, now)
  const update = fn => useStore.getState().update(fn)
  const drink = ml => update(s => { s.ptdWater = addWater(s.ptdWater, date, ml) })
  // The fasting sheet writes the fast back: a plan picked, a start, an end. Ending one that ran
  // its hours counts towards the Fasting discipline badge, once (lib/ptd-badge-counts.js).
  const setFast = next => update(s => { const counted = countEndedFast(s, next, Date.now()); if (counted) Object.assign(s, counted); s.ptdFast = next })

  const remove = async meal => {
    if (deletingIdsRef.current.has(meal.id)) return
    deletingIdsRef.current.add(meal.id)
    const mealDay = typeof meal?.logged_date === 'string' ? meal.logged_date : date
    const ownerId = useStore.getState().user?.id
    const wasOnlyMeal = Array.isArray(day?.meals) && day.meals.length === 1 && day.meals[0]?.id === meal.id
    const writeEpochAtStart = mealWriteEpochRef.current
    try {
      await deleteMemberMeal(meal.id)
      if (!sameOwner(ownerId)) return
      let next = null
      let refreshSuperseded = false
      if (activeDateRef.current === mealDay) {
        const expectedReqId = request.current + 1
        next = await load(mealDay)
        refreshSuperseded = request.current !== expectedReqId
      }
      if (!sameOwner(ownerId)) return
      if (!next && !refreshSuperseded && wasOnlyMeal && mealWriteEpochRef.current === writeEpochAtStart) {
        forgetDayIfNeeded(ownerId, mealDay)
      }
      toast(t('Meal removed'), {
        action: t('Undo'),
        onAction: async () => {
          if (!sameOwner(ownerId)) return
          try {
            await restoreMemberMeal(meal.id)
            if (!sameOwner(ownerId)) return
            mealWriteEpochRef.current += 1
            rememberDayIfNeeded(ownerId, mealDay, Number(meal?.kcal) || 0)
            if (activeDateRef.current === mealDay) await load(mealDay)
          } catch (e) { toast(foodError(e)) }
        },
      })
    } catch (e) { toast(foodError(e)) }
    finally { deletingIdsRef.current.delete(meal.id) }
  }
  // A spoon of oil on a meal that is already logged goes in as a line of its own: the day's total
  // is right, and it can be removed like any other line.
  const addFat = async chip => {
    if (addingFatRef.current) return
    addingFatRef.current = true
    const ownerId = useStore.getState().user?.id
    const targetDay = date
    try {
      const row = makeRow(chip.row)
      await logMemberMeal(mealPayload({ title: row.name, source: 'manual', rows: [row] }, { date: targetDay, slot: 'snack' }))
      if (!sameOwner(ownerId)) return
      mealWriteEpochRef.current += 1
      rememberDayIfNeeded(ownerId, targetDay, Number(row.kcal) || 0)
      if (activeDateRef.current === targetDay) await load(targetDay)
      toast(t('Added to today'))
    } catch (e) { toast(foodError(e)) }
    finally { addingFatRef.current = false }
  }

  const macro = (id, label, eaten, target, color, glyph) => {
    const v = macroView(eaten, target)
    return <div className="ptd-card fs-macro" key={id}>
      <div className="fs-macro-num">{v.known ? <><CountUp value={v.over > 0 ? v.over : v.left} format={fmtNum} />{t('g')}</> : <><CountUp value={v.eaten} format={fmtNum} />{t('g')}</>}</div>
      <div className="fs-macro-lbl">{v.known ? (v.over > 0 ? t('{0} over', label) : t('{0} left', label)) : t('{0} eaten', label)}</div>
      <FoodRing progress={v.pct} color={color} size={68} stroke={7}><span className="fs-macro-glyph" style={{ color }}>{glyph}</span></FoodRing>
    </div>
  }

  return <div className="narrow fs">
    <div className="hdr">
      <div><div className="fs-eyebrow">{t('Nutrition')}</div><h1>{t('Food Studio')}</h1></div>
      <div className="hdr-actions">
        <button type="button" className="ptd-pill fs-hdr-pill" onClick={() => fridge(null)}><Icon name="clipboard" />{t('Recipes')}</button>
      </div>
    </div>

    <div className="fs-week" role="group" aria-label={t('Day')}>
      {strip.map(d => <button type="button" key={d.date} className={'fs-day' + (d.date === date ? ' on' : '')} aria-pressed={d.date === date}
        aria-label={d.today ? t('Today') : undefined} onClick={() => setDate(d.date)}>
        <span className="fs-day-w">{t(DAYS[d.weekday])}</span><span className="fs-day-n">{d.dayNum}</span>
        <i className={'fs-day-dot' + (d.logged ? ' logged' : d.today ? ' today' : '')} />
      </button>)}
    </div>

    {status === 'loading' && <div className="ptd-card fs-state" role="status">{t('Loading your nutrition…')}</div>}
    {status === 'unlinked' && <div className="ptd-card fs-state">
      <div className="ttl">{t('Sign in again to connect your meal history')}</div>
      <div className="muted">{t('Your food log is kept with your coaching account. Once it is connected, your meals and targets show here.')}</div>
      <Button size="sm" variant="primary" icon="shield" style={{ minHeight: 44 }}
        onClick={() => (MOBILE ? nav('/settings/account') : startWebSignIn())}>
        {MOBILE ? t('Open account settings') : t('Sign in again')}
      </Button>
    </div>}
    {status === 'unavailable' && <div className="ptd-card fs-state" role="alert">
      <div className="ttl">{t('Your meal totals are unavailable right now')}</div>
      <div className="muted">{t('Nothing is lost. Try again in a moment.')}</div>
      <Button size="sm" variant="tinted" icon="reset" onClick={() => { setStatus('loading'); load() }}>{t('Try again')}</Button>
    </div>}

    {status === 'ready' && <>
      <section className="ptd-card fs-coach" aria-label={t('AI Nutritionist')}>
        <div className="fs-coach-top">
          <CoachFace coach={coach} size={44} />
          <div className="fs-coach-copy">
            <div className="fs-eyebrow">{t('{0} · AI NUTRITIONIST', coach.name.toUpperCase())}</div>
            <div className="ttl">{t('Next meal: {0}', t((nextMeal?.meal || FIXED_MEAL).title))}</div>
            <p className="muted">
              {remainingKcal != null && remainingProtein != null
                ? t('{0} kcal and {1} g protein left today. {2}', fmtNum(remainingKcal), fmtNum(remainingProtein), t((nextMeal?.meal || FIXED_MEAL).line))
                : t((nextMeal?.meal || FIXED_MEAL).line)}
            </p>
          </div>
        </div>
        <div className="fs-coach-actions">
          <Button size="sm" variant="primary" icon="chat" style={{ minHeight: 44 }}
            onClick={() => nav('/coach', { state: { from: '/food', prompt: t('What should I eat next to hit my remaining calories and protein today?') } })}>
            {t('Ask AI Nutritionist')}
          </Button>
          <Button size="sm" icon="camera" style={{ minHeight: 44 }} onClick={() => quickLog('photo')}>
            {t('Snap meal')}
          </Button>
        </div>
      </section>

      <div className="ptd-card fs-hero">
        <button type="button" className="fs-hero-main" onClick={() => setMode(m => (m === 'left' ? 'eaten' : 'left'))}
          aria-label={t('Switch between calories left and calories eaten')}>
          <span className="fs-hero-num">{cal.known && mode === 'left'
            ? <CountUp value={cal.over > 0 ? cal.over : cal.left} format={fmtNum} />
            : <CountUp value={cal.eaten} format={fmtNum} />}</span>
          <span className="fs-hero-lbl">
            {!cal.known ? t('Calories eaten') : mode === 'eaten' ? t('Calories eaten') : cal.over > 0 ? t('Calories over, and that is fine') : t('Calories left')}
            {cal.known && <Icon name="swap" />}
          </span>
        </button>
        <FoodRing progress={cal.pct} color="var(--fs-ring-ink)" size={104} stroke={11} className={cal.over > 0 ? 'over' : ''}>
          <span className="fs-flame"><Icon name="flame" /></span>
        </FoodRing>
        <div className="fs-hero-pills">
          {cal.known
            ? <button type="button" className={'ptd-pill ' + (rolloverOn ? 'ice' : '')} aria-pressed={rolloverOn}
              onClick={() => update(s => { s.ptdRollover = !rolloverOn })}>
              <Icon name="repeat" />{rolloverOn ? (rolled > 0 ? t('+{0} rollover', fmtNum(rolled)) : t('Rollover on')) : t('Rollover off')}
            </button>
            : <button type="button" className="ptd-pill violet" onClick={() => openSheet(close => <TargetsSheet close={close} targets={targets} onSaved={() => load()} />)}>
              <Icon name="target" />{t('Set daily targets')}
            </button>}
          {cal.known && (score.gated
            ? <span className="ptd-pill">{t('Score after {0} more kcal', fmtNum(score.toUnlock))}</span>
            : <span className={'ptd-pill ' + (score.band === 'adjust' ? 'gold' : 'mint')}><Leaf />{t('{0}/10 score', fmtNum(score.score))}</span>)}
        </div>
        {cal.known && !score.gated && <div className="muted fs-hero-note">
          {score.over ? t('Over today\'s target. Keep the next meal to lean protein and vegetables.')
            : score.weak === 'protein' ? t('Protein is behind. Add about 30 g at your next meal.')
              : score.weak === 'carbs' ? t('Carbs are off your plan. Rebalance at the next meal.')
                : score.weak === 'fat' ? t('Fat is off your plan. Rebalance at the next meal.')
                  : t('Your split is on plan. Extra protein never counts against you.')}
        </div>}
        {cal.known && <button type="button" className="fs-link" onClick={() => openSheet(close => <TargetsSheet close={close} targets={targets} onSaved={() => load()} />)}>{t('Change targets')}</button>}
      </div>

      <div className="fs-macros">
        {macro('p', t('Protein'), totals.protein_g, targets.protein_g, 'var(--ptd-protein-coral)', <Icon name="utensils" />)}
        {macro('c', t('Carbs'), totals.carbs_g, targets.carbs_g, 'var(--ptd-carb-amber)', <Leaf />)}
        {macro('f', t('Fat'), totals.fat_g, targets.fat_g, 'var(--ptd-fat-sky)', <Drop />)}
      </div>

      {bank && <div className={'ptd-card fs-bank' + (bank.over ? ' over' : '')}>
        <span className="fs-bank-ic"><Icon name={bank.over ? 'shield' : 'checkCircle'} /></span>
        <div className="fs-bank-body">
          <div className="fs-eyebrow">{t('Weekly calorie bank')}</div>
          <div className="ttl">{bank.over ? t('{0} kcal over your 7-day plan', fmtNum(-bank.remaining)) : t('{0} kcal in your 7-day bank', fmtNum(bank.remaining))}</div>
          <div className="muted fs-sub">{bank.over ? t('Go about {0} kcal lighter a day for three days and you are level.', fmtNum(bank.perDay)) : t('Room for a bigger meal: about {0} kcal a day over the next three days.', fmtNum(bank.perDay))}</div>
          <div className="fs-bar" aria-hidden="true"><i style={{ width: Math.round(bank.pct * 100) + '%' }} /></div>
        </div>
      </div>}

      <div className="fs-pair">
        <div className="ptd-card fs-water">
          <span className="fs-water-ic"><Drop /></span>
          <div className="fs-pair-body"><div className="ttl">{fmtNum(water)} {t('ml')}</div><div className="small muted">{t('Water, of {0} L', fmtNum(WATER_GOAL_ML / 1000))}</div></div>
          {water > 0 && <button type="button" className="fs-round" aria-label={t('Take 250 ml off')} onClick={() => drink(-WATER_STEP_ML)}><Icon name="minus" /></button>}
          <button type="button" className="fs-add" aria-label={t('Add 250 ml of water')} onClick={() => drink(WATER_STEP_ML)}>+250</button>
        </div>
        <button type="button" className="ptd-card fs-fast" onClick={() => openSheet(close => <FastSheet close={close} fast={S.ptdFast} state={fast}
          onChange={setFast} />)}>
          <span className="fs-fast-ic"><Icon name="clock" /></span>
          <span className="fs-pair-body">
            <span className="ttl">{fast.plan}</span>
            <span className="small muted">{!fast.running ? t('Start window')
              : fast.done ? t('Fast complete. Eat when you are ready.')
                : t('{0} h {1} min to go', String(hoursMinutes(fast.leftMs).h), String(hoursMinutes(fast.leftMs).m).padStart(2, '0'))}</span>
          </span>
        </button>
      </div>

      <div className="fs-feed-head">
        <h2>{isToday ? t('Logged today') : t('Logged that day')}</h2>
        <Button size="sm" variant="primary" icon="camera" onClick={() => quickLog()}>{t('Log a meal')}</Button>
      </div>
      {meals.length === 0 && <div className="ptd-card fs-state">
        <div className="ttl">{isToday ? t('No meals logged today') : t('No meals logged that day')}</div>
        <div className="muted">{t('A photo takes a few seconds. You check the list, then confirm once.')}</div>
      </div>}
      <ul className="fs-feed">
        {meals.map(m => {
          const thumb = thumbOf(m.id)
          const rated = m.items?.length ? mealHealth(draftFromMeal(m)).score : null
          return <li key={m.id} className="ptd-card fs-meal">
            <button type="button" className="fs-meal-main" onClick={() => openSheet(close => <MealDetail close={close} meal={m} />)}>
              {thumb ? <img src={thumb} alt="" /> : <span className="fs-meal-noimg"><Icon name="utensils" /></span>}
              <span className="fs-meal-body">
                <span className="ttl">{m.title}</span>
                <span className="fs-meal-kcal"><Icon name="flame" />{fmtNum(m.kcal || 0)} {t('kcal')}{rated != null && <em> · {rated}/10</em>}</span>
                <span className="fs-meal-macros">
                  <span><i className="fs-dot p" />{t('P')} {fmtNum(m.protein_g || 0)}{t('g')}</span>
                  <span><i className="fs-dot c" />{t('C')} {fmtNum(m.carbs_g || 0)}{t('g')}</span>
                  <span><i className="fs-dot f" />{t('F')} {fmtNum(m.fat_g || 0)}{t('g')}</span>
                </span>
                <span className="ptd-pill">{provenanceLabel(m.source)}</span>
              </span>
            </button>
            <button type="button" className="fs-round fs-del" aria-label={t('Remove {0}', m.title)} onClick={() => remove(m)}><Icon name="trash" /></button>
            {provenanceOf(m.source) === 'photo' && <div className="fs-chips">
              <span className="lbl2">{t('Cooking fat?')}</span>
              {FAT_CHIPS.map(c => <button type="button" key={c.id} className="fs-chip" onClick={() => addFat(c)}>{chipLabel(c.id)}</button>)}
            </div>}
          </li>
        })}
      </ul>
    </>}
    {!MOBILE && status === 'ready' && <div className="small muted fs-foot">{t('Estimates from photos and words are a guide, not a measurement.')}</div>}
  </div>
}

// A logged meal opened: its ingredient rows as they were confirmed. Read only.
function MealDetail({ meal, close }) {
  const draft = draftFromMeal(meal)
  return <>
    <h3>{meal.title}</h3>
    <span className="ptd-pill violet">{provenanceLabel(meal.source)}</span>
    <ul className="fs-rows read">
      {draft.rows.map(r => <li key={r.id}>
        <div className="fs-row-name"><span>{r.name}</span><span className="small muted">{r.unit === 'g' ? fmtNum(r.qty) + ' ' + t('g') : ''}</span></div>
        <span className="fs-row-kcal">{fmtNum(r.kcal)} {t('kcal')}</span>
      </li>)}
    </ul>
    <div className="fs-totals-macros">
      <span><i className="fs-dot p" />{t('Protein')} <b>{fmtNum(meal.protein_g || 0)}{t('g')}</b></span>
      <span><i className="fs-dot c" />{t('Carbs')} <b>{fmtNum(meal.carbs_g || 0)}{t('g')}</b></span>
      <span><i className="fs-dot f" />{t('Fat')} <b>{fmtNum(meal.fat_g || 0)}{t('g')}</b></span>
    </div>
    <div style={{ height: 12 }} />
    <Button onClick={close}>{t('Close')}</Button>
  </>
}
