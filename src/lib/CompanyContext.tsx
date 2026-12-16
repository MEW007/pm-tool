import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useAuth } from './AuthContext'
import type { CompanyRole } from './labels'
import { dutchError } from './labels'
import { supabase } from './supabase'

type CompanyState = {
  role: CompanyRole
  isCompanyAdmin: boolean
  isCompanyStaff: boolean
  loading: boolean
  error: string
  reload: () => void
}

const CompanyContext = createContext<CompanyState | undefined>(undefined)

// The signed-in user's company role (migration 006): 'admin', 'staff' or none.
export function CompanyProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const [role, setRole] = useState<CompanyRole>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const reload = useCallback(() => {
    if (!session) {
      setRole(null)
      setLoading(false)
      return
    }
    setLoading(true)
    supabase
      .from('profiles')
      .select('company_role')
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        setError(error ? dutchError(error.message) : '')
        setRole((data?.company_role as CompanyRole) ?? null)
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
