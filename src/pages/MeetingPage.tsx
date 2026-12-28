import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { KIND_LABEL } from '../lib/labels'
import {
  ACTION_STATUS_LABEL,
  ATTENDANCE_LABEL,
  describeUpdate,
  fmtDate,
  isOpenStatus,
  isOverdue,
  ITEM_LABEL,
  ITEM_SHORTCUT,
  meetingLabel,
  minutesError,
  PRIORITY_LABEL,
  STATUS_LABEL,
  type ActionRow,
  type ActionUpdate,
  type Risk,
  type RiskUpdate,
  describeRiskUpdate,
  isOpenRisk,
  RISK_COLUMNS,
  RISK_STATUS_LABEL,
  type Attendance,
  type Item,
  type ItemType,
  type Meeting,
  type Member,
  type Series,
  type Topic,
} from '../lib/meetings'
import { ActionTimeline, FollowUpForm } from '../components/FollowUp'
import { RiskFollowUpForm, RiskTimeline, ScoreBadge } from '../components/RiskFollowUp'
import { blockItems, splitBlocks, type PasteBlock } from '../lib/pasteSplit'
import { useProject } from '../lib/ProjectContext'
import { supabase } from '../lib/supabase'

type AttendeeRow = { member_id: string; attendance: Attendance }
type OpenAction = {
  id: string
  origin_item_id: string
  ref: string
  title: string
  owner_name: string | null
  due_date: string | null
  status: string
  is_overdue: boolean
}
type Data = {
  meeting: Meeting
  series: Series
  topics: Topic[]
  items: Item[]
  actions: ActionRow[]
  members: Member[]
  attendees: AttendeeRow[]
  prev: Meeting | null
  prevItems: Item[]
  openActions: OpenAction[]
  seriesActionIds: Set<string>
  /** every action of the project (for follow-up and decisions) */
  projectActions: ActionRow[]
  /** origin minute item id -> meeting id */
  originMeeting: Record<string, string>
  seriesMeetingIds: Set<string>
  /** follow-up recorded in this meeting */
  updatesHere: ActionUpdate[]
  /** status history of the actions raised in this meeting */
  raisedUpdates: Pick<ActionUpdate, 'action_id' | 'status_after' | 'created_at'>[]
  /** risk register of the project (empty when switched off) */
  risks: Risk[]
  riskUpdatesHere: RiskUpdate[]
  clientName: string | null
}

const ITEM_TYPES: ItemType[] = ['info', 'action', 'decision', 'risk']
const TYPE_COLOR: Record<ItemType, string> = { info: '#374151', action: '#9a3412', decision: '#166534', risk: '#7c2d12' }

