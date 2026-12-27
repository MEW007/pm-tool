import type { ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import ComingSoon from './components/ComingSoon'
import { AuthProvider, useAuth } from './lib/AuthContext'
import { CompanyProvider } from './lib/CompanyContext'
import { supabase } from './lib/supabase'
import Actions from './pages/Actions'
import Clients from './pages/Clients'
import Contacts from './pages/Contacts'
import Decisions from './pages/Decisions'
import Login from './pages/Login'
import MeetingPage from './pages/MeetingPage'
import Meetings from './pages/Meetings'
import MeetingTypes from './pages/MeetingTypes'
import MyActions from './pages/MyActions'
import ProjectSelect from './pages/ProjectSelect'
import ProjectSettings from './pages/ProjectSettings'
import ProjectShell from './pages/ProjectShell'
import Risks from './pages/Risks'
import Team from './pages/Team'
import Users from './pages/Users'

function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth()
  if (loading) return <main style={{ padding: '2rem' }}>Loading…</main>
  if (!session) return <Navigate to="/login" replace />
  return <>{children}</>
}

function LoginRoute() {
  const { session, loading } = useAuth()
  if (loading) return <main style={{ padding: '2rem' }}>Loading…</main>
  if (session) return <Navigate to="/projects" replace />
  return <Login />
}

function SignOutButton() {
  return (
    <button
      onClick={() => supabase.auth.signOut()}
      style={{ position: 'fixed', top: '1rem', right: '1rem' }}
    >
      Sign out
    </button>
  )
}

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <CompanyProvider>
        <Routes>
          <Route path="/login" element={<LoginRoute />} />
          <Route
            path="/projects"
            element={
              <RequireAuth>
                <SignOutButton />
                <ProjectSelect />
              </RequireAuth>
            }
          />
          <Route
            path="/projects/:projectId"
            element={
              <RequireAuth>
                <SignOutButton />
                <ProjectShell />
              </RequireAuth>
            }
          >
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<ComingSoon title="Dashboard" phase="Phase 9" />} />
            <Route path="meetings" element={<Meetings />} />
            <Route path="meetings/:meetingId" element={<MeetingPage />} />
            <Route path="actions" element={<Actions />} />
            <Route path="decisions" element={<Decisions />} />
            <Route path="risks" element={<Risks />} />
            <Route path="team" element={<Team />} />
            <Route path="settings" element={<ProjectSettings />} />
          </Route>
          {[
            ['/my-actions', <MyActions />],
            ['/clients', <Clients />],
            ['/contacts', <Contacts />],
            ['/users', <Users />],
            ['/meeting-types', <MeetingTypes />],
          ].map(([path, page]) => (
            <Route
              key={path as string}
              path={path as string}
              element={
                <RequireAuth>
                  <SignOutButton />
                  {page}
                </RequireAuth>
              }
            />
          ))}
          <Route path="*" element={<Navigate to="/projects" replace />} />
        </Routes>
        </CompanyProvider>
      </AuthProvider>
    </HashRouter>
  )
}
