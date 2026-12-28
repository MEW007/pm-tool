import { useEffect, useState } from 'react'
import { useAuth } from '../lib/AuthContext'
import { useCompany } from '../lib/CompanyContext'
import { dutchError, ROLE_LABEL, type CompanyRole } from '../lib/labels'
import { supabase } from '../lib/supabase'

type Profile = { id: string; full_name: string | null; email: string; company_role: CompanyRole }

// Gebruikers: company admins assign company roles (migration 006). A new
// colleague appears here after signing in once.
export default function Users() {
  const { session } = useAuth()
  const { isCompanyAdmin, loading: roleLoading, reload: reloadSelf } = useCompany()
  const [profiles, setProfiles] = useState<Profile[] | null>(null)
  const [error, setError] = useState('')
  const [savingId, setSavingId] = useState<string | null>(null)

  async function load() {
    const { data, error } = await supabase.from('profiles').select('id, full_name, email, company_role').order('full_name', { nullsFirst: true }).order('email')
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

  async function setName(p: Profile, value: string) {
    const n = value.trim()
    if (!n || n === (p.full_name ?? '')) return
    setSavingId(p.id)
    setError('')
    // the name is also copied to this person's rows in project teams
    const { error } = await supabase.rpc('set_profile_name', { p_profile_id: p.id, p_name: n, p_update_members: true })
    if (error) setError(dutchError(error.message))
    await load()
    if (p.id === session?.user.id) reloadSelf(true)
    setSavingId(null)
  }

  if (roleLoading) return <main className="page muted">Laden…</main>
  if (!isCompanyAdmin)
    return (
      <main className="page">
        <h1>Gebruikers</h1>
        <p>Alleen een beheerder kan gebruikers beheren.</p>
      </main>
    )

  const pending = (profiles ?? []).filter((p) => !p.company_role).length

  return (
    <main className="page narrow">
      <h1>Gebruikers</h1>
      <p className="muted">
        Een nieuwe collega meldt zich één keer aan en verschijnt dan hier. Geef hem of haar de rol <b>Medewerker</b> (ziet adresboek,
        klanten en de eigen projecten) of <b>Beheerder</b> (beheert gebruikers en klanten en kan alle projecten lezen). Externen (klant,
        architect, onderaannemer) krijgen geen login.
      </p>
      <p className="muted">Zonder naam zien collega's enkel het e-mailadres. Iedereen kan de eigen naam invullen onder Mijn profiel; hier kan een beheerder elke naam invullen of verbeteren (ook in de teams van die persoon).</p>
      {pending > 0 && <p className="warning">{pending} gebruiker(s) wachten op een rol.</p>}
      {error && <p className="error">{error}</p>}
      {profiles === null ? (
        <p>Laden…</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Naam</th>
                <th>E-mail</th>
                <th>Rol</th>
              </tr>
            </thead>
            <tbody>
              {profiles.map((p) => {
                const self = p.id === session?.user.id
                return (
                  <tr key={p.id} data-user={p.email}>
                    <td>
                      <input
                        key={p.full_name ?? ''}
                        defaultValue={p.full_name ?? ''}
                        placeholder="naam invullen"
                        aria-label={`Naam ${p.email}`}
                        disabled={savingId === p.id}
                        onBlur={(e) => setName(p, e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                        style={{ width: '100%', minWidth: 160, borderColor: p.full_name ? undefined : 'var(--warning)' }}
                      />
                    </td>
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
                      {self && <span className="muted"> (jij)</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  )
}
