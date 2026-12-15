import { useEffect, useState, type FormEvent } from 'react'
import { dutchError, KIND_LABEL, type ProjectKind } from '../lib/labels'
import { useProject } from '../lib/ProjectContext'
import { supabase } from '../lib/supabase'

type ClientOption = { id: string; name: string }

// Projectinstellingen (project admins): code, name, kind, client, risk register switch.
export default function ProjectSettings() {
  const { project, isAdmin, reload } = useProject()
  const [code, setCode] = useState(project?.code ?? '')
  const [name, setName] = useState(project?.name ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [kind, setKind] = useState<ProjectKind>(project?.kind ?? 'job')
  const [clientId, setClientId] = useState(project?.client_id ?? '')
  const [risksEnabled, setRisksEnabled] = useState(project?.risks_enabled ?? false)
  const [clients, setClients] = useState<ClientOption[]>([])
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    supabase
      .from('clients')
      .select('id, name')
      .eq('is_active', true)
      .order('name')
      .then(({ data }) => setClients(data ?? []))
  }, [])

  if (!project) return null
  if (!isAdmin) return <p>Alleen een projectbeheerder kan de instellingen wijzigen.</p>

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setSaved(false)
    setError('')
    if (kind === 'client' && !clientId) {
      setError('Een klantproject moet aan een klant gekoppeld zijn.')
      setSaving(false)
      return
    }
    const { error } = await supabase
      .from('projects')
      .update({
        code: code.trim(),
        name: name.trim(),
        description: description.trim() || null,
        kind,
        client_id: clientId || null,
        risks_enabled: risksEnabled,
      })
      .eq('id', project!.id)
    setSaving(false)
    if (error) setError(dutchError(error.message))
    else {
      setSaved(true)
      reload(true)
    }
  }

  return (
    <form onSubmit={handleSubmit} style={{ maxWidth: 500 }}>
      <h1>Instellingen</h1>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      {saved && <p style={{ color: 'green' }}>Opgeslagen.</p>}
      <label>
        Code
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
      <label>
        Omschrijving
        <br />
        <input value={description} onChange={(e) => setDescription(e.target.value)} style={{ width: '100%' }} />
      </label>
      <br />
      <label>
        Soort project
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
      {clients.length === 0 && (
        <div style={{ color: '#666', fontSize: '0.9em' }}>Nog geen klanten: een beheerder voegt ze toe onder Klanten.</div>
      )}
      <br />
      <label>
        <input type="checkbox" checked={risksEnabled} onChange={(e) => setRisksEnabled(e.target.checked)} /> Risicoregister
        gebruiken voor dit project
      </label>
      <p>
        <button type="submit" disabled={saving}>
          {saving ? 'Opslaan…' : 'Opslaan'}
        </button>
      </p>
    </form>
  )
}
