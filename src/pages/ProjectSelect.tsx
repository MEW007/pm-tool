import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import AdminNav from '../components/AdminNav'
import { useAuth } from '../lib/AuthContext'
import { useCompany } from '../lib/CompanyContext'
import { dutchError, KIND_LABEL, type ProjectKind } from '../lib/labels'
import { supabase } from '../lib/supabase'

type Project = {
  id: string
  code: string
  name: string
  description: string | null
  kind: ProjectKind
  client_id: string | null
}
type ClientOption = { id: string; name: string }

const KIND_ORDER: ProjectKind[] = ['job', 'client', 'team']

export default function ProjectSelect() {
  const { session } = useAuth()
  const { isCompanyStaff, loading: roleLoading, error: roleError } = useCompany()
  const navigate = useNavigate()
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [clients, setClients] = useState<ClientOption[]>([])
  const [showCreate, setShowCreate] = useState(false)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [kind, setKind] = useState<ProjectKind>('job')
  const [clientId, setClientId] = useState('')
  const [yourName, setYourName] = useState('')
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)

  async function loadProjects() {
    const { data, error } = await supabase
      .from('projects')
      .select('id, code, name, description, kind, client_id')
      .order('name')
    if (error) setError(dutchError(error.message))
    else setProjects(data as Project[])
  }

  useEffect(() => {
    loadProjects()
    supabase
      .from('clients')
      .select('id, name')
      .order('name')
      .then(({ data }) => setClients(data ?? []))
  }, [])

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (kind === 'client' && !clientId) {
      setError('Een klantproject moet aan een klant gekoppeld zijn.')
      return
    }
    setCreating(true)

    // Generate the id ourselves instead of letting the DB default assign one
    // and reading it back via .select(): a fresh project has no project_members
    // row yet, so projects_select's membership check can't pass for it yet --
    // and Postgres requires a row to satisfy a SELECT policy before RETURNING
    // can hand it back, even though the INSERT policy itself allows it.
    const projectId = crypto.randomUUID()

    const { error: projectError } = await supabase.from('projects').insert({
      id: projectId,
      code: code.trim(),
      name: name.trim(),
      description: description.trim() || null,
      kind,
      client_id: clientId || null,
    })

    if (projectError) {
      setError(dutchError(projectError.message))
      setCreating(false)
      return
    }

    const { error: memberError } = await supabase.from('project_members').insert({
      project_id: projectId,
      profile_id: session!.user.id,
      name: yourName.trim(),
      email: session!.user.email,
      access_level: 'admin',
    })

    if (memberError) {
      setError(dutchError(memberError.message))
      setCreating(false)
      return
    }

    navigate(`/projects/${projectId}`)
  }

  if (projects === null || roleLoading) return <main style={{ padding: '2rem' }}>Laden…</main>

  const clientName = (id: string | null) => clients.find((c) => c.id === id)?.name

  return (
    <main style={{ fontFamily: 'sans-serif', padding: '2rem', maxWidth: 600 }}>
      <AdminNav />
      <h1>Projecten</h1>
      {roleError && <p style={{ color: 'crimson' }}>{roleError}</p>}
      {error && <p style={{ color: 'crimson' }}>{error}</p>}

      {!isCompanyStaff && !roleError && (
        <p style={{ background: '#fffbeb', border: '1px solid #fcd34d', padding: '0.5rem 0.75rem' }}>
          Je account heeft nog geen bedrijfsrol. Een beheerder moet je eerst toegang geven (Gebruikers). Daarna zie je
          hier je projecten.
        </p>
      )}

      {projects.length === 0 && !showCreate && isCompanyStaff && <p>Je bent nog geen lid van een project.</p>}

      {KIND_ORDER.map((k) => {
        const list = projects.filter((p) => p.kind === k)
        if (!list.length) return null
        return (
          <section key={k}>
            <h2 style={{ fontSize: '1em', color: '#555', marginBottom: 0 }}>{KIND_LABEL[k]}</h2>
            <ul style={{ listStyle: 'none', padding: 0 }}>
              {list.map((p) => (
                <li key={p.id} style={{ margin: '0.5rem 0' }}>
                  <button
                    onClick={() => navigate(`/projects/${p.id}`)}
                    style={{ width: '100%', textAlign: 'left', padding: '0.75rem' }}
                  >
                    <strong>{p.name}</strong> ({p.code})
                    {clientName(p.client_id) && <span style={{ color: '#666' }}> · {clientName(p.client_id)}</span>}
                    {p.description && <div style={{ fontSize: '0.9em', color: '#666' }}>{p.description}</div>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}

      {isCompanyStaff &&
        (showCreate ? (
          <form onSubmit={handleCreate} style={{ marginTop: '1rem' }}>
            <h2>Nieuw project</h2>
            <label>
              Soort
              <br />
              <select value={kind} onChange={(e) => setKind(e.target.value as ProjectKind)} style={{ width: '100%' }}>
                {KIND_ORDER.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
            <br />
            <label>
              Code (kort, bv. 2027-014 of TEAM)
              <br />
              <input required value={code} onChange={(e) => setCode(e.target.value)} style={{ width: '100%' }} />
            </label>
            <br />
            <label>
              Naam
              <br />
              <input required value={name} onChange={(e) => setName(e.target.value)} style={{ width: '100%' }} />
            </label>
            <br />
            {kind !== 'team' && (
              <>
                <label>
                  Klant{kind === 'client' ? '' : ' (optioneel)'}
                  <br />
                  <select value={clientId} onChange={(e) => setClientId(e.target.value)} style={{ width: '100%' }}>
                    <option value="">—</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <br />
              </>
            )}
            <label>
              Omschrijving (optioneel)
              <br />
              <input value={description} onChange={(e) => setDescription(e.target.value)} style={{ width: '100%' }} />
            </label>
            <br />
            <label>
              Jouw naam (zichtbaar voor het team)
              <br />
              <input required value={yourName} onChange={(e) => setYourName(e.target.value)} style={{ width: '100%' }} />
            </label>
            <br />
            <button type="submit" disabled={creating}>
              {creating ? 'Aanmaken…' : 'Project aanmaken'}
            </button>{' '}
            <button type="button" onClick={() => setShowCreate(false)}>
              Annuleren
            </button>
          </form>
        ) : (
          <button onClick={() => setShowCreate(true)}>+ Nieuw project</button>
        ))}
    </main>
  )
}
