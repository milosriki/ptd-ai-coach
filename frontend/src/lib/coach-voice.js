// Option A Chat Voice I/O (STT + manual tap-to-listen TTS) for CoachChat.
//
// Wraps @capgo/capacitor-speech-recognition@8.6.0 + @capacitor-community/text-to-speech@8.0.2
// on native mobile builds, with a clean Web Speech API fallback on desktop/mobile browsers.
// - Auto-play TTS is NEVER invoked automatically (manual tap-to-listen only).
// - Rapid double-tap on Mic is guarded by an internal busy lock.
// - Silence timeout stops cleanly without firing an empty message.
// - Starting a new TTS utterance or unmounting cancels any in-flight utterance immediately.
import { MOBILE } from './mobile.js'

const DEFAULT_SILENCE_MS = 10_000

let sttBusy = false
let sttSession = null
let speakSeq = 0

function webRecognitionCtor(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return null
  return win.SpeechRecognition || win.webkitSpeechRecognition || null
}

function webSynthesis(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return null
  return win.speechSynthesis || null
}

/** True when speech-to-text dictation is available in this runtime. */
export function voiceSupported({ mobile = MOBILE, win = typeof window !== 'undefined' ? window : null } = {}) {
  if (mobile) return true
  return typeof webRecognitionCtor(win) === 'function'
}

/** True when manual tap-to-listen text-to-speech is available in this runtime. */
export function ttsSupported({ mobile = MOBILE, win = typeof window !== 'undefined' ? window : null } = {}) {
  if (mobile) return true
  return !!webSynthesis(win)
}

export function isDictating() {
  return sttBusy
}

export function _resetVoiceForTests() {
  if (sttSession?.timer) clearTimeout(sttSession.timer)
  sttBusy = false
  sttSession = null
  speakSeq = 0
}