// One meeting: Voorbereiding (preparation) and Notulen (attendance + minutes per agenda topic).
export default function MeetingPage() {
  const { meetingId } = useParams()
  const { project, isAdmin, membership } = useProject()
  const canEdit = membership?.access_level === 'admin' || membership?.access_level === 'editor'
  const [data, setData] = useState<Data | null>(null)
  const [tab, setTab] = useState<'prep' | 'minutes'>('minutes')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    if (!project || !meetingId) return
    const m = await supabase
      .from('meetings')
      .select('id, series_id, number, meeting_date, start_time, end_time, location, status, issued_at')
      .eq('id', meetingId)
      .single()
    if (m.error || !m.data) {
      setError('Vergadering niet gevonden.')
      return
    }
    const meeting = m.data as Meeting
    const [s, t, it, mem, att, prev, sm, oa, pa, uh, rk, ruh] = await Promise.all([
      supabase
        .from('meeting_series')
        .select('id, project_id, code, subject, default_location, is_active, meeting_type_id')
        .eq('id', meeting.series_id)
        .single(),
      supabase.from('series_topics').select('series_id, topic_no, name, sort, is_active').eq('series_id', meeting.series_id).order('sort'),
      supabase
        .from('minute_items')
        .select('id, meeting_id, item_no, ref, type, title, body, topic_no, related_action_id')
        .eq('meeting_id', meeting.id)
        .order('item_no'),
      supabase.from('project_members').select('id, name, company, role, is_active, profile_id').eq('project_id', project.id).order('name'),
      supabase.from('meeting_attendees').select('member_id, attendance').eq('meeting_id', meeting.id),
      supabase
        .from('meetings')
        .select('id, series_id, number, meeting_date, start_time, end_time, location, status, issued_at')
        .eq('series_id', meeting.series_id)
        .lt('number', meeting.number)
        .order('number', { ascending: false })
        .limit(1),
      supabase.from('meetings').select('id').eq('series_id', meeting.series_id),
      supabase
        .from('v_open_actions')
        .select('id, origin_item_id, ref, title, owner_name, due_date, status, is_overdue')
        .eq('project_id', project.id)
        .order('due_date', { ascending: true, nullsFirst: false }),
      supabase
        .from('actions')
        .select('id, origin_item_id, ref, title, owner_member_id, due_date, priority, status')
        .eq('project_id', project.id)
        .order('due_date', { ascending: true, nullsFirst: false }),
      supabase
        .from('action_updates')
        .select('id, action_id, meeting_id, comment, status_before, status_after, due_before, due_after, created_at')
        .eq('meeting_id', meeting.id)
        .order('created_at'),
      project.risks_enabled
        ? supabase.from('risks').select(RISK_COLUMNS).eq('project_id', project.id).order('ref')
        : Promise.resolve({ data: [] }),
      supabase
        .from('risk_updates')
        .select('id, risk_id, meeting_id, comment, status_before, status_after, probability_after, impact_after, created_at')
        .eq('meeting_id', meeting.id)
        .order('created_at'),
    ])
    const projectActions = (pa.data as ActionRow[]) ?? []
    const items = (it.data as Item[]) ?? []
    const prevMeeting = ((prev.data as Meeting[]) ?? [])[0] ?? null
    const openActions = (oa.data as OpenAction[]) ?? []
    const [ac, pi, origins, cl] = await Promise.all([
      items.length
        ? supabase
            .from('actions')
            .select('id, origin_item_id, ref, title, owner_member_id, due_date, priority, status')
            .in(
              'origin_item_id',
              items.map((x) => x.id),
            )
        : Promise.resolve({ data: [] }),
      prevMeeting
        ? supabase
            .from('minute_items')
            .select('id, meeting_id, item_no, ref, type, title, body, topic_no, related_action_id')
            .eq('meeting_id', prevMeeting.id)
            .order('item_no')
        : Promise.resolve({ data: [] }),
      projectActions.length
        ? supabase
            .from('minute_items')
            .select('id, meeting_id')
            .in(
              'id',
              projectActions.map((a) => a.origin_item_id),
            )
        : Promise.resolve({ data: [] }),
      project.client_id
        ? supabase.from('clients').select('name').eq('id', project.client_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ])
    const raisedIds = ((ac.data as ActionRow[]) ?? []).map((a) => a.id)
    const ru = raisedIds.length
      ? await supabase.from('action_updates').select('action_id, status_after, created_at').in('action_id', raisedIds).order('created_at')
      : { data: [] }
    const seriesMeetingIds = new Set(((sm.data as { id: string }[]) ?? []).map((x) => x.id))
    const originMeeting: Record<string, string> = {}
    for (const o of (origins.data as { id: string; meeting_id: string }[]) ?? []) originMeeting[o.id] = o.meeting_id
    const seriesActionIds = new Set(Object.keys(originMeeting).filter((id) => seriesMeetingIds.has(originMeeting[id])))
    setData({
      meeting,
      series: s.data as Series,
      topics: (t.data as Topic[]) ?? [],
      items,
      actions: (ac.data as ActionRow[]) ?? [],
      members: (mem.data as Member[]) ?? [],
      attendees: (att.data as AttendeeRow[]) ?? [],
      prev: prevMeeting,
      prevItems: (pi.data as Item[]) ?? [],
      openActions,
      seriesActionIds,
      projectActions,
      originMeeting,
      seriesMeetingIds,
      updatesHere: (uh.data as ActionUpdate[]) ?? [],
      raisedUpdates: (ru.data as Data['raisedUpdates']) ?? [],
      risks: (rk.data as Risk[]) ?? [],
      riskUpdatesHere: (ruh.data as RiskUpdate[]) ?? [],
      clientName: (cl.data as { name: string } | null)?.name ?? null,
    })
  }, [project, meetingId])

  useEffect(() => {
    load()
  }, [load])

  if (!project) return null
  if (!data) return <p>{error || 'Laden…'}</p>

  const { meeting, series } = data
  const readOnly = meeting.status === 'issued' || !canEdit
  const label = meetingLabel(series.code, meeting.number)

  async function setStatus(status: 'issued' | 'draft') {
    setError('')
    setNotice('')
    const { error } = await supabase.from('meetings').update({ status }).eq('id', meeting.id)
    // Reload first, so the message never shows before the page reflects the new status.
    await load()
    if (error) setError(minutesError(error.message))
    else
      setNotice(
        status === 'issued' ? 'De notulen zijn uitgegeven en kunnen niet meer gewijzigd worden.' : 'De notulen staan terug op concept.',
      )
  }

  return (
    <div style={{ maxWidth: 900 }}>
      <p>
        <Link to=".." relative="path">
          ← Vergaderingen
        </Link>
      </p>
      <h1 style={{ marginBottom: '0.2rem', fontSize: '1.8em', lineHeight: 1.2 }}>
        {series.subject} {label}
      </h1>
      <div style={{ color: '#555' }}>
        {fmtDate(meeting.meeting_date)}
        {meeting.start_time && ` · ${meeting.start_time.slice(0, 5)}`}
        {meeting.location && ` · ${meeting.location}`} ·{' '}
        <strong style={{ color: meeting.status === 'issued' ? '#166534' : '#92400e' }}>{STATUS_LABEL[meeting.status]}</strong>
        {meeting.issued_at && ` op ${fmtDate(meeting.issued_at)}`}
      </div>
      {error && <p className="error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}
      <p>
        <button onClick={() => setTab('prep')} style={{ fontWeight: tab === 'prep' ? 'bold' : 'normal' }}>
          Voorbereiding
        </button>{' '}
        <button onClick={() => setTab('minutes')} style={{ fontWeight: tab === 'minutes' ? 'bold' : 'normal' }}>
          Notulen
        </button>{' '}
        {canEdit && meeting.status === 'draft' && (
          <button
            onClick={() => {
              if (confirm('Notulen uitgeven? Daarna kunnen ze niet meer gewijzigd worden (enkel een projectbeheerder kan ze heropenen).'))
                setStatus('issued')
            }}
          >
            Notulen uitgeven
          </button>
        )}
        {isAdmin && meeting.status === 'issued' && <button onClick={() => setStatus('draft')}>Terug naar concept</button>}
      </p>
      {tab === 'prep' ? (
        <Preparation data={data} projectName={project.name} projectKind={KIND_LABEL[project.kind]} onStart={() => setTab('minutes')} />
      ) : (
        <>
          <AttendanceEditor data={data} readOnly={readOnly} onChanged={load} onError={setError} />
          <FollowUpSection data={data} readOnly={readOnly} onChanged={load} />
          {(project.risks_enabled || data.riskUpdatesHere.length > 0) && (
            <RiskFollowUpSection data={data} readOnly={readOnly} onChanged={load} />
          )}
          <MinutesEditor data={data} readOnly={readOnly} risksEnabled={project.risks_enabled} onChanged={load} onError={setError} />
        </>
      )}
    </div>
  )
}

