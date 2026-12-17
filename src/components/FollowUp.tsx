import { useEffect, useState, type FormEvent } from 'react'
import {
  ACTION_STATUS_LABEL,
  describeUpdate,
  fmtDate,
  isOpenStatus,
  meetingLabel,
  minutesError,
} from '../lib/meetings'
import { supabase } from '../lib/supabase'

type FollowUpAction = { id: string; status: string; due_date: string | null }

/**
 * Record follow-up on an action: comment, new status, new deadline. Stored as
 * an action_update in `meetingId` (or outside a meeting when null). The
 * database fills in the "before" values and enforces the rules of migration
 * 009; the same rules are checked here first for a friendlier message.
 */
export function FollowUpForm({
  action,
  meetingId,
  onDone,
  onCancel,
}: {
  action: FollowUpAction
  meetingId: string | null
  onDone: () => void
  onCancel: () => void
}) {
  const closed = !isOpenStatus(action.status)
  const [status, setStatus] = useState(closed ? 'open' : action.status)
  const [due, setDue] = useState(action.due_date ?? '')
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const closing = status === 'done' || status === 'cancelled'
  const moving = !!action.due_date && !!due && due !== action.due_date
  const needsComment = closing || closed || moving

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (needsComment && !comment.trim()) {
      setError(
        closing
          ? 'Geef de afsluitende actie of beslissing op.'
          : closed
            ? 'Geef een reden om de actie te heropenen.'
            : 'Geef een reden om de deadline te verschuiven.',
      )
      return
    }
    if (!comment.trim() && status === action.status && due === (action.due_date ?? '')) {
      setError('Er is niets gewijzigd: vul een opmerking in of wijzig de status of deadline.')
      return
    }
    setSaving(true)
    setError('')
    const { error } = await supabase.from('action_updates').insert({
      id: crypto.randomUUID(),
      action_id: action.id,
      meeting_id: meetingId,
      comment: comment.trim() || null,
      status_after: status,
      due_after: due && due !== action.due_date ? due : null,
    })
    setSaving(false)
    if (error) setError(minutesError(error.message))
    else onDone()
  }

  return (
    <form onSubmit={handleSubmit} style={{ background: '#f8fafc', padding: '0.5rem 0.75rem', borderRadius: 6, margin: '0.3rem 0' }}>
      {error && <p style={{ color: 'crimson', margin: '0 0 0.3rem' }}>{error}</p>}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <label>
          Status{' '}
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Nieuwe status">
            {(closed ? ['open', 'in_progress'] : ['open', 'in_progress', 'done', 'cancelled']).map((s) => (
              <option key={s} value={s}>
                {ACTION_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        {!closing && (
          <label>
            Deadline{' '}
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Nieuwe deadline" />
          </label>
        )}
      </div>
      <label style={{ display: 'block', marginTop: '0.3rem' }}>
        {closing
          ? 'Afsluitende actie of beslissing (verplicht)'
          : closed
            ? 'Reden om te heropenen (verplicht)'
            : moving
              ? 'Reden voor de nieuwe deadline (verplicht)'
              : 'Opmerking'}
        <br />
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} style={{ width: '100%' }} aria-label="Opmerking" />
      </label>
      <button type="submit" disabled={saving}>
        {saving ? 'Opslaan…' : closed ? 'Heropenen' : closing ? 'Afsluiten' : 'Opvolging opslaan'}
      </button>{' '}
      <button type="button" onClick={onCancel}>
        Annuleren
      </button>
      <span style={{ color: '#666', fontSize: '0.85em' }}>
        {' '}
        {meetingId ? 'Wordt bewaard bij deze vergadering.' : 'Wordt bewaard als opvolging buiten een vergadering.'}
      </span>
    </form>
  )
}

type TimelineRow = {
  action_id: string
  meeting_id: string | null
  series_code: string | null
  meeting_number: number | null
  meeting_date: string | null
  event_type: 'raised' | 'update'
  comment: string | null
  status_before: string | null
  status_after: string
  due_before: string | null
  due_after: string | null
  created_at: string
}

/** The life of one action across meetings (view v_action_timeline). */
export function ActionTimeline({ actionId, refreshKey }: { actionId: string; refreshKey?: number }) {
  const [rows, setRows] = useState<TimelineRow[] | null>(null)

  useEffect(() => {
    supabase
      .from('v_action_timeline')
      .select('action_id, meeting_id, series_code, meeting_number, meeting_date, event_type, comment, status_before, status_after, due_before, due_after, created_at')
      .eq('action_id', actionId)
      .order('created_at')
      .then(({ data }) => setRows((data as TimelineRow[]) ?? []))
  }, [actionId, refreshKey])

  if (rows === null) return <p style={{ color: '#666' }}>Laden…</p>
  return (
    <ol style={{ margin: '0.3rem 0', paddingLeft: '1.2rem' }} aria-label="Verloop">
      {rows.map((r, i) => {
        const where =
          r.meeting_id && r.series_code && r.meeting_number !== null
            ? `${meetingLabel(r.series_code, r.meeting_number)} (${fmtDate(r.meeting_date)})`
            : `buiten vergadering (${fmtDate(r.created_at)})`
        return (
          <li key={i}>
            <strong>{r.event_type === 'raised' ? 'Aangemaakt' : 'Opvolging'}</strong> in {where}
            {r.event_type === 'update' && ` · ${describeUpdate(r)}`}
            {r.comment && <span style={{ color: '#555' }}> — {r.comment}</span>}
          </li>
        )
      })}
    </ol>
  )
}
