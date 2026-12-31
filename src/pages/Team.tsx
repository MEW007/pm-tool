import { useEffect, useState, type FormEvent } from 'react'
import { dutchError } from '../lib/labels'
import { useProject } from '../lib/ProjectContext'
import { supabase } from '../lib/supabase'

type Member = {
  id: string
  project_id: string
  profile_id: string | null
  name: string
  email: string | null
  role: string | null
  company: string | null
  access_level: 'admin' | 'editor' | null
  is_active: boolean
}

const ACCESS_LABEL: Record<string, string> = { admin: 'Projectbeheerder', editor: 'Bewerker' }
const accessLabel = (m: Member) => (m.access_level ? ACCESS_LABEL[m.access_level] : m.profile_id ? 'Lezer' : 'geen login')

export default function Team() {
  const { project, isAdmin } = useProject()
  const [members, setMembers] = useState<Member[] | null>(null)
  const [error, setError] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [linkingId, setLinkingId] = useState<string | null>(null)

  async function loadMembers() {
    const { data, error } = await supabase
      .from('project_members')
      .select('id, project_id, profile_id, name, email, role, company, access_level, is_active')
      .eq('project_id', project!.id)
      .order('name')
    if (error) setError(dutchError(error.message))
    else setMembers(data)
  }

  useEffect(() => {
    if (project) loadMembers()
  }, [project])

  if (members === null) return <p className="muted">Laden…</p>

  return (
    <div>
      <h1>Team</h1>
      <p className="muted">
        Iedereen die in dit project vergadert of acties krijgt, ook externen zonder login. Een teamlid met een login kan je rechten geven:{' '}
        <b>Bewerker</b> neemt notulen en volgt op, <b>Projectbeheerder</b> beheert ook reeksen, team en instellingen.
      </p>
      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Naam</th>
              <th>E-mail</th>
              <th>Functie</th>
              <th>Firma</th>
              <th>Rechten</th>
              <th>Actief</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {members.map((m) =>
              editingId === m.id ? (
                <EditRow
                  key={m.id}
                  member={m}
                  onDone={() => {
                    setEditingId(null)
                    loadMembers()
                  }}
                />
              ) : linkingId === m.id ? (
                <LinkRow
                  key={m.id}
                  member={m}
                  onDone={() => {
                    setLinkingId(null)
                    loadMembers()
                  }}
                />
              ) : (
                <tr key={m.id} style={{ opacity: m.is_active ? 1 : 0.6 }}>
                  <td>{m.name}</td>
                  <td>{m.email}</td>
                  <td>{m.role}</td>
                  <td>{m.company}</td>
                  <td>{accessLabel(m)}</td>
                  <td>{m.is_active ? 'Ja' : 'Nee'}</td>
                  {isAdmin && (
                    <td className="row-actions">
                      <button onClick={() => setEditingId(m.id)}>Bewerken</button>{' '}
                      {!m.profile_id && <button onClick={() => setLinkingId(m.id)}>Login koppelen</button>}
                    </td>
                  )}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>

      {isAdmin &&
        (showAdd ? (
          <AddForm
            projectId={project!.id}
            onDone={() => {
              setShowAdd(false)
              loadMembers()
            }}
            onCancel={() => setShowAdd(false)}
          />
        ) : (
          <p>
            <button onClick={() => setShowAdd(true)}>+ Teamlid toevoegen</button>
          </p>
        ))}
    </div>
  )
}

type ContactOption = {
  id: string
  full_name: string
  company: string | null
  function: string | null
  email: string | null
}

function AddForm({ projectId, onDone, onCancel }: { projectId: string; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('')
  const [company, setCompany] = useState('')
  const [contactId, setContactId] = useState('')
  const [contacts, setContacts] = useState<ContactOption[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  // Company address book (migration 006); empty for users without a company role.
  useEffect(() => {
    supabase
      .from('contacts')
      .select('id, full_name, company, function, email')
      .eq('is_active', true)
      .order('full_name')
      .then(({ data }) => setContacts(data ?? []))
  }, [])

  function pickContact(id: string) {
    setContactId(id)
    const c = contacts.find((x) => x.id === id)
    if (!c) return
    setName(c.full_name)
    setEmail(c.email ?? '')
    setRole(c.function ?? '')
    setCompany(c.company ?? '')
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    const { error } = await supabase.from('project_members').insert({
      project_id: projectId,
      contact_id: contactId || null,
      name,
      email: email || null,
      role: role || null,
      company: company || null,
    })
    if (error) {
      setError(dutchError(error.message))
      setSaving(false)
    } else {
      onDone()
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card" style={{ maxWidth: 460 }} aria-label="Teamlid toevoegen">
      <h2>Teamlid toevoegen</h2>
      {error && <p className="error">{error}</p>}
      {contacts.length > 0 && (
        <>
          <label>
            Kies uit adresboek (optioneel)
            <br />
            <select value={contactId} onChange={(e) => pickContact(e.target.value)} style={{ width: '100%' }}>
              <option value="">— nieuwe persoon —</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name}
                  {c.company ? ` (${c.company})` : ''}
                </option>
              ))}
            </select>
          </label>
          <br />
        </>
      )}
      <label>
        Naam
        <br />
        <input required value={name} onChange={(e) => setName(e.target.value)} style={{ width: '100%' }} />
      </label>
      <br />
      <label>
        E-mail
        <br />
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: '100%' }} />
      </label>
      <br />
      <label>
        Functie
        <br />
        <input value={role} onChange={(e) => setRole(e.target.value)} style={{ width: '100%' }} />
      </label>
      <br />
      <label>
        Firma
        <br />
        <input value={company} onChange={(e) => setCompany(e.target.value)} style={{ width: '100%' }} />
      </label>
      <br />
      <button type="submit" disabled={saving}>
        {saving ? 'Opslaan…' : 'Toevoegen'}
      </button>{' '}
      <button type="button" onClick={onCancel}>
        Annuleren
      </button>
    </form>
  )
}