/* ---------- Voorbereiding ---------- */

function Preparation({
  data,
  projectName,
  projectKind,
  onStart,
}: {
  data: Data
  projectName: string
  projectKind: string
  onStart: () => void
}) {
  const [allActions, setAllActions] = useState(false)
  const actions = data.openActions.filter((a) => allActions || data.seriesActionIds.has(a.origin_item_id))
  const member = (id: string) => data.members.find((m) => m.id === id)
  return (
    <div>
      <section className="card">
        <h2 style={{ fontSize: '1.1em', marginTop: 0 }}>Project</h2>
        <div>
          {projectName} · {projectKind}
          {data.clientName && ` · klant ${data.clientName}`}
        </div>
        <div style={{ color: '#555', marginTop: '0.3rem' }}>
          Aanwezigen:{' '}
          {data.attendees.length
            ? data.attendees.map((a) => `${member(a.member_id)?.name ?? '?'} (${ATTENDANCE_LABEL[a.attendance].toLowerCase()})`).join(', ')
            : 'nog niemand'}
        </div>
      </section>

      <section className="card">
        <h2 style={{ fontSize: '1.1em', marginTop: 0 }}>Open acties ({actions.length})</h2>
        <label style={{ fontSize: '0.9em' }}>
          <input type="checkbox" checked={allActions} onChange={(e) => setAllActions(e.target.checked)} /> Toon alle open acties van het
          project (niet enkel van deze reeks)
        </label>
        {actions.length === 0 ? (
          <p className="muted">Geen open acties.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid #ccc' }}>
                  <th>Ref</th>
                  <th>Actie</th>
                  <th>Eigenaar</th>
                  <th>Deadline</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {actions.map((a) => (
                  <tr key={a.id} style={{ borderBottom: '1px solid #eee', background: a.is_overdue ? '#fef2f2' : undefined }}>
                    <td>{a.ref}</td>
                    <td>{a.title}</td>
                    <td>{a.owner_name ?? <span style={{ color: '#b91c1c' }}>?</span>}</td>
                    <td style={{ color: a.is_overdue ? '#b91c1c' : undefined, fontWeight: a.is_overdue ? 'bold' : undefined }}>
                      {fmtDate(a.due_date) || <span style={{ color: '#b91c1c' }}>?</span>}
                      {a.is_overdue && ' ⚠'}
                    </td>
                    <td>{ACTION_STATUS_LABEL[a.status] ?? a.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2 style={{ fontSize: '1.1em', marginTop: 0 }}>
          Vorige vergadering
          {data.prev && ` (${meetingLabel(data.series.code, data.prev.number)}, ${fmtDate(data.prev.meeting_date)})`}
        </h2>
        {!data.prev ? (
          <p className="muted">Dit is de eerste vergadering van deze reeks.</p>
        ) : data.prevItems.length === 0 ? (
          <p className="muted">Geen notulen.</p>
        ) : (
          topicGroups(data.topics, data.prevItems).map((g) => (
            <div key={g.key}>
              <h3 style={{ fontSize: '1em', marginBottom: 0 }}>{g.title}</h3>
              <ItemList items={g.items} />
            </div>
          ))
        )}
      </section>
      <button onClick={onStart}>▶ Naar de notulen</button>
    </div>
  )
}

function ItemList({ items }: { items: Item[] }) {
  return (
    <ul style={{ marginTop: '0.2rem' }}>
      {items.map((x) => (
        <li key={x.id}>
          {x.type !== 'info' && <strong style={{ color: TYPE_COLOR[x.type] }}>{ITEM_LABEL[x.type]} </strong>}
          <span className="muted">{x.ref}</span> {x.title}
          {x.body && <div style={{ color: '#555', whiteSpace: 'pre-wrap', fontSize: '0.9em' }}>{x.body}</div>}
        </li>
      ))}
    </ul>
  )
}

/** Items grouped per agenda topic (in agenda order), plus items without a (known) topic. */
function topicGroups(topics: Topic[], items: Item[]) {
  const groups = topics
    .map((t) => ({ key: `t${t.topic_no}`, title: `${t.topic_no}. ${t.name}`, items: items.filter((x) => x.topic_no === t.topic_no) }))
    .filter((g) => g.items.length)
  const rest = items.filter((x) => x.topic_no === null || !topics.some((t) => t.topic_no === x.topic_no))
  if (rest.length) groups.push({ key: 'none', title: topics.length ? 'Zonder agendapunt' : 'Notulen', items: rest })
  return groups
}

/* ---------- Aanwezigheid ---------- */

function AttendanceEditor({
  data,
  readOnly,
  onChanged,
  onError,
}: {
  data: Data
  readOnly: boolean
  onChanged: () => void
  onError: (m: string) => void
}) {
  const [adding, setAdding] = useState('')
  const listed = new Set(data.attendees.map((a) => a.member_id))
  const available = data.members.filter((m) => m.is_active && !listed.has(m.id))
  const present = data.attendees.filter((a) => a.attendance === 'present').length

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await p
    onError(error ? minutesError(error.message) : '')
    onChanged()
  }

  return (
    <details className="card" open={!readOnly && present === 0}>
      <summary style={{ cursor: 'pointer' }}>
        <strong>Aanwezigheid</strong>{' '}
        <span style={{ color: present ? '#555' : '#b91c1c' }}>
          ({present} aanwezig{data.attendees.length !== present ? `, ${data.attendees.length - present} andere` : ''})
        </span>
      </summary>
      <div className="table-wrap">
        <table>
          <tbody>
            {data.attendees.map((a) => {
              const m = data.members.find((x) => x.id === a.member_id)
              return (
                <tr key={a.member_id} style={{ borderBottom: '1px solid #eee' }}>
                  <td>
                    {m?.name ?? '?'}
                    {m?.company && <span className="muted"> ({m.company})</span>}
                  </td>
                  <td>
                    <select
                      value={a.attendance}
                      disabled={readOnly}
                      aria-label={`Aanwezigheid ${m?.name ?? ''}`}
                      onChange={(e) =>
                        run(
                          supabase
                            .from('meeting_attendees')
                            .update({ attendance: e.target.value })
                            .eq('meeting_id', data.meeting.id)
                            .eq('member_id', a.member_id),
                        )
                      }
                    >
                      {(Object.keys(ATTENDANCE_LABEL) as Attendance[]).map((k) => (
                        <option key={k} value={k}>
                          {ATTENDANCE_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {!readOnly && (
                      <button
                        title="Uit de lijst halen"
                        onClick={() =>
                          run(supabase.from('meeting_attendees').delete().eq('meeting_id', data.meeting.id).eq('member_id', a.member_id))
                        }
                      >
                        ✕
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!readOnly && available.length > 0 && (
        <p>
          <select value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Teamlid toevoegen">
            <option value="">— teamlid toevoegen —</option>
            {available.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.company ? ` (${m.company})` : ''}
              </option>
            ))}
          </select>{' '}
          <button
            disabled={!adding}
            onClick={async () => {
              await run(
                supabase.from('meeting_attendees').insert({ meeting_id: data.meeting.id, member_id: adding, attendance: 'present' }),
              )
              setAdding('')
            }}
          >
            Toevoegen
          </button>
        </p>
      )}
      {!readOnly && data.members.length === 0 && <p className="muted">Voeg eerst teamleden toe onder Team.</p>}
    </details>
  )
}

/* ---------- Opvolging open acties ---------- */

function FollowUpSection({ data, readOnly, onChanged }: { data: Data; readOnly: boolean; onChanged: () => void }) {
  const [wholeProject, setWholeProject] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [history, setHistory] = useState<string | null>(null)
  const ownerName = (id: string | null) => data.members.find((m) => m.id === id)?.name ?? '—'
  const raisedHere = (a: ActionRow) => data.originMeeting[a.origin_item_id] === data.meeting.id
  const updatedHere = new Set(data.updatesHere.map((u) => u.action_id))
  const list = data.projectActions.filter(
    (a) =>
      !raisedHere(a) &&
      (updatedHere.has(a.id) ||
        (!readOnly && isOpenStatus(a.status) && (wholeProject || data.seriesMeetingIds.has(data.originMeeting[a.origin_item_id])))),
  )
  const originLabel = (a: ActionRow) => (data.seriesMeetingIds.has(data.originMeeting[a.origin_item_id]) ? '' : ' (andere reeks)')

  return (
    <details open className="card" data-section="followup">
      <summary>
        <strong>Opvolging open acties</strong> ({list.length})
      </summary>
      {!readOnly && (
        <label style={{ fontSize: '0.9em' }}>
          <input type="checkbox" checked={wholeProject} onChange={(e) => setWholeProject(e.target.checked)} /> Ook open acties uit andere
          vergaderreeksen van dit project
        </label>
      )}
      {list.length === 0 && (
        <p className="muted">{readOnly ? 'Geen opvolging genoteerd in deze vergadering.' : 'Geen open acties om op te volgen.'}</p>
      )}
      {list.map((a) => {
        const here = data.updatesHere.filter((u) => u.action_id === a.id)
        return (
          <div key={a.id} data-action={a.ref} style={{ padding: '0.35rem 0', borderTop: '1px solid #f1f1f1' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
              <strong>{a.ref}</strong>
              <span style={{ flex: 1 }}>
                {a.title}
                <span style={{ color: '#888', fontSize: '0.85em' }}>{originLabel(a)}</span>
              </span>
              <span style={{ fontSize: '0.9em' }}>{ownerName(a.owner_member_id)}</span>
              <span style={{ fontSize: '0.9em', color: isOverdue(a) ? 'crimson' : undefined }}>
                {fmtDate(a.due_date) || 'geen deadline'}
              </span>
              <span style={{ fontSize: '0.9em', color: '#666' }}>{ACTION_STATUS_LABEL[a.status] ?? a.status}</span>
              {!readOnly && open !== a.id && <button onClick={() => setOpen(a.id)}>Opvolgen</button>}
              <button title="Verloop tonen" onClick={() => setHistory(history === a.id ? null : a.id)}>
                {history === a.id ? 'Verberg verloop' : 'Verloop'}
              </button>
            </div>
            {here.map((u) => (
              <div key={u.id} style={{ fontSize: '0.9em', color: '#166534', marginLeft: '1rem' }}>
                ↳ {describeUpdate(u)}
                {u.comment && <span style={{ color: '#444' }}> — {u.comment}</span>}
              </div>
            ))}
            {open === a.id && (
              <FollowUpForm
                action={a}
                meetingId={data.meeting.id}
                onCancel={() => setOpen(null)}
                onDone={() => {
                  setOpen(null)
                  onChanged()
                }}
              />
            )}
            {history === a.id && <ActionTimeline actionId={a.id} refreshKey={data.updatesHere.length} />}
          </div>
        )
      })}
    </details>
  )
}

/* ---------- Opvolging risico's ---------- */

function RiskFollowUpSection({ data, readOnly, onChanged }: { data: Data; readOnly: boolean; onChanged: () => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const [history, setHistory] = useState<string | null>(null)
  const ownerName = (id: string | null) => data.members.find((m) => m.id === id)?.name ?? '—'
  const raisedHere = new Set(data.items.map((x) => x.id))
  const updatedHere = new Set(data.riskUpdatesHere.map((u) => u.risk_id))
  const list = data.risks
    .filter(
      (r) => !(r.origin_item_id && raisedHere.has(r.origin_item_id)) && (updatedHere.has(r.id) || (!readOnly && isOpenRisk(r.status))),
    )
    .sort((a, b) => b.score - a.score || a.ref.localeCompare(b.ref))

  return (
    <details open className="card" data-section="risk-followup">
      <summary>
        <strong>Opvolging risico's</strong> ({list.length})
      </summary>
      {list.length === 0 && (
        <p className="muted">{readOnly ? 'Geen risico-opvolging genoteerd in deze vergadering.' : "Geen open risico's om op te volgen."}</p>
      )}
      {list.map((r) => (
        <div key={r.id} data-risk={r.ref} style={{ padding: '0.35rem 0', borderTop: '1px solid #f1f1f1' }}>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
            <strong>{r.ref}</strong>
            <ScoreBadge probability={r.probability} impact={r.impact} />
            <span style={{ flex: 1 }}>{r.title}</span>
            <span style={{ fontSize: '0.9em' }}>{ownerName(r.owner_member_id)}</span>
            <span style={{ fontSize: '0.9em', color: '#666' }}>{RISK_STATUS_LABEL[r.status] ?? r.status}</span>
            {!readOnly && open !== r.id && <button onClick={() => setOpen(r.id)}>Opvolgen</button>}
            <button onClick={() => setHistory(history === r.id ? null : r.id)}>{history === r.id ? 'Verberg verloop' : 'Verloop'}</button>
          </div>
          {r.mitigation && <div style={{ fontSize: '0.85em', color: '#555', marginLeft: '1rem' }}>Maatregel: {r.mitigation}</div>}
          {data.riskUpdatesHere
            .filter((u) => u.risk_id === r.id)
            .map((u) => (
              <div key={u.id} style={{ fontSize: '0.9em', color: '#166534', marginLeft: '1rem' }}>
                ↳ {describeRiskUpdate(u)}
                {u.comment && <span style={{ color: '#444' }}> — {u.comment}</span>}
              </div>
            ))}
          {open === r.id && (
            <RiskFollowUpForm
              risk={r}
              meetingId={data.meeting.id}
              onCancel={() => setOpen(null)}
              onDone={() => {
                setOpen(null)
                onChanged()
              }}
            />
          )}
          {history === r.id && <RiskTimeline riskId={r.id} refreshKey={data.riskUpdatesHere.length} />}
        </div>
      ))}
    </details>
  )
}

/* ---------- Notulen ---------- */

function MinutesEditor({
  data,
  readOnly,
  risksEnabled,
  onChanged,
  onError,
}: {
  data: Data
  readOnly: boolean
  risksEnabled: boolean
  onChanged: () => void
  onError: (m: string) => void
}) {
  const [pasting, setPasting] = useState(false)
  const types = ITEM_TYPES.filter((t) => t !== 'risk' || risksEnabled)
  // Active topics, plus inactive ones that still hold items of this meeting.
  const topics = data.topics.filter((t) => t.is_active || data.items.some((x) => x.topic_no === t.topic_no))
  const sections: { topicNo: number | null; title: string }[] = topics.length
    ? topics.map((t) => ({ topicNo: t.topic_no, title: `${t.topic_no}. ${t.name}${t.is_active ? '' : ' (niet meer actief)'}` }))
    : [{ topicNo: null, title: 'Notulen' }]
  const orphans = topics.length ? data.items.filter((x) => x.topic_no === null) : []

  return (
    <div>
      {!readOnly && (
        <p>
          <button onClick={() => setPasting(!pasting)}>📋 Notities plakken (bv. uit OneNote)</button>{' '}
          <span style={{ color: '#666', fontSize: '0.85em' }}>
            Sneltoetsen in een punt: Enter = nieuw punt, Ctrl+1 Actie, Ctrl+2 Beslissing, Ctrl+3 Info
            {risksEnabled ? ', Ctrl+4 Risico' : ''}.
          </span>
        </p>
      )}
      {pasting && (
        <PastePanel
          data={data}
          types={types}
          onDone={() => {
            setPasting(false)
            onChanged()
          }}
          onError={onError}
        />
      )}
      {sections.map((s) => {
        const items = data.items.filter((x) => (s.topicNo === null ? !topics.length : x.topic_no === s.topicNo))
        const prev = s.topicNo === null ? [] : data.prevItems.filter((x) => x.topic_no === s.topicNo)
        return (
          <section key={s.title} className="card">
            <h2 style={{ fontSize: '1.05em', margin: 0 }}>{s.title}</h2>
            {prev.length > 0 && (
              <div style={{ background: '#f1f5f9', borderLeft: '3px solid #94a3b8', padding: '0.25rem 0.75rem', margin: '0.4rem 0' }}>
                <strong>Vorige keer</strong>{' '}
                <span className="muted">
                  ({meetingLabel(data.series.code, data.prev!.number)}, {fmtDate(data.prev!.meeting_date)})
                </span>
                <ItemList items={prev} />
              </div>
            )}
            {items.map((x) => (
              <ItemRow
                key={x.id}
                item={x}
                action={data.actions.find((a) => a.origin_item_id === x.id)}
                data={data}
                members={data.members}
                types={types}
                readOnly={readOnly}
                onChanged={onChanged}
                onError={onError}
              />
            ))}
            {!readOnly && <NewItemRow data={data} topicNo={s.topicNo} types={types} onChanged={onChanged} onError={onError} />}
            {readOnly && items.length === 0 && <p style={{ color: '#999', margin: '0.3rem 0' }}>—</p>}
          </section>
        )
      })}
      {orphans.length > 0 && (
        <section className="card">
          <h2 style={{ fontSize: '1.05em', margin: 0 }}>Zonder agendapunt</h2>
          {orphans.map((x) => (
            <ItemRow
              key={x.id}
              item={x}
              action={data.actions.find((a) => a.origin_item_id === x.id)}
              data={data}
              members={data.members}
              types={types}
              readOnly={readOnly}
              onChanged={onChanged}
              onError={onError}
            />
          ))}
        </section>
      )}
    </div>
  )
}

function TypeSelect({
  value,
  types,
  disabled,
  onChange,
}: {
  value: ItemType
  types: ItemType[]
  disabled?: boolean
  onChange: (t: ItemType) => void
}) {
  const list = types.includes(value) ? types : [...types, value]
  return (
    <select
      value={value}
      disabled={disabled}
      aria-label="Type"
      onChange={(e) => onChange(e.target.value as ItemType)}
      style={{ color: TYPE_COLOR[value], fontWeight: value === 'info' ? 'normal' : 'bold' }}
    >
      {list.map((t) => (
        <option key={t} value={t}>
          {ITEM_LABEL[t]}
        </option>
      ))}
    </select>
  )
}

function shortcutType(e: KeyboardEvent, types: ItemType[]): ItemType | null {
  if (!e.ctrlKey || !(e.key in ITEM_SHORTCUT)) return null
  const t = ITEM_SHORTCUT[e.key]
  return types.includes(t) ? t : null
}

function ItemRow({
  item,
  action,
  data,
  members,
  types,
  readOnly,
  onChanged,
  onError,
}: {
  item: Item
  action: ActionRow | undefined
  data: Data
  members: Member[]
  types: ItemType[]
  readOnly: boolean
  onChanged: () => void
  onError: (m: string) => void
}) {
  const [title, setTitle] = useState(item.title)
  const [body, setBody] = useState(item.body ?? '')
  const [showBody, setShowBody] = useState(!!item.body)

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await p
    onError(error ? minutesError(error.message) : '')
    onChanged()
  }
  const saveTitle = () => {
    const t = title.trim()
    if (!t) return setTitle(item.title)
    if (t !== item.title) run(supabase.from('minute_items').update({ title: t }).eq('id', item.id))
  }
  const setType = (t: ItemType) => run(supabase.from('minute_items').update({ type: t }).eq('id', item.id))
  const updateAction = (values: Record<string, string | null>) => action && run(supabase.from('actions').update(values).eq('id', action.id))

  return (
    <div style={{ padding: '0.3rem 0', borderTop: '1px solid #f1f1f1' }} data-item={item.ref}>
      <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
        <TypeSelect value={item.type} types={types} disabled={readOnly} onChange={setType} />
        <input
          value={title}
          disabled={readOnly}
          aria-label={`Punt ${item.ref}`}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          onKeyDown={(e) => {
            const t = shortcutType(e, types)
            if (t) {
              e.preventDefault()
              setType(t)
            } else if (e.key === 'Enter') {
              e.preventDefault()
              ;(e.target as HTMLInputElement).blur()
              const next = (e.target as HTMLElement).closest('section')?.querySelector<HTMLInputElement>('input[data-new-item]')
              next?.focus()
            }
          }}
          style={{ flex: 1 }}
        />
        <span style={{ color: '#888', fontSize: '0.8em', whiteSpace: 'nowrap' }}>{item.ref}</span>
        {!readOnly && !showBody && (
          <button title="Toelichting toevoegen" onClick={() => setShowBody(true)}>
            +
          </button>
        )}
        {!readOnly && (
          <button
            title="Punt verwijderen"
            onClick={() => {
              if (confirm(`Punt ${item.ref} verwijderen?`)) run(supabase.from('minute_items').delete().eq('id', item.id))
            }}
          >
            ✕
          </button>
        )}
      </div>
      {showBody && (
        <textarea
          value={body}
          disabled={readOnly}
          placeholder="Toelichting"
          aria-label={`Toelichting ${item.ref}`}
          rows={Math.max(2, body.split('\n').length)}
          onChange={(e) => setBody(e.target.value)}
          onBlur={() => {
            if (body !== (item.body ?? ''))
              run(
                supabase
                  .from('minute_items')
                  .update({ body: body.trim() || null })
                  .eq('id', item.id),
              )
          }}
          style={{ width: '100%', marginTop: '0.25rem' }}
        />
      )}
      {item.type === 'action' && action && (
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '0.25rem', fontSize: '0.9em', flexWrap: 'wrap' }}>
          <label>
            Eigenaar{' '}
            <select
              value={action.owner_member_id ?? ''}
              disabled={readOnly}
              onChange={(e) => updateAction({ owner_member_id: e.target.value || null })}
              style={{ borderColor: action.owner_member_id ? undefined : '#f59e0b' }}
            >
              <option value="">— kies —</option>
              {members
                .filter((m) => m.is_active || m.id === action.owner_member_id)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.company ? ` (${m.company})` : ''}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Deadline{' '}
            <input
              type="date"
              value={action.due_date ?? ''}
              disabled={readOnly}
              onChange={(e) => updateAction({ due_date: e.target.value || null })}
              style={{ borderColor: action.due_date ? undefined : '#f59e0b' }}
            />
          </label>
          <label>
            Prioriteit{' '}
            <select value={action.priority} disabled={readOnly} onChange={(e) => updateAction({ priority: e.target.value })}>
              {Object.entries(PRIORITY_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <ActionStatusNote action={action} data={data} />
        </div>
      )}
      {item.type === 'risk' && <RiskNote item={item} data={data} />}
      {item.type === 'decision' && <DecisionLink item={item} data={data} readOnly={readOnly} run={run} />}
    </div>
  )
}

/** Status of an action raised here; in issued minutes, the status at issue (and now, if different). */
function ActionStatusNote({ action, data }: { action: ActionRow; data: Data }) {
  const now = ACTION_STATUS_LABEL[action.status] ?? action.status
  const issuedAt = data.meeting.issued_at
  if (data.meeting.status !== 'issued' || !issuedAt) return <span className="muted">{now}</span>
  const before = data.raisedUpdates.filter((u) => u.action_id === action.id && u.created_at <= issuedAt)
  const atIssue = before.length ? before[before.length - 1].status_after : 'open'
  return (
    <span style={{ color: '#666' }} data-status-at-issue={atIssue}>
      {ACTION_STATUS_LABEL[atIssue] ?? atIssue}
      {atIssue !== action.status && <em> (nu: {now})</em>}
    </span>
  )
}

/** A risk item: its register entry, score and status, with a link to assess it in the register. */
function RiskNote({ item, data }: { item: Item; data: Data }) {
  const r = data.risks.find((x) => x.origin_item_id === item.id)
  if (!r) return null
  return (
    <div
      style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '0.25rem', fontSize: '0.9em', flexWrap: 'wrap' }}
      data-risk-note={r.ref}
    >
      <span>
        Register <strong>{r.ref}</strong>
      </span>
      <ScoreBadge probability={r.probability} impact={r.impact} />
      <span className="muted">{RISK_STATUS_LABEL[r.status] ?? r.status}</span>
      <Link to="../../risks" relative="path">
        Beoordelen in het register →
      </Link>
    </div>
  )
}

/** A decision can be about an existing action, and can close it. */
function DecisionLink({
  item,
  data,
  readOnly,
  run,
}: {
  item: Item
  data: Data
  readOnly: boolean
  run: (p: PromiseLike<{ error: { message: string } | null }>) => Promise<void>
}) {
  const linked = data.projectActions.find((a) => a.id === item.related_action_id)
  const options = data.projectActions.filter((a) => isOpenStatus(a.status) || a.id === item.related_action_id)
  if (readOnly && !linked) return null
  const closedHere = linked && data.updatesHere.some((u) => u.action_id === linked.id && !isOpenStatus(u.status_after))
  return (
    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '0.25rem', fontSize: '0.9em', flexWrap: 'wrap' }}>
      {readOnly ? (
        <span>
          Over actie <strong>{linked!.ref}</strong> {linked!.title}
        </span>
      ) : (
        <label>
          Over actie{' '}
          <select
            value={item.related_action_id ?? ''}
            aria-label={`Actie bij ${item.ref}`}
            onChange={(e) =>
              run(
                supabase
                  .from('minute_items')
                  .update({ related_action_id: e.target.value || null })
                  .eq('id', item.id),
              )
            }
          >
            <option value="">— geen —</option>
            {options.map((a) => (
              <option key={a.id} value={a.id}>
                {a.ref} {a.title}
              </option>
            ))}
          </select>
        </label>
      )}
      {linked && (closedHere || !isOpenStatus(linked.status)) && (
        <span style={{ color: '#166534' }}>✓ {ACTION_STATUS_LABEL[linked.status] ?? linked.status}</span>
      )}
      {linked && !readOnly && isOpenStatus(linked.status) && (
        <button
          onClick={() =>
            run(
              supabase.from('action_updates').insert({
                id: crypto.randomUUID(),
                action_id: linked.id,
                meeting_id: data.meeting.id,
                comment: `Beslissing ${item.ref}: ${item.title}`,
                status_after: 'done',
              }),
            )
          }
        >
          Actie afsluiten met deze beslissing
        </button>
      )}
    </div>
  )
}

function NewItemRow({
  data,
  topicNo,
  types,
  onChanged,
  onError,
}: {
  data: Data
  topicNo: number | null
  types: ItemType[]
  onChanged: () => void
  onError: (m: string) => void
}) {
  const [type, setType] = useState<ItemType>('info')
  const [title, setTitle] = useState('')
  const [saving, setSaving] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  async function add() {
    const t = title.trim()
    if (!t || saving) return
    setSaving(true)
    // Own id, no RETURNING (BUILD_PLAN progress log); item_no and ref come from the database.
    const { error } = await supabase.from('minute_items').insert({
      id: crypto.randomUUID(),
      project_id: data.series.project_id,
      meeting_id: data.meeting.id,
      type,
      title: t,
      topic_no: topicNo,
    })
    setSaving(false)
    if (error) {
      onError(minutesError(error.message))
      return
    }
    onError('')
    setTitle('')
    setType('info')
    onChanged()
    input.current?.focus()
  }

  return (
    <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', paddingTop: '0.3rem' }}>
      <TypeSelect value={type} types={types} onChange={setType} />
      <input
        ref={input}
        data-new-item
        value={title}
        placeholder="Nieuw punt… (Enter om toe te voegen)"
        aria-label={`Nieuw punt${topicNo !== null ? ` voor agendapunt ${topicNo}` : ''}`}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          const t = shortcutType(e, types)
          if (t) {
            e.preventDefault()
            setType(t)
          } else if (e.key === 'Enter') {
            e.preventDefault()
            add()
          }
        }}
        style={{ flex: 1 }}
      />
      <button onClick={add} disabled={!title.trim() || saving}>
        Toevoegen
      </button>
    </div>
  )
}

/* ---------- Notities plakken ---------- */

function PastePanel({ data, types, onDone, onError }: { data: Data; types: ItemType[]; onDone: () => void; onError: (m: string) => void }) {
  const topics = data.topics.filter((t) => t.is_active)
  const fallback = topics.length ? topics[topics.length - 1].topic_no : null
  const [text, setText] = useState('')
  const [blocks, setBlocks] = useState<PasteBlock[]>([])
  const [saving, setSaving] = useState(false)

  function parse(t: string) {
    setText(t)
    setBlocks(topics.length ? splitBlocks(t, topics) : [{ topicNo: null, head: '', lines: t.split('\n').filter((l) => l.trim()) }])
  }
  const allowed = (t: ItemType) => (types.includes(t) ? t : 'info')

  async function addAll() {
    setSaving(true)
    let n = 0
    for (const b of blocks) {
      for (const it of blockItems(b.lines)) {
        const { error } = await supabase.from('minute_items').insert({
          id: crypto.randomUUID(),
          project_id: data.series.project_id,
          meeting_id: data.meeting.id,
          type: allowed(it.type),
          title: it.title.slice(0, 500),
          body: it.body || null,
          topic_no: b.topicNo ?? fallback,
        })
        if (error) {
          onError(minutesError(error.message))
          setSaving(false)
          return
        }
        n++
      }
    }
    onError('')
    setSaving(false)
    alert(`${n} punt(en) toegevoegd.`)
    onDone()
  }

  return (
    <section className="card" style={{ background: 'var(--surface-alt)' }}>
      <h2 style={{ fontSize: '1.05em', marginTop: 0 }}>Notities plakken</h2>
      <p style={{ color: '#555', fontSize: '0.9em' }}>
        Plak je notities. Een korte regel die op een agendapunt lijkt (
        {topics
          .slice(0, 3)
          .map((t) => `"${t.name}"`)
          .join(', ')}
        …, ook genummerd of met een dubbele punt) start dat agendapunt. Regels met "Actie:", "Beslissing:"
        {types.includes('risk') ? ', "Risico:"' : ''} of "Info:" krijgen dat type; ingesprongen regels worden de toelichting van het punt
        erboven. Controleer de verdeling hieronder voor je toevoegt.
      </p>
      <textarea value={text} onChange={(e) => parse(e.target.value)} rows={8} style={{ width: '100%' }} placeholder="Plak hier…" />
      {blocks.map((b, i) => (
        <div
          key={i}
          style={{
            border: '1px solid #ddd',
            borderColor: b.topicNo === null && topics.length ? '#f59e0b' : '#ddd',
            borderRadius: 6,
            padding: '0.3rem 0.6rem',
            margin: '0.4rem 0',
          }}
        >
          {topics.length > 0 && (
            <select
              aria-label={`Agendapunt voor blok ${i + 1}`}
              value={b.topicNo ?? fallback ?? ''}
              onChange={(e) => setBlocks(blocks.map((x, j) => (j === i ? { ...x, topicNo: Number(e.target.value) } : x)))}
            >
              {topics.map((t) => (
                <option key={t.topic_no} value={t.topic_no}>
                  {t.topic_no}. {t.name}
                </option>
              ))}
            </select>
          )}
          {b.topicNo === null && topics.length > 0 && (
            <span style={{ color: '#b45309', fontSize: '0.85em' }}> geen kop herkend: kies zelf het agendapunt</span>
          )}
          {b.head && <span style={{ color: '#666', fontSize: '0.85em' }}> kop: "{b.head}"</span>}
          <ul style={{ margin: '0.2rem 0' }}>
            {blockItems(b.lines).map((it, k) => (
              <li key={k}>
                <strong style={{ color: TYPE_COLOR[allowed(it.type)] }}>{ITEM_LABEL[allowed(it.type)]}</strong> {it.title}
                {it.body && <div style={{ color: '#555', whiteSpace: 'pre-wrap', fontSize: '0.9em' }}>{it.body}</div>}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p>
        <button onClick={addAll} disabled={!blocks.length || saving}>
          {saving ? 'Toevoegen…' : 'Toevoegen aan de notulen'}
        </button>
      </p>
    </section>
  )
}
