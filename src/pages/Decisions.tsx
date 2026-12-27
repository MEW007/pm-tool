import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ACTION_STATUS_LABEL, fmtDate, meetingLabel, minutesError } from '../lib/meetings'
import { useProject } from '../lib/ProjectContext'
import { supabase } from '../lib/supabase'

type Decision = {
  minute_item_id: string
  ref: string
  title: string
  body: string | null
  related_action_id: string | null
  series_code: string
  series_subject: string
  meeting_number: number
  meeting_date: string
  meeting_id: string
  meeting_status: 'draft' | 'issued'
}
type LinkedAction = { id: string; ref: string; title: string; status: string }

/** Every decision of the project, newest first (view v_decision_log). */
export default function Decisions() {
  const { project } = useProject()
  const [rows, setRows] = useState<Decision[] | null>(null)
  const [actions, setActions] = useState<LinkedAction[]>([])
  const [error, setError] = useState('')
  const [series, setSeries] = useState('')
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (!project) return
    ;(async () => {
      const { data, error } = await supabase
        .from('v_decision_log')
        .select('minute_item_id, ref, title, body, related_action_id, series_code, series_subject, meeting_number, meeting_date, meeting_id, meeting_status')
        .eq('project_id', project.id)
        .order('meeting_date', { ascending: false })
      if (error) return setError(minutesError(error.message))
      const list = (data as Decision[]) ?? []
      const ids = [...new Set(list.map((d) => d.related_action_id).filter((x): x is string => !!x))]
      const ac = ids.length ? await supabase.from('actions').select('id, ref, title, status').in('id', ids) : { data: [] }
      setActions((ac.data as LinkedAction[]) ?? [])
      setRows(list)
    })()
  }, [project])

  if (!project) return null
  const seriesList = [...new Map((rows ?? []).map((d) => [d.series_code, d.series_subject])).entries()].sort()
  const q = search.trim().toLowerCase()
  const shown = (rows ?? [])
    .filter((d) => (!series || d.series_code === series) && (!q || `${d.ref} ${d.title} ${d.body ?? ''}`.toLowerCase().includes(q)))
    .sort((a, b) => b.meeting_date.localeCompare(a.meeting_date) || b.ref.localeCompare(a.ref))

  return (
    <div>
      <h1 style={{ fontSize: '1.8em' }}>Beslissingen</h1>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
        <label>
          Reeks{' '}
          <select value={series} onChange={(e) => setSeries(e.target.value)} aria-label="Filter reeks">
            <option value="">Alle reeksen</option>
            {seriesList.map(([code, subject]) => (
              <option key={code} value={code}>
                {code} – {subject}
              </option>
            ))}
          </select>
        </label>
        <label>
          Zoeken <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ref of tekst" aria-label="Zoeken" />
        </label>
      </div>
      {rows === null ? (
        <p>Laden…</p>
      ) : shown.length === 0 ? (
        <p style={{ color: '#666' }}>Nog geen beslissingen{rows.length ? ' met deze filter' : ''}.</p>
      ) : (
        <ol style={{ listStyle: 'none', padding: 0 }} aria-label="Beslissingen">
          {shown.map((d) => {
            const a = actions.find((x) => x.id === d.related_action_id)
            return (
              <li key={d.minute_item_id} data-decision={d.ref} style={{ borderTop: '1px solid #eee', padding: '0.5rem 0' }}>
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
                  <strong>{d.ref}</strong>
                  <span style={{ flex: 1 }}>{d.title}</span>
                  <Link to={`../meetings/${d.meeting_id}`} relative="path">
                    {meetingLabel(d.series_code, d.meeting_number)} · {fmtDate(d.meeting_date)}
                  </Link>
                  {d.meeting_status === 'draft' && <span style={{ color: '#92400e', fontSize: '0.85em' }}>notulen in concept</span>}
                </div>
                {d.body && <div style={{ whiteSpace: 'pre-wrap', color: '#444', marginTop: '0.2rem' }}>{d.body}</div>}
                {a && (
                  <div style={{ fontSize: '0.9em', color: '#555', marginTop: '0.2rem' }}>
                    Over actie {a.ref} {a.title} ({ACTION_STATUS_LABEL[a.status] ?? a.status})
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
