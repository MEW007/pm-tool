import { useCallback, useEffect, useState } from 'react'
import ActionTable, { matchesStatus, STATUS_FILTER_LABEL, type ActionListRow, type StatusFilter } from '../components/ActionTable'
import { meetingLabel, minutesError, type ActionRow, type Member } from '../lib/meetings'
import { useProject } from '../lib/ProjectContext'
import { supabase } from '../lib/supabase'

type SeriesRow = { id: string; code: string; subject: string }

/** All actions of the project, with filters, follow-up outside a meeting and the timeline. */
export default function Actions() {
  const { project, membership } = useProject()
  const [rows, setRows] = useState<(ActionListRow & { series_id: string | null })[] | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [series, setSeries] = useState<SeriesRow[]>([])
  const [error, setError] = useState('')
  const [owner, setOwner] = useState('')
  const [status, setStatus] = useState<StatusFilter>('open')
  const [seriesId, setSeriesId] = useState('')
  const [search, setSearch] = useState('')

  const load = useCallback(async () => {
    if (!project) return
    const [ac, mem, se, mt] = await Promise.all([
      supabase
        .from('actions')
        .select('id, origin_item_id, ref, title, owner_member_id, due_date, priority, status')
        .eq('project_id', project.id)
        .order('due_date', { ascending: true, nullsFirst: false }),
      supabase.from('project_members').select('id, name, company, role, is_active, profile_id').eq('project_id', project.id).order('name'),
      supabase.from('meeting_series').select('id, code, subject').eq('project_id', project.id).order('code'),
      supabase.from('meetings').select('id, series_id, number').eq('project_id', project.id),
    ])
    if (ac.error) return setError(minutesError(ac.error.message))
    const actions = (ac.data as ActionRow[]) ?? []
    const origins = actions.length
      ? await supabase
          .from('minute_items')
          .select('id, meeting_id')
          .in(
            'id',
            actions.map((a) => a.origin_item_id),
          )
      : { data: [] }
    const memberList = (mem.data as Member[]) ?? []
    const seriesList = (se.data as SeriesRow[]) ?? []
    const meetings = new Map(((mt.data as { id: string; series_id: string; number: number }[]) ?? []).map((m) => [m.id, m]))
    const originMeeting = new Map(((origins.data as { id: string; meeting_id: string }[]) ?? []).map((o) => [o.id, o.meeting_id]))
    setMembers(memberList)
    setSeries(seriesList)
    setRows(
      actions.map((a) => {
        const m = meetings.get(originMeeting.get(a.origin_item_id) ?? '')
        const s = seriesList.find((x) => x.id === m?.series_id)
        return {
          ...a,
          owner_name: memberList.find((x) => x.id === a.owner_member_id)?.name ?? '—',
          origin: m && s ? meetingLabel(s.code, m.number) : '',
          series_id: s?.id ?? null,
        }
      }),
    )
  }, [project])

  useEffect(() => {
    load()
  }, [load])

  if (!project) return null
  const canEdit = membership?.access_level === 'admin' || membership?.access_level === 'editor'
  const q = search.trim().toLowerCase()
  const shown = (rows ?? []).filter(
    (a) =>
      matchesStatus(a, status) &&
      (!owner || a.owner_member_id === owner) &&
      (!seriesId || a.series_id === seriesId) &&
      (!q || `${a.ref} ${a.title}`.toLowerCase().includes(q)),
  )

  return (
    <div>
      <h1>Acties</h1>
      {error && <p className="error">{error}</p>}
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
        <label>
          Status{' '}
          <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} aria-label="Filter status">
            {Object.entries(STATUS_FILTER_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Eigenaar{' '}
          <select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Filter eigenaar">
            <option value="">Iedereen</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Reeks{' '}
          <select value={seriesId} onChange={(e) => setSeriesId(e.target.value)} aria-label="Filter reeks">
            <option value="">Alle reeksen</option>
            {series.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} – {s.subject}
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
      ) : (
        <>
          <p style={{ color: '#666', margin: '0 0 0.5rem' }}>
            {shown.length} van {rows.length} acties.
            {canEdit ? ' Opvolging hier wordt bewaard buiten een vergadering; tijdens een vergadering volg je op in de notulen.' : ''}
          </p>
          <ActionTable
            rows={shown}
            originLabel="Vergadering"
            canFollowUp={(a) => canEdit || (!!membership && a.owner_member_id === membership.id)}
            onChanged={load}
          />
        </>
      )}
    </div>
  )
}
