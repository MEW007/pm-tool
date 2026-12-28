import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../lib/AuthContext'
import { useCompany } from '../lib/CompanyContext'
import { dutchError, ROLE_LABEL } from '../lib/labels'
import { supabase } from '../lib/supabase'

/** Mijn profiel: the user's own name (profiles.full_name), shown to colleagues instead of the e-mail address. */
export default function Profile() {
  const { session } = useAuth()
  const { fullName, email, role, reload } = useCompany()
  const [name, setName] = useState(fullName ?? '')
  const [alsoMembers, setAlsoMembers] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => setName(fullName ?? ''), [fullName])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return setError('Vul je naam in.')
    setSaving(true)
    setError('')
    setNotice('')
    // also the name you appear under in your projects' teams (attendance, action owner), if ticked
    const { error } = await supabase.rpc('set_profile_name', {
      p_profile_id: session!.user.id,
      p_name: n,
      p_update_members: alsoMembers,
    })
    setSaving(false)
    if (error) return setError(dutchError(error.message))
    setNotice('Opgeslagen.')
    reload(true)
  }

  return (
    <main className="page narrow">
      <h1>Mijn profiel</h1>
      <form onSubmit={handleSubmit} className="card stack" aria-label="Profiel">
        {error && <p className="error">{error}</p>}
        {notice && <p className="notice">{notice}</p>}
        <label style={{ display: 'block' }}>
          Naam
          <br />
          <input value={name} onChange={(e) => setName(e.target.value)} style={{ width: '100%' }} aria-label="Naam" autoFocus={!fullName} />
        </label>
        <label style={{ display: 'block' }}>
          <input type="checkbox" checked={alsoMembers} onChange={(e) => setAlsoMembers(e.target.checked)} /> Ook gebruiken als mijn naam in
          de teams van mijn projecten
        </label>
        <p className="muted small">
          E-mail: {email} · Rol: {role ? ROLE_LABEL[role] : ROLE_LABEL.none}
        </p>
        <button type="submit" disabled={saving}>
          {saving ? 'Opslaan…' : 'Opslaan'}
        </button>
      </form>
    </main>
  )
}
