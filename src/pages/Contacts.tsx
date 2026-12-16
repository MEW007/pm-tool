import { useEffect, useState, type FormEvent } from 'react'
import AdminNav from '../components/AdminNav'
import { useAuth } from '../lib/AuthContext'
import { useCompany } from '../lib/CompanyContext'
import { dutchError } from '../lib/labels'
import { supabase } from '../lib/supabase'
import { NoAccess } from './Clients'

type Contact = {
  id: string
  full_name: string
  company: string | null
  client_id: string | null
  function: string | null
  email: string | null
  phone: string | null
  is_active: boolean
  created_by: string | null
}
type ClientOption = { id: string; name: string }

// Contacten: company-wide address book. Staff read and add; an admin or the
// person who added a contact can change it (RLS: 006).
export default function Contacts() {
  const { session } = useAuth()
  const { isCompanyStaff, isCompanyAdmin, loading: roleLoading } = useCompany()
  const [contacts, setContacts] = useState<Contact[] | null>(null)
  const [clients, setClients] = useState<ClientOption[]>([])
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Contact | 'new' | null>(null)
  const [showInactive, setShowInactive] = useState(false)

  async function load() {
    const [c, k] = await Promise.all([
      supabase
        .from('contacts')
        .select('id, full_name, company, client_id, function, email, phone, is_active, created_by')
        .order('full_name'),
      supabase.from('clients').select('id, name').eq('is_active', true).order('name'),
    ])
    if (c.error) setError(dutchError(c.error.message))
    else setContacts(c.data)
    if (k.data) setClients(k.data)
  }

  useEffect(() => {
    if (isCompanyStaff) load()
  }, [isCompanyStaff])

  if (roleLoading) return <main style={{ padding: '2rem' }}>Laden…</main>
  if (!isCompanyStaff) return <NoAccess />

  const clientName = (id: string | null) => clients.find((c) => c.id === id)?.name ?? ''
  const q = query.trim().toLowerCase()
  const shown = (contacts ?? []).filter(
    (c) =>
      (showInactive || c.is_active) &&
      (!q ||
        [c.full_name, c.company, c.function, c.email, c.phone, clientName(c.client_id)]
          .join(' ')
          .toLowerCase()
          .includes(q)),
  )
  const canEdit = (c: Contact) => isCompanyAdmin || c.created_by === session?.user.id

  return (
    <main style={{ fontFamily: 'sans-serif', padding: '2rem', maxWidth: 1000 }}>
      <AdminNav />
      <h1>Contacten</h1>
      <p style={{ color: '#666' }}>
        Adresboek van externe en interne contactpersonen. Een contact voeg je één keer toe en kies je daarna in elk projectteam.
      </p>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      <input
        type="search"
        placeholder="Zoek op naam, firma, functie, e-mail…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        style={{ width: '100%', maxWidth: 400 }}
      />{' '}
      <label>
        <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Toon ook
        niet-actieve
      </label>
      {contacts === null ? (
        <p>Laden…</p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '0.5rem' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid #ccc' }}>
              <th>Naam</th>
              <th>Firma</th>
              <th>Klant</th>
              <th>Functie</th>
              <th>E-mail</th>
              <th>Telefoon</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c.id} style={{ borderBottom: '1px solid #eee', color: c.is_active ? undefined : '#999' }}>
                <td>{c.full_name}</td>
                <td>{c.company}</td>
                <td>{clientName(c.client_id)}</td>
                <td>{c.function}</td>
                <td>{c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}</td>
                <td>{c.phone}</td>
                <td>{canEdit(c) && <button onClick={() => setEditing(c)}>Bewerken</button>}</td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={7} style={{ color: '#666', padding: '0.5rem 0' }}>
                  {q ? 'Geen contacten gevonden.' : 'Nog geen contacten.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
      {editing ? (
        <ContactForm
          contact={editing === 'new' ? null : editing}
          clients={clients}
          onDone={() => {
            setEditing(null)
            load()
          }}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <p>
          <button onClick={() => setEditing('new')}>+ Nieuw contact</button>
        </p>
      )}
    </main>
  )
}

function ContactForm({
  contact,
  clients,
  onDone,
  onCancel,
}: {
  contact: Contact | null
  clients: ClientOption[]
  onDone: () => void
  onCancel: () => void
}) {
  const [fullName, setFullName] = useState(contact?.full_name ?? '')
  const [company, setCompany] = useState(contact?.company ?? '')
  const [clientId, setClientId] = useState(contact?.client_id ?? '')
  const [fn, setFn] = useState(contact?.function ?? '')
  const [email, setEmail] = useState(contact?.email ?? '')
  const [phone, setPhone] = useState(contact?.phone ?? '')
  const [isActive, setIsActive] = useState(contact?.is_active ?? true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    const values = {
      full_name: fullName.trim(),
      company: company.trim() || null,
      client_id: clientId || null,
      function: fn.trim() || null,
      email: email.trim() || null,
      phone: phone.trim() || null,
      is_active: isActive,
    }
    const { error } = contact
      ? await supabase.from('contacts').update(values).eq('id', contact.id)
      : await supabase.from('contacts').insert(values)
    if (error) {
      setError(dutchError(error.message))
      setSaving(false)
    } else onDone()
  }

  const field = (label: string, value: string, set: (v: string) => void, type = 'text', required = false) => (
    <>
      <label>
        {label}
        <br />
        <input type={type} required={required} value={value} onChange={(e) => set(e.target.value)} style={{ width: '100%' }} />
      </label>
      <br />
    </>
  )

  return (
    <form onSubmit={handleSubmit} style={{ marginTop: '1rem', maxWidth: 450 }}>
      <h2>{contact ? 'Contact bewerken' : 'Nieuw contact'}</h2>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      {field('Naam', fullName, setFullName, 'text', true)}
      {field('Firma', company, setCompany)}
      <label>
        Klant (optioneel)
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
      {field('Functie', fn, setFn)}
      {field('E-mail', email, setEmail, 'email')}
      {field('Telefoon', phone, setPhone, 'tel')}
      {contact && (
        <label>
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Actief
        </label>
      )}
      <p>
        <button type="submit" disabled={saving}>
          {saving ? 'Opslaan…' : 'Opslaan'}
        </button>{' '}
        <button type="button" onClick={onCancel}>
          Annuleren
        </button>
      </p>
    </form>
  )
}
