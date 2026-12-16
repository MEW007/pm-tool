import { useEffect, useState, type FormEvent } from 'react'
import AdminNav from '../components/AdminNav'
import { useCompany } from '../lib/CompanyContext'
import { dutchError, KIND_LABEL, type ProjectKind } from '../lib/labels'
import { supabase } from '../lib/supabase'
import { NoAccess } from './Clients'

type MeetingType = {
  id: string
  code: string
  name: string
  project_kind: ProjectKind
  sort: number
  is_active: boolean
}
type Topic = { meeting_type_id: string; topic_no: number; name: string; sort: number; is_active: boolean }

// Vergadertypes: company-wide templates with numbered agenda topics (migration 007).
// Staff read them; company admins rename, deactivate and add. Topic numbers never
// change and topics are never deleted, so existing minutes stay readable. A meeting
// series takes a copy of the topics when it is created; later changes here do not
// touch existing series.
export default function MeetingTypes() {
  const { isCompanyStaff, isCompanyAdmin, loading: roleLoading } = useCompany()
  const [types, setTypes] = useState<MeetingType[] | null>(null)
  const [topics, setTopics] = useState<Topic[]>([])
  const [error, setError] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [adding, setAdding] = useState(false)

  async function load() {
    const [t, x] = await Promise.all([
      supabase.from('meeting_types').select('id, code, name, project_kind, sort, is_active').order('sort'),
      supabase.from('meeting_type_topics').select('meeting_type_id, topic_no, name, sort, is_active').order('sort'),
    ])
    if (t.error) setError(dutchError(t.error.message))
    else setTypes(t.data as MeetingType[])
    if (x.data) setTopics(x.data as Topic[])
  }

  useEffect(() => {
    if (isCompanyStaff) load()
  }, [isCompanyStaff])

  if (roleLoading) return <main style={{ padding: '2rem' }}>Laden…</main>
  if (!isCompanyStaff) return <NoAccess />

  const shown = (types ?? []).filter((t) => showInactive || t.is_active)

  return (
    <main style={{ fontFamily: 'sans-serif', padding: '2rem', maxWidth: 900 }}>
      <AdminNav />
      <h1>Vergadertypes</h1>
      <p style={{ color: '#666' }}>
        Sjablonen voor vergaderreeksen. Een nieuwe reeks krijgt een kopie van de agendapunten van haar type; wijzigingen
        hier gelden enkel voor reeksen die je daarna aanmaakt. Agendapunten houden altijd hun nummer: hernoemen kan,
        verwijderen niet (zet ze dan op niet-actief).
      </p>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      <label>
        <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Toon ook
        niet-actieve types en agendapunten
      </label>
      {types === null ? (
        <p>Laden…</p>
      ) : (
        shown.map((t) => (
          <TypeCard
            key={t.id}
            type={t}
            topics={topics.filter((x) => x.meeting_type_id === t.id && (showInactive || x.is_active))}
            canEdit={isCompanyAdmin}
            onChange={load}
            onError={setError}
          />
        ))
      )}
      {isCompanyAdmin &&
        (adding ? (
          <NewTypeForm
            onDone={() => {
              setAdding(false)
              load()
            }}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <p>
            <button onClick={() => setAdding(true)}>+ Nieuw vergadertype</button>
          </p>
        ))}
      {!isCompanyAdmin && <p style={{ color: '#666' }}>Vergadertypes wijzigen kan enkel een beheerder.</p>}
    </main>
  )
}