function EditRow({ member, onDone }: { member: Member; onDone: () => void }) {
  const [name, setName] = useState(member.name)
  const [email, setEmail] = useState(member.email ?? '')
  const [role, setRole] = useState(member.role ?? '')
  const [company, setCompany] = useState(member.company ?? '')
  const [accessLevel, setAccessLevel] = useState(member.access_level ?? '')
  const [isActive, setIsActive] = useState(member.is_active)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    setSaving(true)
    const { error } = await supabase
      .from('project_members')
      .update({
        name,
        email: email || null,
        role: role || null,
        company: company || null,
        access_level: member.profile_id ? accessLevel || null : null,
        is_active: isActive,
      })
      .eq('id', member.id)
    if (error) {
      setError(dutchError(error.message))
      setSaving(false)
    } else {
      onDone()
    }
  }

  return (
    <tr>
      <td colSpan={7}>
        {error && <p className="error">{error}</p>}
        <div className="toolbar" style={{ margin: 0 }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Naam" aria-label="Naam" />
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail" aria-label="E-mail" />
          <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Functie" aria-label="Functie" />
          <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Firma" aria-label="Firma" />
          {member.profile_id && (
            <select value={accessLevel} onChange={(e) => setAccessLevel(e.target.value)} aria-label="Rechten">
              <option value="">Lezer</option>
              <option value="editor">Bewerker</option>
              <option value="admin">Projectbeheerder</option>
            </select>
          )}
          <label>
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Actief
          </label>
          <button className="primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Opslaan…' : 'Opslaan'}
          </button>
          <button onClick={onDone}>Annuleren</button>
        </div>
      </td>
    </tr>
  )
}

type Login = { id: string; full_name: string | null; email: string }

/** Link a team member to a colleague's login (they must have signed in once). */
function LinkRow({ member, onDone }: { member: Member; onDone: () => void }) {
  const [logins, setLogins] = useState<Login[] | null>(null)
  const [profileId, setProfileId] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    Promise.all([
      supabase.from('profiles').select('id, full_name, email').order('full_name', { nullsFirst: false }),
      supabase.from('project_members').select('profile_id').eq('project_id', member.project_id),
    ]).then(([pr, pm]) => {
      const taken = new Set(((pm.data as { profile_id: string | null }[]) ?? []).map((x) => x.profile_id))
      const list = ((pr.data as Login[]) ?? []).filter((p) => !taken.has(p.id))
      setLogins(list)
      // suggest the login with the same e-mail address
      const same = list.find((p) => member.email && p.email.toLowerCase() === member.email.toLowerCase())
      if (same) setProfileId(same.id)
    })
  }, [member])

  async function handleLink() {
    if (!profileId) return setError('Kies een login.')
    setSaving(true)
    setError('')
    const { error } = await supabase.from('project_members').update({ profile_id: profileId, access_level: 'editor' }).eq('id', member.id)
    setSaving(false)
    if (error) setError(dutchError(error.message))
    else onDone()
  }

  return (
    <tr>
      <td colSpan={7}>
        {error && <p className="error">{error}</p>}
        <p style={{ marginTop: 0 }}>
          Koppel <b>{member.name}</b> aan de login van een collega. Hij of zij krijgt de rechten <b>Bewerker</b> (aan te passen met
          Bewerken). Staat de collega er niet tussen? Die moet zich eerst één keer aanmelden.
        </p>
        {logins !== null && logins.length === 0 ? (
          <div className="toolbar" style={{ margin: 0 }}>
            <p className="warning" role="status" style={{ margin: 0 }}>
              Er is geen login om te koppelen: elke collega met een login staat al in dit team. Een login kan maar één keer per project
              gekoppeld zijn. Nieuwe collega's verschijnen hier zodra ze zich één keer aangemeld hebben.
            </p>
            <button onClick={onDone}>Sluiten</button>
          </div>
        ) : (
          <div className="toolbar" style={{ margin: 0 }}>
            <select value={profileId} onChange={(e) => setProfileId(e.target.value)} aria-label="Login" disabled={logins === null}>
              <option value="">{logins === null ? 'Laden…' : '— kies een collega —'}</option>
              {(logins ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name ? `${p.full_name} (${p.email})` : p.email}
                </option>
              ))}
            </select>
            <button className="primary" onClick={handleLink} disabled={saving}>
              {saving ? 'Koppelen…' : 'Koppelen'}
            </button>
            <button onClick={onDone}>Annuleren</button>
          </div>
        )}
      </td>
    </tr>
  )
}
