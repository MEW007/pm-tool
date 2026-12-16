import { useEffect, useState } from 'react'
import AdminNav from '../components/AdminNav'
import { useAuth } from '../lib/AuthContext'
import { useCompany } from '../lib/CompanyContext'
import { dutchError, ROLE_LABEL, type CompanyRole } from '../lib/labels'
import { supabase } from '../lib/supabase'

type Profile = { id: string; full_name: string | null; email: string; company_role: CompanyRole }

// Gebruikers: company admins assign company roles (migration 006). A new
// colleague appears here after signing in once.
export default function Users() {
  const { session } = useAuth()
  const { isCompanyAdmin, loading: roleLoading } = useCompany()
  const [profiles, setProfiles] = useState<Profile[] | null>(null)
  const [error, setError] = useState('')
  const [savingId, setSavingId] = useState<string | null>(null)

  async function load() {
    const { data, error } = await supabase.from('profiles').select('id, full_name, email, company_role').order('email')
    if (error) setError(dutchError(error.message))
    else setProfiles(data as Profile[])
  }

  useEffect(() => {
    if (isCompanyAdmin) load()
  }, [isCompanyAdmin])

  async function setRole(p: Profile, value: string) {
    setSavingId(p.id)
    setError('')
    const { error } = await supabase
      .from('profiles')
      .update({ company_role: value || null })
      .eq('id', p.id)
    if (error) setError(dutchError(error.message))
    await load()
    setSavingId(null)
  }

  if (roleLoading) return <main style={{ padding: '2rem' }}>Laden…</main>
  if (!isCompanyAdmin)
    return (
      <main style={{ fontFamily: 'sans-serif', padding: '2rem' }}>
        <AdminNav />
        <h1>Gebruikers</h1>
        <p>Alleen een beheerder kan gebruikers beheren.</p>
      </main>
    )

  const pending = (profiles ?? []).filter((p) => !p.company_role).length

  return (
    <main style={{ fontFamily: 'sans-serif', padding: '2rem', maxWidth: 800 }}>
      <AdminNav />
      <h1>Gebruikers</h1>
      <p style={{ color: '#666' }}>
        Een nieuwe collega meldt zich één keer aan en verschijnt dan hier. Geef hem of haar de rol <b>Medewerker</b> (ziet
        adresboek, klanten en de eigen projecten) of <b>Beheerder</b> (beheert gebruikers en klanten en kan alle projecten
        lezen). Externen (klant, architect, onderaannemer) krijgen geen login.
      </p>
      {pending > 0 && <p style={{ color: '#b45309' }}>{pending} gebruiker(s) wachten op een rol.</p>}
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      {profiles === null ? (
        <p>Laden…</p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid #ccc' }}>
              <th>Naam</th>
              <th>E-mail</th>
              <th>Rol</th>
            </tr>
          </thead>
          <tbody>
            {profiles.map((p) => {
              const self = p.id === session?.user.id
              return (
                <tr key={p.id} style={{ borderBottom: '1px solid #eee' }}>
                  <td>{p.full_name ?? '—'}</td>
                  <td>{p.email}</td>
                  <td>
                    <select
                      value={p.company_role ?? ''}
                      disabled={self || savingId === p.id}
                      title={self ? 'Je kan je eigen rol niet wijzigen (zo sluit je jezelf niet buiten).' : undefined}
                      onChange={(e) => setRole(p, e.target.value)}
                    >
                      <option value="">{ROLE_LABEL.none}</option>
                      <option value="staff">{ROLE_LABEL.staff}</option>
                      <option value="admin">{ROLE_LABEL.admin}</option>
                    </select>
                    {self && <span style={{ color: '#666' }}> (jij)</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </main>
  )
}
