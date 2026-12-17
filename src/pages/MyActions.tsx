import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import ActionTable, { matchesStatus, STATUS_FILTER_LABEL, type ActionListRow, type StatusFilter } from '../components/ActionTable'
import AdminNav from '../components/AdminNav'
import { useAuth } from '../lib/AuthContext'
import { minutesError, type ActionRow } from '../lib/meetings'
import { supabase } from '../lib/supabase'

type MyMember = { id: string; project_id: string; name: string }
type ProjectRow = { id: string; code: string; name: string }

/** Every action owned by the logged-in user, across projects. */
export default function MyActions() {
  const { session } = useAuth()
  const uid = session?.user.id
  const [rows, setRows] = useState<(ActionListRow & { project_id: string })[] | null>(null)
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [status, setStatus] = useState<StatusFilter>('open')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!uid) return
    const mem = await supabase.from('project_members').select('id, project_id, name').eq('profile_id', uid)
    if (mem.error) return setError(minutesError(mem.error.message))
    const mine = (mem.data as MyMember[]) ?? []
    if (!mine.length) return setRows([])
    const [ac, pr] = await Promise.all([
      supabase
        .from('actions')
        .select('id, project_id, origin_item_id, ref, title, owner_member_id, due_date, priority, status')
        .in('owner_member_id', mine.map((m) => m.id))
        .order('due_date', { ascending: true, nullsFirst: false }),
      supabase.from('projects').select('id, code, name').in('id', [...new Set(mine.map((m) => m.project_id))]),
    ])
    if (ac.error) return setError(minutesError(ac.error.message))
    const projectList = (pr.data as ProjectRow[]) ?? []
    setProjects(projectList)
    setRows(
      ((ac.data as (ActionRow & { project_id: string })[]) ?? []).map((a) => ({
        ...a,
        owner_name: mine.find((m) => m.id === a.owner_member_id)?.name ?? '',
        origin: projectList.find((p) => p.id === a.project_id)?.name ?? '',
      })),
    )
  }, [uid])

  useEffect(() => {
    load()
  }, [load])

  const shown = (rows ?? []).filter((a) => matchesStatus(a, status))
  const byProject = projects
    .map((p) => ({ project: p, rows: shown.filter((a) => a.project_id === p.id) }))
    .filter((g) => g.rows.length)
    .sort((a, b) => a.project.name.localeCompare(b.project.name))

  return (
    <main style={{ padding: '2rem', maxWidth: 1100 }}>
      <AdminNav />
      <h1 style={{ fontSize: '1.8em' }}>Mijn acties</h1>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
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
      {rows === null ? (
        <p>Laden…</p>
      ) : byProject.length === 0 ? (
        <p style={{ color: '#666' }}>Geen acties op jouw naam{status === 'all' ? '' : ' met deze status'}.</p>
      ) : (
        byProject.map((g) => (
          <section key={g.project.id} style={{ margin: '1.25rem 0' }}>
            <h2 style={{ fontSize: '1.1em', marginBottom: '0.3rem' }}>
              <Link to={`/projects/${g.project.id}/actions`}>{g.project.name}</Link>
            </h2>
            <ActionTable rows={g.rows} originLabel="Project" canFollowUp={() => true} onChanged={load} />
          </section>
        ))
      )}
      <p style={{ color: '#666', fontSize: '0.9em' }}>
        Je kan hier de voortgang van je eigen acties melden, afsluiten of een nieuwe deadline voorstellen (met reden). Dat wordt
        bewaard als opvolging buiten een vergadering en is zichtbaar in de volgende vergadering.
      </p>
    </main>
  )
}
