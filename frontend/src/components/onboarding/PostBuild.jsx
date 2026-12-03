// Screens 8 to 12, shown once the plan request has gone out: the loader while the Coach builds
// the first week, the daily blueprint (editable), two things to try on sample data, the
// commitment, and what happens next. Nothing here is needed for the plan itself, so leaving
// early loses nothing: the plan is already on its way and waits in the Coach.
import { knownTrial } from '../../lib/ptd-trial.js'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { t } from '../../lib/i18n.js'
import { vibrate } from '../../lib/sound.js'
import { IS_APPLE, setMemberTargets } from '../../lib/api.js'
import { MOBILE } from '../../lib/mobile.js'
import { CELEBRATION_SPARKS } from '../../lib/particles.js'
import { COACHES, coachOf, coachPortrait } from '../../lib/ptd-coaches.js'
import {
  CALIBRATION_MS, CHECKPOINTS, HIDDEN_FAT_CHIPS, SAMPLE_MEAL, SAMPLE_SESSION, TIER_MINUTES,
  adjustBlueprint, checkpointsDone, computeBlueprint, holdState, hotelSwap, mealTotals, pulseMs, trialPlan,
} from '../../lib/onboarding-v2.js'
import CoachOrb from '../CoachOrb.jsx'
import ParticleBurst from '../ParticleBurst.jsx'
import Icon from '../Icon.jsx'
import { Button } from '../ui.jsx'
import { CountUp, NumStepper, ProgressRing, brandAsset, reduceMotion } from './bits.jsx'
import { TIER_TEXT } from './Tiers.jsx'

export const POST_STEPS = ['calibrate', 'blueprint', 'aha', 'commit', 'reassure']
// The three stops of each screen's aura (the layer is drawn by the intake's own stylesheet).
const AURA = {
  calibrate: ['#e8f3fc', '#f3efff', '#faf9ff'],
  blueprint: ['#e8f3fc', '#f3efff', '#faf9ff'],
  aha: ['#f6f6fc', '#f8f8fd', '#ffffff'],
  commit: ['#ece4ff', '#f6edff', '#fff2ea'],
  reassure: ['#bbe3fc', '#e7f5fe', '#f8fafc'],
}

