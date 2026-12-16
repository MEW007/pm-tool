import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { KIND_LABEL, type ProjectKind } from '../lib/labels'
import {
  fmtDate,
  meetingLabel,
  minutesError,
  STATUS_LABEL,
  today,
  type Meeting,
  type Member,
  type Series,
} from '../lib/meetings'
import { useProject } from '../lib/ProjectContext'
import { supabase } from '../lib/supabase'

type MeetingType = { id: string; code: string; name: string; project_kind: ProjectKind; is_active: boolean; sort: number }

// Vergaderingen of a project: meeting series (from a meeting type) and their meetings.
export default function Meetings() {
  const { project, isAdmin, membership } = useProject()
  const canEdit = membership?.access_level === 'admin' || membership?.access_level === 'editor'
  const [series, setSeries] = useState<Series[] | null>(null)
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [types, setTypes] = useState<MeetingType[]>([])
  const [error, setError] = useState('')
  const [newSeries, setNewSeries] = useState(false)
  const [newMeetingFor, setNewMeetingFor] = useState<Series | null>(null)

  const load = useCallback(async () => {
    if (!project) return
    const [s, m, t] = await Promise.all([
      supabase
        .from('meeting_series')
        .select('id, project_id, code, subject, default_location, is_active, meeting_type_id')
        .eq('project_id', project.id)
        .order('code'),
      supabase
        .from('meetings')
        .select('id, series_id, number, meeting_date, start_time, end_time, location, status, issued_at')
        .eq('project_id', project.id)
        .order('number', { ascending: false }),
      supabase.from('meeting_types').select('id, code, name, project_kind, is_active, sort').order('sort'),
    ])
    if (s.error) setError(minutesError(s.error.message))
    else setSeries(s.data as Series[])
    setMeetings((m.data as Meeting[]) ?? [])
    setTypes((t.data as MeetingType[]) ?? [])
  }, [project])

  useEffect(() => {
    load()
  }, [load])

  if (!project) return null
  if (series === null) return <p>Laden…</p>

  const typeName = (id: string | null) => types.find((t) => t.id === id)?.name

  return (
    <div style={{ maxWidth: 800 }}>
      <h1>Vergaderingen</h1>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      {series.length === 0 && (
        <p style={{ color: '#666' }}>
          Nog geen vergaderreeksen in dit project.{' '}
          {isAdmin ? 'Maak hieronder een reeks aan, bv. een Werfvergadering.' : 'Een projectbeheerder maakt de reeksen aan.'}
        </p>
      )}

      {series.map((s) => {
        const list = meetings.filter((m) => m.series_id === s.id)
        return (
          <section key={s.id} style={{ border: '1px solid #ddd', borderRadius: 6, padding: '0.75rem 1rem', margin: '1rem 0' }}>
            <h2 style={{ fontSize: '1.1em', margin: 0 }}>
              {s.subject} <span style={{ color: '#666', fontWeight: 'normal' }}>({s.code})</span>
            </h2>
            <div style={{ color: '#666', fontSize: '0.9em' }}>
              {typeName(s.meeting_type_id) ? `Type: ${typeName(s.meeting_type_id)}` : 'Zonder vergadertype (geen agendapunten)'}
              {s.default_location && ` · ${s.default_location}`}
            </div>
            <ul style={{ listStyle: 'none', padding: 0 }}>
              {list.map((m) => (
                <li key={m.id} style={{ padding: '0.25rem 0' }}>
                  <Link to={`${m.id}`}>
                    <strong>{meetingLabel(s.code, m.number)}</strong> · {fmtDate(m.meeting_date)}
                    {m.start_time && ` ${m.start_time.slice(0, 5)}`}
                  </Link>{' '}
                  <span
                    style={{
                      fontSize: '0.8em',
                      padding: '0 0.4em',
                      borderRadius: '0.6em',
                      background: m.status === 'issued' ? '#dcfce7' : '#fef3c7',
                      color: m.status === 'issued' ? '#166534' : '#92400e',
                    }}
                  >
                    {STATUS_LABEL[m.status]}
                  </span>
                </li>
              ))}
              {list.length === 0 && <li style={{ color: '#666' }}>Nog geen vergaderingen.</li>}
            </ul>
            {canEdit &&
              (newMeetingFor?.id === s.id ? (
                <NewMeetingForm series={s} projectId={project.id} onCancel={() => setNewMeetingFor(null)} />
              ) : (
                <button onClick={() => setNewMeetingFor(s)}>+ Nieuwe vergadering</button>
              ))}
          </section>
        )
      })}

      {isAdmin &&
        (newSeries ? (
          <NewSeriesForm
            projectId={project.id}
            projectKind={project.kind}
            types={types.filter((t) => t.is_active)}
            takenCodes={series.map((s) => s.code)}
            onDone={() => {
              setNewSeries(false)
              load()
            }}
            onCancel={() => setNewSeries(false)}
          />
        ) : (
          <p>
            <button onClick={() => setNewSeries(true)}>+ Nieuwe vergaderreeks</button>
          </p>
        ))}
    </div>
  )
}

