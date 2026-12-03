// The quiet row under every piece of Coach output: when it was written, Listen, and an overflow
// with Copy and "Report AI response" (Google Play's AI-generated content policy; AGENTS.md). The
// chat (views/CoachChat.jsx) and the Today brief (components/today/CoachBrief.jsx) both use it, so
// a member reports a daily brief exactly as they report a chat reply, through POST
// /api/coach/report. Reporting is never gated by the voice setting: only Listen is.
import { useEffect, useState } from 'react'
import { t } from '../lib/i18n.js'
import { fmtChatTimestamp } from '../lib/format.js'
import { DEMO } from '../lib/demo.js'
import { api } from '../lib/api.js'
import Icon from './Icon.jsx'
import { Button, Row } from './ui.jsx'
import '../coach.css'

export const REPORT_REASONS = [
  { value: 'unsafe', label: 'Unsafe advice' },
  { value: 'wrong_exercise', label: 'Wrong exercise' },
  { value: 'off_topic', label: 'Off-topic' },
  { value: 'other', label: 'Other' },
]

export function copyTextToClipboard(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      return navigator.clipboard.writeText(text).then(() => true, () => false)
    }
  } catch { /* fallback below */ }
  return Promise.resolve(false)
}

/** The overflow sheet: Copy (when there is text) and Report AI response. `onFlagged` runs after a
 *  report is accepted. `openSheet` and `toast` are the caller's (store/useUI.js). */
export function openCoachOverflow({ openSheet, toast, chatId, id, snippet, messageId = '', onFlagged }) {
  const invoker = typeof document !== 'undefined' ? document.activeElement : null
  openSheet(close => <div className="chat-menu">
    <h3>{t('Coach reply')}</h3>
    <div className="sect-b">
      {!!snippet && (
        <Row icon="copy" iconTint="var(--acc)" title={t('Copy reply')} onClick={async () => {
          const copied = await copyTextToClipboard(snippet)
          close()
          toast(copied ? t('Copied') : t('Could not copy'))
        }} />
      )}
      <Row icon="flag" iconTint="var(--red)" title={t('Report AI response')} onClick={() => {
        close()
        openSheet(closeReport => (
          <ReportCoachSheet
            chatId={chatId}
            messageId={messageId || id}
            snippet={snippet}
            invoker={invoker}
            close={closeReport}
            onFlagged={() => { onFlagged?.(); toast(t('Flagged for review')) }}
          />
        ))
      }} />
    </div>
    <div style={{ height: 10 }} />
  </div>)
}

export function OutputMeta({ outputId, at, speakable, snippet, messageId = '', isChatMessage = false, flagged = false, actions }) {
  if (!actions) return at ? <div className="msg-t">{fmtChatTimestamp(at)}</div> : null
  const isSpeaking = actions.speakingId === outputId
  return (
    <div className="coach-meta">
      <div className="coach-meta-left">
        {at && <span className="msg-t">{fmtChatTimestamp(at)}</span>}
        {flagged && <span className="coach-flagged">{t('Flagged')}</span>}
      </div>
      <div className="coach-meta-right">
        {actions.canListen && !!speakable && (
          <button
            type="button"
            className={'coach-meta-btn' + (isSpeaking ? ' on' : '')}
            aria-label={isSpeaking ? t('Stop reading aloud') : t('Listen to reply')}
            aria-pressed={isSpeaking}
            onClick={() => actions.toggleSpeak(outputId, speakable)}
          >
            <Icon name={isSpeaking ? 'stop' : 'speaker'} />
          </button>
        )}
        <button
          type="button"
          className="coach-meta-btn"
          aria-label={t('More reply actions')}
          onClick={() => actions.openOverflow({ id: outputId, snippet: snippet || speakable || '', messageId, isChatMessage })}
        >
          <Icon name="more" />
        </button>
      </div>
    </div>
  )
}

export function ReportCoachSheet({ chatId, messageId, snippet, invoker, close, onFlagged }) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const closeAndRestore = () => {
    close()
    try { invoker?.focus?.({ preventScroll: true }) } catch { /* detached */ }
  }

  useEffect(() => {
    const onKey = e => {
      if (e.key === 'Escape') {
        e.preventDefault()
        closeAndRestore()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      // Also restore focus on backdrop tap / swipe-down dismissal when activeElement falls back to body
      requestAnimationFrame(() => {
        if (!document.activeElement || document.activeElement === document.body) {
          try { invoker?.focus?.({ preventScroll: true }) } catch { /* detached */ }
        }
      })
    }
  }, [])

  const submit = async e => {
    e?.preventDefault?.()
    if (!reason || busy) return
    setBusy(true)
    setError('')
    try {
      if (!DEMO) {
        await api('/api/coach/report', {
          method: 'POST',
          body: JSON.stringify({ chatId, messageId, reason, note: note.trim(), snippet: String(snippet || '').slice(0, 1000) }),
        })
      }
      onFlagged?.()
      closeAndRestore()
    } catch (err) {
      setError(err?.message || t('Could not submit report. Check your connection and try again.'))
      setBusy(false)
    }
  }

  return (
    <form className="chat-menu report-sheet" onSubmit={submit}>
      <h3>{t('Report AI response')}</h3>
      <p className="muted" style={{ fontSize: '1rem', margin: '0 0 12px', lineHeight: 1.45 }}>
        {t('Select what was wrong with this response so our coaching team can review it.')}
      </p>
      <div className="report-reasons" role="radiogroup" aria-label={t('Reason for report')}>
        {REPORT_REASONS.map(opt => (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={reason === opt.value}
            className={'report-reason' + (reason === opt.value ? ' on' : '')}
            onClick={() => setReason(opt.value)}
            disabled={busy}
          >
            <span>{t(opt.label)}</span>
            {reason === opt.value && <Icon name="check" />}
          </button>
        ))}
      </div>
      <label htmlFor="report-coach-note" className="report-label">{t('Additional details (optional)')}</label>
      <textarea
        id="report-coach-note"
        className="input report-note"
        rows={3}
        maxLength={1000}
        value={note}
        onChange={e => setNote(e.target.value)}
        disabled={busy}
      />
      {error && <div role="alert" className="report-err">{error}</div>}
      <div className="report-actions">
        <Button type="submit" variant="primary" disabled={!reason || busy} style={{ minHeight: 48 }}>
          {busy ? t('Submitting…') : t('Submit report')}
        </Button>
        <Button type="button" onClick={closeAndRestore} disabled={busy} style={{ minHeight: 44 }}>
          {t('Cancel')}
        </Button>
      </div>
    </form>
  )
}