function stripMarkdownForSpeech(raw) {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_~#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Start chat-native speech-to-text dictation.
 * Guarded against rapid double-tap; enforces silence timeout; returns `{ ok, busy?, code? }`.
 */
export async function startDictation({
  onPartial,
  onFinal,
  onError,
  onEnd,
  lang = 'en-US',
  silenceTimeoutMs = DEFAULT_SILENCE_MS,
  // Hands-free talk: once words have arrived, end the turn this long after the last of them, so
  // the member's pause sends it. The wait for the first word stays silenceTimeoutMs.
  endOfSpeechMs = 0,
  mobile = MOBILE,
  deps = {},
} = {}) {
  if (sttBusy) return { ok: false, busy: true }
  sttBusy = true

  let finished = false
  let lastText = ''
  let silenceTimer = null
  const handles = []

  const clearHandles = async () => {
    while (handles.length) {
      const h = handles.pop()
      try { await h?.remove?.() } catch { /* already gone */ }
    }
  }

  const cleanup = async ({ emitFinal = false, cancelled = false, reason = 'stopped', error = null } = {}) => {
    if (finished) return
    finished = true
    if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null }
    const active = sttSession
    sttSession = null
    sttBusy = false
    await clearHandles()
    if (active?.stopNative) {
      try { await active.stopNative() } catch { /* ignore stop errors */ }
    }
    const text = lastText.trim()
    if (error) {
      try { onError?.(error) } catch { /* ignore listener error */ }
    } else if (!cancelled && emitFinal && text) {
      try { onFinal?.(text) } catch { /* ignore listener error */ }
    }
    try { onEnd?.({ empty: !text, cancelled, reason, text: cancelled ? '' : text }) } catch { /* ignore */ }
  }

  const armSilence = () => {
    if (silenceTimer) clearTimeout(silenceTimer)
    const wait = lastText.trim() && endOfSpeechMs > 0 ? endOfSpeechMs : silenceTimeoutMs
    if (!(wait > 0)) return
    silenceTimer = setTimeout(() => {
      cleanup({ emitFinal: Boolean(lastText.trim()), reason: 'silence_timeout' })
    }, wait)
  }

  // Native Capacitor path (@capgo/capacitor-speech-recognition)
  if (mobile || deps.SpeechRecognition) {
    let plugin = deps.SpeechRecognition
    try {
      if (!plugin) {
        const mod = await import('@capgo/capacitor-speech-recognition')
        plugin = mod.SpeechRecognition
      }
      if (typeof plugin.available === 'function') {
        const avail = await plugin.available()
        if (avail && avail.available === false) {
          await cleanup({ error: { code: 'unavailable', message: 'Voice dictation is not available on this device.' }, reason: 'error' })
          return { ok: false, code: 'unavailable' }
        }
      }
      let perms = typeof plugin.checkPermissions === 'function' ? await plugin.checkPermissions() : { speechRecognition: 'granted' }
      if (perms?.speechRecognition !== 'granted' && typeof plugin.requestPermissions === 'function') {
        perms = await plugin.requestPermissions()
      }
      if (perms?.speechRecognition && perms.speechRecognition !== 'granted') {
        await cleanup({
          error: { code: 'permission_denied', message: 'Microphone access is off. Enable microphone access in Settings to dictate, or type below.' },
          reason: 'permission_denied'
        })
        return { ok: false, code: 'permission_denied' }
      }

      sttSession = {
        timer: null,
        stopNative: async () => { try { await plugin.stop?.() } catch { /* stopped */ } },
        finish: opts => cleanup(opts),
      }

      if (typeof plugin.addListener === 'function') {
        handles.push(await plugin.addListener('partialResults', ev => {
          if (finished) return
          const match = Array.isArray(ev?.matches) ? String(ev.matches[0] || '').trim() : ''
          if (match) {
            lastText = match
            armSilence()
            onPartial?.(match)
          }
        }))
        handles.push(await plugin.addListener('listeningState', ev => {
          if (finished) return
          if (ev?.status === 'stopped') {
            cleanup({ emitFinal: true, reason: 'ended' })
          }
        }))
        handles.push(await plugin.addListener('error', ev => {
          if (finished) return
          const msg = String(ev?.message || 'Could not capture speech.')
          const denied = /denied|permission|not.?allowed/i.test(msg)
          cleanup({
            error: { code: denied ? 'permission_denied' : 'plugin_error', message: denied ? 'Microphone access is off. Enable it in Settings to dictate, or type below.' : msg },
            reason: 'error',
          })
        }))
      }

      armSilence()
      const startRes = await plugin.start({
        language: lang,
        maxResults: 1,
        partialResults: true,
        popup: false,
        addPunctuation: true,
      })
      if (!finished && Array.isArray(startRes?.matches) && startRes.matches[0]) {
        lastText = String(startRes.matches[0]).trim()
        if (lastText) onPartial?.(lastText)
      }
      return { ok: true }
    } catch (e) {
      const msg = String(e?.message || 'Voice dictation failed.')
      const denied = /denied|permission|not.?allowed/i.test(msg)
      await cleanup({
        error: { code: denied ? 'permission_denied' : 'plugin_error', message: denied ? 'Microphone access is off. Enable it in Settings to dictate, or type below.' : msg },
        reason: 'error',
      })
      return { ok: false, code: denied ? 'permission_denied' : 'plugin_error' }
    }
  }

  // Web Speech API fallback
  const Ctor = deps.SpeechRecognitionCtor || webRecognitionCtor()
  if (typeof Ctor !== 'function') {
    await cleanup({ error: { code: 'unavailable', message: 'Voice dictation is not supported in this browser.' }, reason: 'error' })
    return { ok: false, code: 'unavailable' }
  }

  try {
    const rec = new Ctor()
    rec.lang = lang
    rec.interimResults = true
    rec.continuous = true
    rec.maxAlternatives = 1

    sttSession = {
      timer: null,
      stopNative: () => { try { rec.stop?.() } catch { /* already stopped */ } },
      finish: opts => cleanup(opts),
    }

    rec.onresult = ev => {
      if (finished) return
      let full = ''
      for (let i = 0; i < (ev?.results?.length || 0); i++) {
        full += (ev.results[i]?.[0]?.transcript || '')
      }
      const trimmed = full.trim()
      if (trimmed) {
        lastText = trimmed
        armSilence()
        onPartial?.(trimmed)
      }
    }
    rec.onerror = ev => {
      if (finished) return
      const errCode = String(ev?.error || 'unknown')
      if (errCode === 'no-speech') {
        cleanup({ emitFinal: Boolean(lastText.trim()), reason: 'silence_timeout' })
        return
      }
      if (errCode === 'aborted') {
        cleanup({ cancelled: true, reason: 'cancelled' })
        return
      }
      const denied = errCode === 'not-allowed' || errCode === 'service-not-allowed'
      cleanup({
        error: {
          code: denied ? 'permission_denied' : 'speech_error',
          message: denied ? 'Microphone access is off. Enable it in Settings to dictate, or type below.' : 'Voice dictation interrupted. You can type below.'
        },
        reason: 'error'
      })
    }
    rec.onend = () => {
      if (!finished) cleanup({ emitFinal: Boolean(lastText.trim()), reason: 'ended' })
    }

    armSilence()
    rec.start()
    return { ok: true }
  } catch (e) {
    await cleanup({ error: { code: 'speech_error', message: e?.message || 'Voice dictation could not start.' }, reason: 'error' })
    return { ok: false, code: 'speech_error' }
  }
}

