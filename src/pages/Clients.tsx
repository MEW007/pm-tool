import { useEffect, useState, type FormEvent } from 'react'
import AdminNav from '../components/AdminNav'
import { useCompany } from '../lib/CompanyContext'
import { dutchError } from '../lib/labels'
import { supabase } from '../lib/supabase'

type Client = {
  id: string
  name: string
  vat_number: string | null
  address: string | null
  is_active: boolean
}

// Klanten (company-wide). Readable by staff, maintained by company admins (RLS: 006).
export default function Clients() {
  const { isCompanyStaff, isCompanyAdmin, loading: roleLoading } = useCompany()
  const [clients, setClients] = useState<Client[] | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Client | 'new' | null>(null)
  const [showInactive, setShowInactive] = useState(false)

  async function load() {
    const { data, error } = await supabase.from('clients').select('id, name, vat_number, address, is_active').order('name')
    if (error) setError(dutchError(error.message))
    else setClients(data)
  }

  useEffect(() => {
    if (isCompanyStaff) load()
  }, [isCompanyStaff])

  if (roleLoading) return <main style={{ padding: '2rem' }}>Laden…</main>
  if (!isCompanyStaff) return <NoAccess />

  const shown = (clients ?? []).filter((c) => showInactive || c.is_active)

  return (
    <main style={{ fontFamily: 'sans-serif', padding: '2rem', maxWidth: 900 }}>
      <AdminNav />
      <h1>Klanten</h1>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      <label>
        <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Toon ook
        niet-actieve klanten
      </label>
      {clients === null ? (
        <p>Laden…</p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '0.5rem' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid #ccc' }}>
              <th>Naam</th>
              <th>Btw-nummer</th>
              <th>Adres</th>
              <th>Actief</th>
              {isCompanyAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c.id} style={{ borderBottom: '1px solid #eee', color: c.is_active ? undefined : '#999' }}>
                <td>{c.name}</td>
                <td>{c.vat_number}</td>
                <td>{c.address}</td>
                <td>{c.is_active ? 'Ja' : 'Nee'}</td>
                {isCompanyAdmin && (
                  <td>
                    <button onClick={() => setEditing(c)}>Bewerken</button>
                  </td>
                )}
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={5} style={{ color: '#666', padding: '0.5rem 0' }}>
                  Nog geen klanten.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
      {isCompanyAdmin &&
        (editing ? (
          <ClientForm
            client={editing === 'new' ? null : editing}
            onDone={() => {
              setEditing(null)
              load()
            }}
            onCancel={() => setEditing(null)}
          />
        ) : (
          <p>
            <button onClick={() => setEditing('new')}>+ Nieuwe klant</button>
          </p>
        ))}
      {!isCompanyAdmin && <p style={{ color: '#666' }}>Klanten toevoegen of wijzigen kan enkel een beheerder.</p>}
    </main>
  )
}

function ClientForm({ client, onDone, onCancel }: { client: Client | null; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState(client?.name ?? '')
  const [vat, setVat] = useState(client?.vat_number ?? '')
  const [address, setAddress] = useState(client?.address ?? '')
  const [isActive, setIsActive] = useState(client?.is_active ?? true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    const values = { name: name.trim(), vat_number: vat.trim() || null, address: address.trim() || null, is_active: isActive }
    // No .select(): see BUILD_PLAN progress log (RETURNING needs a SELECT policy).
    const { error } = client
      ? await supabase.from('clients').update(values).eq('id', client.id)
      : await supabase.from('clients').insert(values)
    if (error) {
      setError(dutchError(error.message))
      setSaving(false)
    } else onDone()
  }

  return (
    <form onSubmit={handleSubmit} style={{ marginTop: '1rem', maxWidth: 450 }}>
      <h2>{client ? 'Klant bewerken' : 'Nieuwe klant'}</h2>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      <label>
        Naam
        <br />
        <input required value={name} onChange={(e) => setName(e.target.value)} style={{ width: '100%' }} />
      </label>
      <br />
      <label>
        Btw-nummer
        <br />
        <input value={vat} onChange={(e) => setVat(e.target.value)} placeholder="BE0123.456.789" style={{ width: '100%' }} />
      </label>
      <br />
      <label>
        Adres
        <br />
        <textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={2} style={{ width: '100%' }} />
      </label>
      <br />
      {client && (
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

export function NoAccess() {
  return (
    <main style={{ fontFamily: 'sans-serif', padding: '2rem', maxWidth: 600 }}>
      <h1>Geen toegang</h1>
      <p>Je account heeft nog geen bedrijfsrol. Vraag een beheerder om je toegang te geven (Gebruikers).</p>
    </main>
  )
}
