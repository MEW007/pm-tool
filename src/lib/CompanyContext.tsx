import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useAuth } from './AuthContext'
import type { CompanyRole } from './labels'
import { dutchError } from './labels'
import { supabase } from './supabase'

type CompanyState = {
  role: CompanyRole
  /** profiles.full_name: empty until the user fills it in (Mijn profiel) */
  fullName: string | null
  email: string
  isCompanyAdmin: boolean
  isCompanyStaff: boolean
  loading: boolean
  error: string
  /** silent: refresh without showing the loading state */
  reload: (silent?: boolean) => void
}

const CompanyContext = createContext<CompanyState | undefined>(undefined)

// The signed-in user's company role (migration 006): 'admin', 'staff' or none, and their name.
export function CompanyProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const [role, setRole] = useState<CompanyRole>(null)
  const [fullName, setFullName] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const reload = useCallback((silent?: boolean) => {
    if (!session) {
      setRole(null)
      setFullName(null)
      setLoading(false)
      return
    }
    if (!silent) setLoading(true)
    supabase
      .from('profiles')
      .select('company_role, full_name')
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        setError(error ? dutchError(error.message) : '')
        setRole((data?.company_role as CompanyRole) ?? null)
        setFullName(data?.full_name?.trim() || null)
        setLoading(false)
      })
  }, [session])

  useEffect(() => {
    reload()
  }, [reload])

  return (
    <CompanyContext.Provider
      value={{
        role,
        fullName,
        email: session?.user.email ?? '',
        isCompanyAdmin: role === 'admin',
        isCompanyStaff: role === 'admin' || role === 'staff',
        loading,
        error,
        reload,
      }}
    >
      {children}
    </CompanyContext.Provider>
  )
}

export function useCompany() {
  const ctx = useContext(CompanyContext)
  if (!ctx) throw new Error('useCompany must be used inside CompanyProvider')
  return ctx
}