export default function PostBuild({ m, saveM, profile, config, onDone, guest = false }) {
  const [at, setAt] = useState(0)
  const [ready, setReady] = useState(false)
  const [burst, setBurst] = useState(0)
  const key = POST_STEPS[at]
  const coach = coachOf(m.coach)
  // Worked out once, from the answers as they stood when the plan was asked for.
  const base = useMemo(() => computeBlueprint({ sex: m.sex, age: m.age, heightCm: m.heightCm, weightKg: m.weightKg, goal: profile.goal, daysPerWeek: profile.daysPerWeek }), []) // eslint-disable-line react-hooks/exhaustive-deps
  const own = m.targets?.kcal ? { kcal: m.targets.kcal, protein_g: m.targets.protein_g, carbs_g: m.targets.carbs_g, fat_g: m.targets.fat_g } : null
  const [bp, setBp] = useState(() => own ? { ...base, ...own } : base)
  const saveTargets = next => saveM({ targets: { kcal: next.kcal, protein_g: next.protein_g, carbs_g: next.carbs_g, fat_g: next.fat_g, at: Date.now() } })
  // The numbers as first worked out, unless the member already has their own: shown again (a
  // remount, or after signing in), the blueprint must not put the defaults over their edits.
  useEffect(() => { if (!m.targets?.kcal) saveTargets(base) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const edit = (field, dir) => { const next = adjustBlueprint(bp, field, dir); if (next !== bp) { setBp(next); saveTargets(next) } }

  const body = useRef(null)
  const shown = useRef(at)
  useLayoutEffect(() => {
    if (shown.current === at) return
    shown.current = at
    body.current?.querySelector('h1')?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [at])

  const committed = !!m.commitAt
  const commit = () => {
    if (committed) return
    saveM({ commitAt: Date.now() })
    setBurst(n => n + 1)
    vibrate([30, 40, 60])
  }
  const last = at === POST_STEPS.length - 1
  // The Food room counts against the numbers the member has just seen: they go to the food
  // service as the member moves on from the blueprint. An estimate the member can change there
  // any time; a service that cannot be reached leaves its own numbers and holds nothing up.
  const sendTargets = () => {
    // Before sign-in there is no account to send them to: CoachIntake sends the saved ones after it.
    if (guest) return
    Promise.resolve()
      .then(() => setMemberTargets({ kcal: bp.kcal, protein_g: bp.protein_g, carbs_g: bp.carbs_g, fat_g: bp.fat_g }))
      .catch(() => {})
  }
  const next = () => {
    if (key === 'blueprint') sendTargets()
    return last ? onDone() : setAt(at + 1)
  }
  const primary = key === 'commit' && !committed ? commit : next
  const label = key === 'calibrate' ? t('See my blueprint') : key === 'blueprint' ? t('Looks right')
    : key === 'commit' && !committed ? t('Tap or hold to commit') : last ? t('Open my plan') : t('Continue')
  const aura = AURA[key]

  return (
    <div className="narrow ob member-intake ob2 ob2-post has-aura" data-intake-step={key} style={{ '--ob2-a': aura[0], '--ob2-b': aura[1], '--ob2-c': aura[2] }}>
      <div className="ob2-aura" aria-hidden="true" />
      <div className="ob-top">
        {at > 0 ? <button className="iconbtn" onClick={() => setAt(at - 1)} aria-label={t('Back')}><Icon name="chevronLeft" /></button> : <span style={{ width: 44 }} />}
        <div className="ob-dots" role="progressbar" aria-label={t('Progress')} aria-valuemin={0} aria-valuemax={POST_STEPS.length} aria-valuenow={at + 1}>
          {POST_STEPS.map((s, i) => <span key={s} className={'ob-dot' + (i === at ? ' on' : i < at ? ' done' : '')} />)}
        </div>
        {!last && key !== 'calibrate' ? <button className="ob-skip" onClick={next}>{t('Skip')}</button> : <span style={{ width: 44 }} />}
      </div>

      <div className="ob-body" ref={body}>
        {key === 'calibrate' && <Calibration tier={m.tier} onReady={() => setReady(true)} />}
        {key === 'blueprint' && <Blueprint name={m.name} coach={coach} bp={bp} onEdit={edit} tier={m.tier}
          onCoach={id => saveM({ coach: id })} onTier={min => saveM({ tier: min })} />}
        {key === 'aha' && <AhaSandbox />}
        {key === 'commit' && <Commitment name={m.name} committed={committed} onCommit={commit} burst={burst} />}
        {key === 'reassure' && <Reassurance coach={coach} trial={trialPlan(knownTrial()?.days)} />}
      </div>

      <div className="ob-foot">
        <Button variant="primary" style={{ flex: 1 }} disabled={key === 'calibrate' && !ready} onClick={primary}>{label}</Button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ 8: the calibration -- */

function Calibration({ tier, onReady }) {
  const [p, setP] = useState(() => (reduceMotion() ? 1 : 0))
  useEffect(() => {
    if (p >= 1 || typeof requestAnimationFrame !== 'function') { setP(1); onReady(); return }
    const start = performance.now()
    let raf = 0
    const tick = now => {
      const k = Math.min(1, (now - start) / CALIBRATION_MS)
      setP(k)
      if (k < 1) raf = requestAnimationFrame(tick); else onReady()
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const done = checkpointsDone(p)
  const lines = {
    energy: t('Working out your daily energy and protein'),
    sessions: t('Fitting your sessions to {0} minutes', String(tier)),
    fat: t('Loading the hidden cooking fat check'),
    shields: t('Adding your 2 streak shields'),
  }
  return <>
    <h1 tabIndex={-1} className="ob-h ob2-serif ob2-center">{t('Building your blueprint')}</h1>
    <p className="ob-p ob2-center">{t('Your Coach is putting your first week together while this loads.')}</p>
    <div className="ob2-calib" role="progressbar" aria-label={t('Progress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}>
      <ProgressRing progress={p} size={148} stroke={12} live><b className="ob2-pct">{Math.round(p * 100)}%</b></ProgressRing>
    </div>
    <ul className="ob2-checks">
      {CHECKPOINTS.map((c, i) => <li key={c} className={i < done ? 'done' : ''}><Icon name={i < done ? 'checkCircle' : 'clock'} /><span>{lines[c]}</span></li>)}
    </ul>
    <figure className="ob2-founder">
      <img src={brandAsset('ptd_founder_milos.jpg')} width="72" height="92" alt="" />
      <figcaption>
        <b>{t('Milos, PTD founder')}</b>
        <span className="ob2-rating"><Icon name="starFill" />{t('5.0 Google rating, Dubai')}</span>
        {/* The proof line as the owner approved it. Not a quotation: nothing here is put in his mouth. */}
        <span className="ob2-founder-line">{t('11,732+ Dubai clients coached since 2018')}</span>
      </figcaption>
    </figure>
  </>
}

/* -------------------------------------------------------------------- 9: the blueprint -- */

function Blueprint({ name, coach, bp, onEdit, tier, onCoach, onTier }) {
  const macros = [
    ['protein_g', t('Protein'), 'protein'],
    ['carbs_g', t('Carbs'), 'carbs'],
    ['fat_g', t('Fat'), 'fat'],
  ]
  return <>
    <div className="ob-eyebrow">{t('Your blueprint is ready')}</div>
    <h1 tabIndex={-1} className="ob-h ob2-serif">{name ? t('Welcome, {0}.', name) : t('Welcome.')}</h1>
    <p className="ob-p">{t('Set with {0}. Change anything in one tap.', coach.name)}</p>
    <div className="ptd-card ob2-bp">
      <div className="ob2-bp-k" role="group" aria-labelledby="ob2-kcal-l">
        <span className="ob2-bp-l" id="ob2-kcal-l">{t('Daily calories')}</span>
        <button type="button" className="ob2-step-b" aria-label={t('Less: {0}', t('Daily calories'))} onClick={() => onEdit('kcal', -1)}><Icon name="minus" /></button>
        <output className="ob2-bp-n" aria-live="polite"><CountUp value={bp.kcal} /><small> kcal</small></output>
        <button type="button" className="ob2-step-b" aria-label={t('More: {0}', t('Daily calories'))} onClick={() => onEdit('kcal', 1)}><Icon name="plus" /></button>
      </div>
      {macros.map(([field, label, tone]) => (
        <div key={field} className={'ob2-macro ' + tone}>
          <i className="ob2-dot" aria-hidden="true" />
          <NumStepper id={'ob2-' + field} label={label} unit="g" value={<CountUp value={bp[field]} />} onStep={d => onEdit(field, d)} />
        </div>
      ))}
      <p className="ob2-fine">{t('The calories are always the three added up: 4 per gram of protein and carbs, 9 per gram of fat.')}</p>
    </div>
    <div className="ob-group" role="radiogroup" aria-labelledby="ob2-bpc-l">
      <div className="ob-sub ob-sub-first" id="ob2-bpc-l">{t('Your coach')}</div>
      <div className="ob2-coach-row small">
        {COACHES.map(c => (
          <button key={c.id} type="button" role="radio" aria-checked={c.id === coach.id} className={'ob2-face' + (c.id === coach.id ? ' on' : '')} style={{ '--ob2-ink': c.ink }} onClick={() => onCoach(c.id)}>
            <img src={coachPortrait(c)} width="44" height="44" alt="" /><span>{c.name}</span>
          </button>
        ))}
      </div>
    </div>
    <div className="ob-group" role="group" aria-labelledby="ob2-bpt-l">
      <div className="ob-sub ob-sub-first" id="ob2-bpt-l">{t('Your default session')}</div>
      <div className="ob2-pills">
        {TIER_MINUTES.map(min => <button key={min} type="button" className={'ob2-pillb' + (tier === min ? ' on' : '')} aria-pressed={tier === min} onClick={() => onTier(min)}>{TIER_TEXT[min]()[0]}</button>)}
      </div>
    </div>
    <p className="ob2-note">{t('An estimate from your age, height, weight and training days. It is not medical advice.')}</p>
  </>
}

/* ------------------------------------------------------------------ 10: try it on a sample -- */

const INGREDIENT_TEXT = {
  chicken: () => t('Grilled chicken breast'), quinoa: () => t('Quinoa'), greens: () => t('Broccoli and sprouts'), avocado: () => t('Avocado'),
}
const CHIP_TEXT = { oil: () => t('Oil'), butter: () => t('Butter'), sauce: () => t('Sauce') }
const EXERCISE_TEXT = {
  bench: () => t('Barbell Bench Press'), row: () => t('Cable Row'), squat: () => t('Goblet Squat'), press: () => t('Overhead Press'),
  inclineDb: () => t('Incline Dumbbell Press'), oneArmDb: () => t('Single-Arm Dumbbell Row'),
}

function AhaSandbox() {
  const [tab, setTab] = useState('meal')
  const [chips, setChips] = useState([])
  const [swapped, setSwapped] = useState(false)
  const total = mealTotals(SAMPLE_MEAL, chips)
  const hotel = useMemo(() => hotelSwap(SAMPLE_SESSION), [])
  const session = swapped ? hotel.session : SAMPLE_SESSION
  const toggle = id => setChips(c => (c.includes(id) ? c.filter(x => x !== id) : [...c, id]))
  const tabs = [['meal', t('Meal scan')], ['hotel', t('Hotel swap')]]
  return <>
    <div className="ob-eyebrow">{t('Try it first')}</div>
    <h1 tabIndex={-1} className="ob-h ob2-serif">{t('Two things you will use every day')}</h1>
    <p className="ob2-sample"><span className="ptd-pill violet">{t('A sample plate and session, not your data')}</span></p>
    <div className="ob2-tabs" role="tablist" aria-label={t('What to try')}>
      {tabs.map(([id, label]) => <button key={id} type="button" role="tab" id={'ob2-tab-' + id} aria-selected={tab === id} aria-controls={'ob2-panel-' + id} className={'ob2-tab' + (tab === id ? ' on' : '')} onClick={() => setTab(id)}>{label}</button>)}
    </div>
    {tab === 'meal' && <div className="ptd-card ob2-meal" role="tabpanel" id="ob2-panel-meal" aria-labelledby="ob2-tab-meal">
      <div className="ob2-meal-pic">
        <img src={brandAsset('meal_chicken_bowl.jpg')} width="720" height="720" alt={t('A bowl of grilled chicken, quinoa, greens and avocado.')} />
        <span className="ob2-prov">{t('Photo estimate, editable')}</span>
      </div>
      <div className="ob2-meal-h">
        <b>{t('Grilled chicken and quinoa bowl')}</b>
        <output className="ob2-meal-k" aria-live="polite">{total.kcal} kcal</output>
      </div>
      <p className="ob2-meal-m">{t('Protein')} {total.protein_g} g · {t('Carbs')} {total.carbs_g} g · {t('Fat')} {total.fat_g} g</p>
      <ul className="ob2-rows">
        {SAMPLE_MEAL.map(r => <li key={r.id}><span>{INGREDIENT_TEXT[r.id]()}</span><span className="dim">{r.grams} g</span><span>{r.kcal} kcal</span></li>)}
        {HIDDEN_FAT_CHIPS.filter(c => chips.includes(c.id)).map(c => <li key={c.id} className="added"><span>{CHIP_TEXT[c.id]()}</span><span className="dim">{t('added')}</span><span>{c.kcal} kcal</span></li>)}
      </ul>
      <div className="ob2-fatchips" role="group" aria-label={t('Hidden cooking fat')}>
        {HIDDEN_FAT_CHIPS.map(c => <button key={c.id} type="button" className={'ob2-fat' + (chips.includes(c.id) ? ' on' : '')} aria-pressed={chips.includes(c.id)} onClick={() => toggle(c.id)}>+{CHIP_TEXT[c.id]()} +{c.kcal}</button>)}
      </div>
      <p className="ob2-fine">{t('A photo cannot see cooking fat. Add a spoonful in one tap.')}</p>
    </div>}
    {tab === 'hotel' && <div className="ptd-card ob2-hotel" role="tabpanel" id="ob2-panel-hotel" aria-labelledby="ob2-tab-hotel">
      <div className="ob2-meal-h">
        <b>{swapped ? t('Upper body, hotel gym') : t('Upper body, full gym')}</b>
        <span className="ob2-meal-k">{swapped ? hotel.minutes : 45} {t('min')}</span>
      </div>
      <ul className="ob2-rows">
        {session.map(e => <li key={e.id}><span>{EXERCISE_TEXT[e.id]()}</span><span className="dim" /><span>{e.sets} × {e.reps}</span></li>)}
      </ul>
      {swapped
        ? <div className="ob2-diff" role="status">
            <b>{t('Fitted to 20 minutes with dumbbells')}</b>
            <ul>
              {hotel.diff.map(d => <li key={d.from}>{d.kind === 'swap' ? t('{0} becomes {1}', EXERCISE_TEXT[d.from](), EXERCISE_TEXT[d.to]()) : t('Left out today: {0}', EXERCISE_TEXT[d.from]())}</li>)}
            </ul>
            <Button size="sm" icon="undo" onClick={() => setSwapped(false)}>{t('Undo')}</Button>
          </div>
        : <Button variant="tinted" icon="swap" onClick={() => setSwapped(true)}>{t('Only 20 min in a hotel gym')}</Button>}
    </div>}
  </>
}

/* ------------------------------------------------------------------ 11: the commitment -- */

function Commitment({ name, committed, onCommit, burst }) {
  const [progress, setProgress] = useState(0)
  const hold = useRef(null)
  const stop = () => {
    if (!hold.current) return
    cancelAnimationFrame(hold.current.raf)
    hold.current = null
    setProgress(0)
  }
  useEffect(() => () => { if (hold.current) cancelAnimationFrame(hold.current.raf) }, [])
  const begin = () => {
    if (committed || hold.current || typeof requestAnimationFrame !== 'function') return
    const h = hold.current = { start: performance.now(), raf: 0, buzz: 0 }
    const tick = now => {
      const st = holdState(now - h.start)
      setProgress(st.progress)
      if (now - h.buzz >= 110) { h.buzz = now; vibrate(pulseMs(st.intensity)) }
      if (st.done) { hold.current = null; onCommit(); return }
      h.raf = requestAnimationFrame(tick)
    }
    h.raf = requestAnimationFrame(tick)
  }
  const isKey = e => e.key === ' ' || e.key === 'Enter'
  return <>
    <div className="ob-eyebrow ob2-center">{t('Your moment')}</div>
    <h1 tabIndex={-1} className="ob-h ob2-serif ob2-center">{name ? t('I, {0}, commit to showing up for my health.', name) : t('I commit to showing up for my health.')}</h1>
    <p className="ob-p ob2-center">{committed ? t('Committed. See you at your first session.') : t('Press and hold for one second, or use the button below.')}</p>
    <div className="ob2-hold-wrap ptd-burst-host">
      <button type="button" className={'ob2-hold' + (committed ? ' done' : '')} aria-label={committed ? t('Committed') : t('Hold for one second to commit')}
        onPointerDown={e => { try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch { /* no capture here */ } begin() }}
        onPointerUp={stop} onPointerCancel={stop}
        onKeyDown={e => { if (isKey(e) && !e.repeat) { e.preventDefault(); begin() } }}
        onKeyUp={e => { if (isKey(e)) stop() }}
        onBlur={stop} onContextMenu={e => e.preventDefault()}>
        <ProgressRing progress={committed ? 1 : progress} size={168} stroke={8} live>
          <span className="ob2-hold-in"><Icon name={committed ? 'check' : 'heart'} /><b>{committed ? t('Committed') : t('Hold')}</b></span>
        </ProgressRing>
      </button>
      <ParticleBurst burstKey={burst} count={CELEBRATION_SPARKS} />
    </div>
    <p className="ob2-note ob2-center">{t('Built for consistency, not perfection.')}</p>
  </>
}

/* ----------------------------------------------------------------- 12: what happens next -- */

// The trial lines show only for a trial the App Store really grants this Apple ID (read by the
// paywall from RevenueCat, lib/ptd-trial.js), never from a server setting; the reminder they
// promise is scheduled from the subscription's own end date when the trial starts.
function Reassurance({ coach, trial }) {
  const isIosApp = MOBILE && (IS_APPLE || globalThis.Capacitor?.getPlatform?.() === 'ios')
  const access = [t('Today'), t('Full access to your coach, food and training.'), 'bolt']
  const shields = [t('2 streak shields included'), t('A missed day uses a shield, not your streak.'), 'shield']
  const rows = trial
    ? [access, [t('Day {0}', String(trial.reminderDay)), t('A reminder 24 hours before your trial ends.'), 'bell'], shields]
    : [access, [t('Cancel any time'), isIosApp ? t('In Apple ID Account Settings.') : t('In Apple Subscriptions or your web billing portal.'), 'calendar'], shields]
  return <>
    <div className="ob2-orb-row"><CoachOrb colors={coach.orb} size={72} /></div>
    <div className="ob-eyebrow ob2-center">{trial ? t('No payment due now') : t('You are in')}</div>
    <h1 tabIndex={-1} className="ob-h ob2-serif ob2-center">{trial ? t('Start today, pay nothing yet.') : t('Everything is ready for you.')}</h1>
    <ol className="ob2-timeline">
      {rows.map(([title, sub, icon]) => <li key={title}><span className="ob2-tl-ic"><Icon name={icon} /></span><div><b>{title}</b><span>{sub}</span></div></li>)}
    </ol>
    <p className="ob2-note ob2-center">{t('{0} is waiting with your first week.', coach.name)}</p>
  </>
}
