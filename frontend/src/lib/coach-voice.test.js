// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  voiceSupported,
  ttsSupported,
  startDictation,
  stopDictation,
  cancelDictation,
  speakText,
  stopSpeaking,
  _resetVoiceForTests,
} from './coach-voice.js'

function mockSpeechPlugin({ permission = 'granted', available = true } = {}) {
  const listeners = {}
  return {
    listeners,
    available: vi.fn(async () => ({ available })),
    checkPermissions: vi.fn(async () => ({ speechRecognition: permission })),
    requestPermissions: vi.fn(async () => ({ speechRecognition: permission })),
    start: vi.fn(async () => ({ matches: [] })),
    stop: vi.fn(async () => {}),
    addListener: vi.fn(async (name, fn) => {
      listeners[name] = fn
      return { remove: vi.fn(() => { delete listeners[name] }) }
    }),
  }
}

beforeEach(() => {
  _resetVoiceForTests()
})

afterEach(() => {
  _resetVoiceForTests()
  vi.useRealTimers()
})

describe('lib/coach-voice', () => {
  it('detects support on native mobile and browser SpeechRecognition / speechSynthesis', () => {
    expect(voiceSupported({ mobile: true })).toBe(true)
    expect(voiceSupported({ mobile: false, win: {} })).toBe(false)
    expect(voiceSupported({ mobile: false, win: { webkitSpeechRecognition: function () {} } })).toBe(true)
    expect(ttsSupported({ mobile: true })).toBe(true)
    expect(ttsSupported({ mobile: false, win: {} })).toBe(false)
    expect(ttsSupported({ mobile: false, win: { speechSynthesis: {} } })).toBe(true)
  })

  it('guards rapid double-tap via busy lock and preserves partial transcript on Stop', async () => {
    const plugin = mockSpeechPlugin()
    const onPartial = vi.fn()
    const onFinal = vi.fn()
    const onEnd = vi.fn()

    const first = await startDictation({ mobile: true, deps: { SpeechRecognition: plugin }, onPartial, onFinal, onEnd })
    const second = await startDictation({ mobile: true, deps: { SpeechRecognition: plugin }, onPartial, onFinal, onEnd })
    expect(first).toEqual({ ok: true })
    expect(second).toEqual({ ok: false, busy: true })
    expect(plugin.start).toHaveBeenCalledTimes(1)

    plugin.listeners.partialResults({ matches: ['Swap back squats for leg press'] })
    expect(onPartial).toHaveBeenCalledWith('Swap back squats for leg press')

    await stopDictation()
    expect(onFinal).toHaveBeenCalledWith('Swap back squats for leg press')
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ empty: false, cancelled: false }))
    expect(plugin.stop).toHaveBeenCalledTimes(1)
  })

  it('handles denied mic permission cleanly and unlocks for subsequent attempts', async () => {
    const plugin = mockSpeechPlugin({ permission: 'denied' })
    const onError = vi.fn()
    const onEnd = vi.fn()

    const r = await startDictation({ mobile: true, deps: { SpeechRecognition: plugin }, onError, onEnd })
    expect(r).toEqual({ ok: false, code: 'permission_denied' })
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'permission_denied' }))
    expect(onEnd).toHaveBeenCalled()
    expect(plugin.start).not.toHaveBeenCalled()

    // Lock was released so a second try after permission granted works cleanly.
    const granted = mockSpeechPlugin({ permission: 'granted' })
    const r2 = await startDictation({ mobile: true, deps: { SpeechRecognition: granted } })
    expect(r2).toEqual({ ok: true })
    await cancelDictation()
  })

  it('stops cleanly on silence timeout without firing empty onFinal', async () => {
    vi.useFakeTimers()
    const plugin = mockSpeechPlugin()
    const onFinal = vi.fn()
    const onEnd = vi.fn()

    await startDictation({
      mobile: true,
      silenceTimeoutMs: 5000,
      deps: { SpeechRecognition: plugin },
      onFinal,
      onEnd,
    })

    await vi.advanceTimersByTimeAsync(5000)
    expect(plugin.stop).toHaveBeenCalledTimes(1)
    expect(onFinal).not.toHaveBeenCalled()
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ empty: true, reason: 'silence_timeout' }))
  })

  it('discards partial speech when cancelled', async () => {
    const plugin = mockSpeechPlugin()
    const onFinal = vi.fn()
    const onEnd = vi.fn()

    await startDictation({ mobile: true, deps: { SpeechRecognition: plugin }, onFinal, onEnd })
    plugin.listeners.partialResults({ matches: ['Do not send this'] })
    await cancelDictation()

    expect(onFinal).not.toHaveBeenCalled()
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ cancelled: true, text: '' }))
  })

  it('cancels prior TTS utterance when tapping a second bubble and on unmount stopSpeaking', async () => {
    let resolveFirst
    const tts = {
      stop: vi.fn(async () => {}),
      speak: vi.fn()
        .mockImplementationOnce(() => new Promise(res => { resolveFirst = res }))
        .mockImplementationOnce(async () => {}),
    }

    const firstEnd = vi.fn()
    const secondEnd = vi.fn()
    const p1 = speakText('First reply', { mobile: true, deps: { TextToSpeech: tts }, onEnd: firstEnd })
    const p2 = speakText('Second reply', { mobile: true, deps: { TextToSpeech: tts }, onEnd: secondEnd })

    await p2
    resolveFirst()
    await p1

    expect(tts.stop).toHaveBeenCalledTimes(2)
    expect(firstEnd).not.toHaveBeenCalled()
    expect(secondEnd).toHaveBeenCalledTimes(1)

    await stopSpeaking({ mobile: true, deps: { TextToSpeech: tts } })
    expect(tts.stop).toHaveBeenCalledTimes(3)
  })

  // Hands-free talk: a turn ends shortly after the member stops speaking, while the wait for them
  // to start stays long. Without endOfSpeechMs nothing changes.
  it('ends a spoken turn endOfSpeechMs after the last words, but waits silenceTimeoutMs for the first', async () => {
    vi.useFakeTimers()
    const plugin = mockSpeechPlugin()
    const onEnd = vi.fn()
    await startDictation({ mobile: true, deps: { SpeechRecognition: plugin }, onEnd, silenceTimeoutMs: 8000, endOfSpeechMs: 1500 })
    await vi.advanceTimersByTimeAsync(1500)
    expect(onEnd).not.toHaveBeenCalled()
    plugin.listeners.partialResults({ matches: ['how long should I rest'] })
    await vi.advanceTimersByTimeAsync(1400)
    expect(onEnd).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ text: 'how long should I rest', empty: false, reason: 'silence_timeout' }))
  })

  it('still ends an empty turn after silenceTimeoutMs when nothing was said', async () => {
    vi.useFakeTimers()
    const plugin = mockSpeechPlugin()
    const onEnd = vi.fn()
    await startDictation({ mobile: true, deps: { SpeechRecognition: plugin }, onEnd, silenceTimeoutMs: 8000, endOfSpeechMs: 1500 })
    await vi.advanceTimersByTimeAsync(8000)
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ empty: true }))
  })
})
