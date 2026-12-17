import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from './AuthContext'
import type { ProjectKind } from './labels'
import { supabase } from './supabase'

export type Project = {
  id: string
  code: string
  name: string
  description: string | null
  kind: ProjectKind
  client_id: string | null
  risks_enabled: boolean
}

type Membership = {
  id: string
  access_level: 'admin' | 'editor' | null
}

type ProjectState = {
  project: Project | null
  membership: Membership | null
  loading: boolean
  isAdmin: boolean
  reload: (silent?: boolean) => void
}

const ProjectContext = createContext<ProjectState | undefined>(undefined)

export function ProjectProvider({ children }: { children: ReactNode }) {
  const { projectId } = useParams()
  const { session } = useAuth()
  const [project, setProject] = useState<Project | null>(null)
  const [membership, setMembership] = useState<Membership | null>(null)
  const [loading, setLoading] = useState(true)

  // silent = refresh the data without showing "Loading…" (keeps the current page mounted).
  const reload = useCallback((silent = false) => {
    if (!projectId || !session) return
    if (!silent) setLoading(true)

    Promise.all([
      supabase
        .from('projects')
        .select('id, code, name, description, kind, client_id, risks_enabled')
        .eq('id', projectId)
        .single(),
      supabase
        .from('project_members')
        .select('id, access_level')
        .eq('project_id', projectId)
        .eq('profile_id', session.user.id)
        .maybeSingle(),
    ]).then(([projectRes, memberRes]) => {
      setProject((projectRes.data as Project) ?? null)
      setMembership(memberRes.data ?? null)
      setLoading(false)
    })
  }, [projectId, session])

  useEffect(() => {
    reload()
  }, [reload])

  return (
    <ProjectContext.Provider
      value={{ project, membership, loading, isAdmin: membership?.access_level === 'admin', reload }}
    >
      {children}
    </ProjectContext.Provider>
  )
}

export function useProject() {
  const ctx = useContext(ProjectContext)
  if (!ctx) throw new Error('useProject must be used inside ProjectProvider')
  return ctx
}