function TypeCard({
  type,
  topics,
  canEdit,
  onChange,
  onError,
}: {
  type: MeetingType
  topics: Topic[]
  canEdit: boolean
  onChange: () => void
  onError: (m: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(type.name)
  const [newTopic, setNewTopic] = useState('')

  async function run(promise: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await promise
    if (error) onError(dutchError(error.message))
    else onError('')
    onChange()
  }

  return (
    <section
      style={{
        border: '1px solid #ddd',
        borderRadius: 6,
        padding: '0.75rem 1rem',
        margin: '1rem 0',
        opacity: type.is_active ? 1 : 0.6,
      }}
    >
      <h2 style={{ fontSize: '1.1em', margin: 0 }}>
        {editing ? (
          <>
            <input value={name} onChange={(e) => setName(e.target.value)} />{' '}
            <button
              onClick={async () => {
                await run(supabase.from('meeting_types').update({ name: name.trim() }).eq('id', type.id))
                setEditing(false)
              }}
            >
              Opslaan
            </button>{' '}
            <button onClick={() => setEditing(false)}>Annuleren</button>
          </>
        ) : (
          <>
            {type.name} <span style={{ color: '#666', fontWeight: 'normal' }}>({type.code})</span>
          </>
        )}
      </h2>
      <div style={{ color: '#666', fontSize: '0.9em' }}>
        Voor projecten van het soort: {KIND_LABEL[type.project_kind]}
        {!type.is_active && ' · niet actief'}
      </div>
      {canEdit && !editing && (
        <p style={{ margin: '0.5rem 0' }}>
          <button onClick={() => setEditing(true)}>Naam wijzigen</button>{' '}
          <button onClick={() => run(supabase.from('meeting_types').update({ is_active: !type.is_active }).eq('id', type.id))}>
            {type.is_active ? 'Niet meer gebruiken' : 'Opnieuw gebruiken'}
          </button>
        </p>
      )}
      <ol style={{ listStyle: 'none', paddingLeft: 0 }}>
        {topics.map((x) => (
          <TopicRow key={x.topic_no} topic={x} canEdit={canEdit} run={run} />
        ))}
      </ol>
      {canEdit && (
        <form
          onSubmit={async (e: FormEvent) => {
            e.preventDefault()
            if (!newTopic.trim()) return
            await run(supabase.from('meeting_type_topics').insert({ meeting_type_id: type.id, name: newTopic.trim() }))
            setNewTopic('')
          }}
        >
          <input
            value={newTopic}
            onChange={(e) => setNewTopic(e.target.value)}
            placeholder="Nieuw agendapunt"
            aria-label={`Nieuw agendapunt voor ${type.name}`}
          />{' '}
          <button type="submit">+ Agendapunt</button>
        </form>
      )}
    </section>
  )
}

function TopicRow({
  topic,
  canEdit,
  run,
}: {
  topic: Topic
  canEdit: boolean
  run: (p: PromiseLike<{ error: { message: string } | null }>) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(topic.name)
  const where = (q: ReturnType<ReturnType<typeof supabase.from>['update']>) =>
    q.eq('meeting_type_id', topic.meeting_type_id).eq('topic_no', topic.topic_no)

  return (
    <li style={{ padding: '0.2rem 0', color: topic.is_active ? undefined : '#999' }}>
      <span style={{ display: 'inline-block', width: '2em' }}>{topic.topic_no}.</span>
      {editing ? (
        <>
          <input value={name} onChange={(e) => setName(e.target.value)} />{' '}
          <button
            onClick={async () => {
              await run(where(supabase.from('meeting_type_topics').update({ name: name.trim() })))
              setEditing(false)
            }}
          >
            Opslaan
          </button>{' '}
          <button onClick={() => setEditing(false)}>Annuleren</button>
        </>
      ) : (
        <>
          {topic.name}
          {!topic.is_active && ' (niet actief)'}
          {canEdit && (
            <>
              {' '}
              <button onClick={() => setEditing(true)}>Hernoemen</button>{' '}
              <button onClick={() => run(where(supabase.from('meeting_type_topics').update({ is_active: !topic.is_active })))}>
                {topic.is_active ? 'Uitschakelen' : 'Inschakelen'}
              </button>
            </>
          )}
        </>
      )}
    </li>
  )
}

function NewTypeForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [kind, setKind] = useState<ProjectKind>('job')
  const [topicsText, setTopicsText] = useState('Varia')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    // Own id instead of reading it back (no RETURNING, see BUILD_PLAN progress log).
    const id = crypto.randomUUID()
    const { error } = await supabase
      .from('meeting_types')
      .insert({ id, code: code.trim().toUpperCase(), name: name.trim(), project_kind: kind, sort: 1000 })
    if (error) {
      setError(error.message.includes('meeting_types_code_key') ? 'Deze code bestaat al.' : dutchError(error.message))
      setSaving(false)
      return
    }
    const names = topicsText.split('\n').map((s) => s.trim()).filter(Boolean)
    // One at a time, so each gets the next number in order.
    for (const n of names) {
      const r = await supabase.from('meeting_type_topics').insert({ meeting_type_id: id, name: n })
      if (r.error) {
        setError(dutchError(r.error.message))
        setSaving(false)
        return
      }
    }
    onDone()
  }

  return (
    <form onSubmit={handleSubmit} style={{ marginTop: '1rem', maxWidth: 450 }}>
      <h2>Nieuw vergadertype</h2>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      <label>
        Naam
        <br />
        <input required value={name} onChange={(e) => setName(e.target.value)} style={{ width: '100%' }} />
      </label>
      <br />
      <label>
        Code (kort, wordt ook de standaardcode van een reeks, bv. VV)
        <br />
        <input required value={code} onChange={(e) => setCode(e.target.value)} style={{ width: '100%' }} />
      </label>
      <br />
      <label>
        Voor projecten van het soort
        <br />
        <select value={kind} onChange={(e) => setKind(e.target.value as ProjectKind)} style={{ width: '100%' }}>
          {(Object.keys(KIND_LABEL) as ProjectKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </label>
      <br />
      <label>
        Agendapunten (één per regel, in volgorde)
        <br />
        <textarea value={topicsText} onChange={(e) => setTopicsText(e.target.value)} rows={6} style={{ width: '100%' }} />
      </label>
      <p>
        <button type="submit" disabled={saving}>
          {saving ? 'Opslaan…' : 'Vergadertype aanmaken'}
        </button>{' '}
        <button type="button" onClick={onCancel}>
          Annuleren
        </button>
      </p>
    </form>
  )
}
