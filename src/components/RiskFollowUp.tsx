import { useEffect, useState, type FormEvent } from 'react'
import { describeRiskUpdate, fmtDate, isOpenRisk, meetingLabel, minutesError, RISK_STATUS_LABEL, scoreLevel } from '../lib/meetings'
import { supabase } from '../lib/supabase'

/** Score (probability x impact) as a coloured badge. */
export function ScoreBadge({ probability, impact }: { probability: number; impact: number }) {
  const score = probability * impact
  const lvl = scoreLevel(score)
  return (
    <span
      title={`Kans ${probability} × impact ${impact} = ${score} (${lvl.label})`}
      data-score={score}
      style={{
        background: lvl.background,
        color: lvl.color,
        borderRadius: 4,
        padding: '0 0.4em',
        fontWeight: 'bold',
        whiteSpace: 'nowrap',
      }}
    >
      {score}
    </span>
  )
}

const LEVELS = [1, 2, 3, 4, 5]

/**
 * Record follow-up on a risk: comment, new status, new probability / impact.
 * Stored as a risk_update in `meetingId` (or outside a meeting when null).
 */
export function RiskFollowUpForm({
  risk,
  meetingId,
  onDone,
  onCancel,
}: {
  risk: { id: string; status: string; probability: number; impact: number }
  meetingId: string | null
  onDone: () => void
  onCancel: () => void
}) {
  const closed = !isOpenRisk(risk.status)
  const [status, setStatus] = useState(closed ? 'open' : risk.status)
  const [probability, setProbability] = useState(risk.probability)
  const [impact, setImpact] = useState(risk.impact)
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const closing = status === 'closed' || status === 'occurred'

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if ((closing || closed) && !comment.trim()) {
      setError(
        closing ? 'Geef aan waarom het risico afgesloten wordt (of wat er gebeurd is).' : 'Geef een reden om het risico te heropenen.',
      )
      return
    }
    if (!comment.trim() && status === risk.status && probability === risk.probability && impact === risk.impact) {
      setError('Er is niets gewijzigd: vul een opmerking in of wijzig status, kans of impact.')
      return
    }
    setSaving(true)
    setError('')
    const { error } = await supabase.from('risk_updates').insert({
      id: crypto.randomUUID(),
      risk_id: risk.id,
      meeting_id: meetingId,
      comment: comment.trim() || null,
      status_after: status,
      probability_after: probability !== risk.probability ? probability : null,
      impact_after: impact !== risk.impact ? impact : null,
    })
    setSaving(false)
    if (error) setError(minutesError(error.message))
    else onDone()
  }

  return (
    <form onSubmit={handleSubmit} className="panel">
      {error && (
        <p className="error" style={{ margin: '0 0 0.3rem' }}>
          {error}
        </p>
      )}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <label>
          Status{' '}
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Nieuwe risicostatus">
            {(closed ? ['open', 'mitigating'] : ['open', 'mitigating', 'closed', 'occurred']).map((s) => (
              <option key={s} value={s}>
                {RISK_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Kans{' '}
          <select value={probability} onChange={(e) => setProbability(+e.target.value)} aria-label="Nieuwe kans">
            {LEVELS.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Impact{' '}
          <select value={impact} onChange={(e) => setImpact(+e.target.value)} aria-label="Nieuwe impact">
            {LEVELS.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <ScoreBadge probability={probability} impact={impact} />
      </div>
      <label style={{ display: 'block', marginTop: '0.3rem' }}>
        {closing ? 'Waarom afgesloten / wat is er gebeurd (verplicht)' : closed ? 'Reden om te heropenen (verplicht)' : 'Opmerking'}
        <br />
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={2}
          style={{ width: '100%' }}
          aria-label="Opmerking risico"
        />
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
  meeting_id: string | null
  series_code: string | null
  meeting_number: number | null
  meeting_date: string | null
  event_type: 'raised' | 'update'
  comment: string | null
  status_before: string | null
  status_after: string
  probability_after: number | null
  impact_after: number | null
  created_at: string
}

/** The life of one risk across meetings (view v_risk_timeline). */
export function RiskTimeline({ riskId, refreshKey }: { riskId: string; refreshKey?: number }) {
  const [rows, setRows] = useState<TimelineRow[] | null>(null)

  useEffect(() => {
    supabase
      .from('v_risk_timeline')
      .select(
        'meeting_id, series_code, meeting_number, meeting_date, event_type, comment, status_before, status_after, probability_after, impact_after, created_at',
      )
      .eq('risk_id', riskId)
      .order('created_at')
      .then(({ data }) => setRows((data as TimelineRow[]) ?? []))
  }, [riskId, refreshKey])

  if (rows === null) return <p className="muted">Laden…</p>
  return (
    <ol style={{ margin: '0.3rem 0', paddingLeft: '1.2rem' }} aria-label="Verloop risico">
      {rows.map((r, i) => {
        const where =
          r.meeting_id && r.series_code && r.meeting_number !== null
            ? `in ${meetingLabel(r.series_code, r.meeting_number)} (${fmtDate(r.meeting_date)})`
            : r.event_type === 'raised'
              ? `in het register (${fmtDate(r.created_at)})`
              : `buiten vergadering (${fmtDate(r.created_at)})`
        return (
          <li key={i}>
            <strong>{r.event_type === 'raised' ? 'Aangemaakt' : 'Opvolging'}</strong> {where}
            {r.event_type === 'update' && ` · ${describeRiskUpdate(r)}`}
            {r.comment && <span style={{ color: '#555' }}> — {r.comment}</span>}
          </li>
        )
      })}
    </ol>
  )
}
