import type { ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from './components/AppLayout'
import ComingSoon from './components/ComingSoon'
import { AuthProvider, useAuth } from './lib/AuthContext'
import { CompanyProvider } from './lib/CompanyContext'
import Actions from './pages/Actions'
import Clients from './pages/Clients'
import Contacts from './pages/Contacts'
import Decisions from './pages/Decisions'
import Login from './pages/Login'
import MeetingPage from './pages/MeetingPage'
import Meetings from './pages/Meetings'
import MeetingTypes from './pages/MeetingTypes'
import MyActions from './pages/MyActions'
import Profile from './pages/Profile'
import ProjectSelect from './pages/ProjectSelect'
import ProjectSettings from './pages/ProjectSettings'
import ProjectShell from './pages/ProjectShell'
import Risks from './pages/Risks'
import Team from './pages/Team'
import Users from './pages/Users'

function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth()
  if (loading) return <main className="page muted">Laden…</main>
  if (!session) return <Navigate to="/login" replace />
  return <>{children}</>
}

function LoginRoute() {
  const { session, loading } = useAuth()
  if (loading) return <main className="page muted">Laden…</main>
  if (session) return <Navigate to="/projects" replace />
  return <Login />
}

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <CompanyProvider>
          <Routes>
            <Route path="/login" element={<LoginRoute />} />
            <Route
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route path="/projects" element={<ProjectSelect />} />
              <Route path="/projects/:projectId" element={<ProjectShell />}>
                <Route index element={<Navigate to="meetings" replace />} />
                <Route path="dashboard" element={<ComingSoon title="Dashboard" phase="fase 9" />} />
                <Route path="meetings" element={<Meetings />} />
                <Route path="meetings/:meetingId" element={<MeetingPage />} />
                <Route path="actions" element={<Actions />} />
                <Route path="decisions" element={<Decisions />} />
                <Route path="risks" element={<Risks />} />
                <Route path="team" element={<Team />} />
                <Route path="settings" element={<ProjectSettings />} />
              </Route>
              <Route path="/my-actions" element={<MyActions />} />
              <Route path="/clients" element={<Clients />} />
              <Route path="/contacts" element={<Contacts />} />
              <Route path="/users" element={<Users />} />
              <Route path="/meeting-types" element={<MeetingTypes />} />
              <Route path="/profile" element={<Profile />} />
            </Route>
            <Route path="*" element={<Navigate to="/projects" replace />} />
          </Routes>
        </CompanyProvider>
      </AuthProvider>
    </HashRouter>
  )
}