function NewMeetingForm({ series, projectId, onCancel }: { series: Series; projectId: string; onCancel: () => void }) {
  const navigate = useNavigate()
  const [date, setDate] = useState(today())
  const [start, setStart] = useState('')
  const [location, setLocation] = useState(series.default_location ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    // Own id: the number and the attendees are filled in by database triggers.
    const id = crypto.randomUUID()
    const { error } = await supabase.from('meetings').insert({
      id,
      project_id: projectId,
      series_id: series.id,
      meeting_date: date,
      start_time: start || null,
      location: location.trim() || null,
    })
    if (error) {
      setError(minutesError(error.message))
      setSaving(false)
    } else navigate(`${id}`)
  }

  return (
    <form onSubmit={handleSubmit} style={{ background: '#f8fafc', padding: '0.5rem 0.75rem', borderRadius: 6 }}>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      <label>
        Datum <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
      </label>{' '}
      <label>
        Uur <input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
      </label>{' '}
      <label>
        Plaats <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="bv. werfkeet" />
      </label>{' '}
      <button type="submit" disabled={saving}>
        {saving ? 'Aanmaken…' : 'Vergadering aanmaken'}
      </button>{' '}
      <button type="button" onClick={onCancel}>
        Annuleren
      </button>
      <div style={{ color: '#666', fontSize: '0.85em', marginTop: '0.3rem' }}>
        Het volgnummer en de aanwezigen (van de vorige vergadering, of de standaard van de reeks) worden automatisch ingevuld.
      </div>
    </form>
  )
}

function NewSeriesForm({
  projectId,
  projectKind,
  types,
  takenCodes,
  onDone,
  onCancel,
}: {
  projectId: string
  projectKind: ProjectKind
  types: MeetingType[]
  takenCodes: string[]
  onDone: () => void
  onCancel: () => void
}) {
  const [showAll, setShowAll] = useState(false)
  const shown = types.filter((t) => showAll || t.project_kind === projectKind)
  const [typeId, setTypeId] = useState('')
  const [code, setCode] = useState('')
  const [subject, setSubject] = useState('')
  const [location, setLocation] = useState('')
  const [members, setMembers] = useState<Member[]>([])
  const [defaults, setDefaults] = useState<string[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    supabase
      .from('project_members')
      .select('id, name, company, role, is_active, profile_id')
      .eq('project_id', projectId)
      .eq('is_active', true)
      .order('name')
      .then(({ data }) => setMembers((data as Member[]) ?? []))
  }, [projectId])

  function pickType(id: string) {
    setTypeId(id)
    const t = types.find((x) => x.id === id)
    if (!t) return
    let c = t.code
    for (let n = 2; takenCodes.includes(c); n++) c = `${t.code}${n}`
    setCode(c)
    setSubject(t.name)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    const id = crypto.randomUUID()
    const { error } = await supabase.from('meeting_series').insert({
      id,
      project_id: projectId,
      code: code.trim().toUpperCase(),
      subject: subject.trim(),
      default_location: location.trim() || null,
      meeting_type_id: typeId || null,
    })
    if (error) {
      setError(minutesError(error.message))
      setSaving(false)
      return
    }
    if (defaults.length) {
      const r = await supabase.from('series_default_attendees').insert(defaults.map((m) => ({ series_id: id, member_id: m })))
      if (r.error) {
        setError(minutesError(r.error.message))
        setSaving(false)
        return
      }
    }
    onDone()
  }

  return (
    <form onSubmit={handleSubmit} style={{ marginTop: '1rem', maxWidth: 500 }}>
      <h2>Nieuwe vergaderreeks</h2>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      <label>
        Vergadertype
        <br />
        <select required value={typeId} onChange={(e) => pickType(e.target.value)} style={{ width: '100%' }}>
          <option value="">— kies —</option>
          {shown.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({t.code})
            </option>
          ))}
        </select>
      </label>
      <label style={{ fontSize: '0.9em' }}>
        <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Ook types voor andere
        soorten projecten tonen (dit project: {KIND_LABEL[projectKind]})
      </label>
      <br />
      <label>
        Code (komt in de referenties, bv. {code || 'WV'}-03-02)
        <br />
        <input required value={code} onChange={(e) => setCode(e.target.value)} style={{ width: '100%' }} />
      </label>
      <br />
      <label>
        Onderwerp
        <br />
        <input required value={subject} onChange={(e) => setSubject(e.target.value)} style={{ width: '100%' }} />
      </label>
      <br />
      <label>
        Vaste plaats (optioneel)
        <br />
        <input value={location} onChange={(e) => setLocation(e.target.value)} style={{ width: '100%' }} />
      </label>
      <fieldset style={{ marginTop: '0.5rem' }}>
        <legend>Standaard aanwezigen (voor de eerste vergadering)</legend>
        {members.length === 0 && <span style={{ color: '#666' }}>Nog geen teamleden; voeg ze toe onder Team.</span>}
        {members.map((m) => (
          <label key={m.id} style={{ display: 'block' }}>
            <input
              type="checkbox"
              checked={defaults.includes(m.id)}
              onChange={(e) => setDefaults(e.target.checked ? [...defaults, m.id] : defaults.filter((x) => x !== m.id))}
            />{' '}
            {m.name}
            {m.company && <span style={{ color: '#666' }}> ({m.company})</span>}
          </label>
        ))}
      </fieldset>
      <p>
        <button type="submit" disabled={saving}>
          {saving ? 'Aanmaken…' : 'Reeks aanmaken'}
        </button>{' '}
        <button type="button" onClick={onCancel}>
          Annuleren
        </button>
      </p>
    </form>
  )
}