/** Stop active dictation cleanly and deliver any captured partial/final text to the composer. */
export async function stopDictation() {
  if (!sttSession) return
  await sttSession.finish({ emitFinal: true, cancelled: false, reason: 'stopped' })
}

/** Cancel active dictation cleanly and discard partial speech. */
export async function cancelDictation() {
  if (!sttSession) return
  await sttSession.finish({ emitFinal: false, cancelled: true, reason: 'cancelled' })
}

/** Stop any active TTS utterance immediately. */
export async function stopSpeaking({ mobile = MOBILE, deps = {} } = {}) {
  speakSeq += 1
  if (mobile || deps.TextToSpeech) {
    try {
      const plugin = deps.TextToSpeech || (await import('@capacitor-community/text-to-speech')).TextToSpeech
      await plugin.stop?.()
    } catch { /* already stopped */ }
    return
  }
  try {
    const synth = deps.speechSynthesis || webSynthesis()
    synth?.cancel?.()
  } catch { /* ignore */ }
}

/**
 * Manually read a single Coach reply aloud. Auto-play is never used.
 * Cancels any prior utterance before starting so tapping a second bubble transitions cleanly.
 */
export async function speakText(rawText, { onEnd, onError, lang = 'en-US', mobile = MOBILE, deps = {} } = {}) {
  const clean = stripMarkdownForSpeech(rawText)
  if (!clean) {
    onEnd?.()
    return { ok: false, empty: true }
  }
  await stopSpeaking({ mobile, deps })
  const mySeq = ++speakSeq

  if (mobile || deps.TextToSpeech) {
    try {
      const plugin = deps.TextToSpeech || (await import('@capacitor-community/text-to-speech')).TextToSpeech
      await plugin.speak({
        text: clean,
        lang,
        rate: 1.0,
        pitch: 1.0,
        volume: 1.0,
      })
      if (mySeq === speakSeq) onEnd?.()
      return { ok: true }
    } catch (e) {
      if (mySeq !== speakSeq) return { ok: false, cancelled: true }
      onError?.({ code: 'tts_error', message: e?.message || 'Audio unavailable' })
      return { ok: false, code: 'tts_error' }
    }
  }

  const synth = deps.speechSynthesis || webSynthesis()
  const Utterance = deps.SpeechSynthesisUtterance || (typeof window !== 'undefined' ? window.SpeechSynthesisUtterance : null)
  if (!synth || typeof Utterance !== 'function') {
    onError?.({ code: 'unavailable', message: 'Audio unavailable' })
    return { ok: false, code: 'unavailable' }
  }

  return new Promise(resolve => {
    try {
      const u = new Utterance(clean)
      u.lang = lang
      u.rate = 1.0
      u.onend = () => {
        if (mySeq === speakSeq) onEnd?.()
        resolve({ ok: true })
      }
      u.onerror = ev => {
        if (mySeq !== speakSeq || ev?.error === 'canceled' || ev?.error === 'interrupted') {
          resolve({ ok: false, cancelled: true })
          return
        }
        onError?.({ code: 'tts_error', message: 'Audio unavailable' })
        resolve({ ok: false, code: 'tts_error' })
      }
      synth.speak(u)
    } catch (e) {
      if (mySeq === speakSeq) onError?.({ code: 'tts_error', message: e?.message || 'Audio unavailable' })
      resolve({ ok: false, code: 'tts_error' })
    }
  })
}
