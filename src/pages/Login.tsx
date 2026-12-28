import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

export default function Login() {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setStatus('sending')
    setError('')

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL },
    })

    if (error) {
      setStatus('error')
      setError(
        error.message.toLowerCase().includes('rate limit')
          ? 'Er werden te veel aanmeldlinks verstuurd. Wacht even en probeer het dan opnieuw.'
          : error.message,
      )
    } else {
      setStatus('sent')
    }
  }

  return (
    <main className="page" style={{ maxWidth: 420, paddingTop: '12vh' }}>
      <div className="card" style={{ padding: 'var(--s5)' }}>
        <h1 style={{ marginBottom: 'var(--s1)' }}>PM Tool</h1>
        <p className="muted" style={{ marginTop: 0 }}>
          Vergaderingen, notulen, acties en risico's.
        </p>
        {status === 'sent' ? (
          <p className="notice">Kijk in je mailbox: je kreeg een aanmeldlink. Open hem in deze browser; hij blijft één uur geldig.</p>
        ) : (
          <form onSubmit={handleSubmit} className="stack">
            <label htmlFor="email">E-mailadres</label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{ width: '100%' }}
            />
            <button type="submit" disabled={status === 'sending'} style={{ width: '100%' }}>
              {status === 'sending' ? 'Versturen…' : 'Stuur me een aanmeldlink'}
            </button>
            {status === 'error' && <p className="error">{error}</p>}
          </form>
        )}
      </div>
    </main>
  )
}
