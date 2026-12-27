import { NavLink, Outlet } from 'react-router-dom'
import { KIND_LABEL } from '../lib/labels'
import { ProjectProvider, useProject } from '../lib/ProjectContext'

const linkStyle = ({ isActive }: { isActive: boolean }) => ({
  display: 'block',
  padding: '0.5rem 0',
  fontWeight: isActive ? 'bold' : 'normal',
})

function Shell() {
  const { project, loading, isAdmin } = useProject()

  if (loading) return <main style={{ padding: '2rem' }}>Loading…</main>
  if (!project) return <main style={{ padding: '2rem' }}>Project not found, or you're not a member.</main>

  return (
    <div style={{ display: 'flex', fontFamily: 'sans-serif', minHeight: '100vh' }}>
      <nav style={{ width: 200, borderRight: '1px solid #ddd', padding: '1rem' }}>
        <div style={{ marginBottom: '1rem' }}>
          <NavLink to="/projects">← All projects</NavLink>
        </div>
        <h2 style={{ fontSize: '1.1em', marginBottom: 0 }}>{project.name}</h2>
        <div style={{ fontSize: '0.85em', color: '#666', marginBottom: '1rem' }}>{KIND_LABEL[project.kind]}</div>
        <NavLink to="dashboard" style={linkStyle}>
          Dashboard
        </NavLink>
        <NavLink to="meetings" style={linkStyle}>
          Vergaderingen
        </NavLink>
        <NavLink to="actions" style={linkStyle}>
          Acties
        </NavLink>
        <NavLink to="decisions" style={linkStyle}>
          Beslissingen
        </NavLink>
        {project.risks_enabled && (
          <NavLink to="risks" style={linkStyle}>
            Risico's
          </NavLink>
        )}
        <NavLink to="team" style={linkStyle}>
          Team
        </NavLink>
        {isAdmin && (
          <NavLink to="settings" style={linkStyle}>
            Instellingen
          </NavLink>
        )}
      </nav>
      <div style={{ flex: 1, padding: '2rem' }}>
        <Outlet />
      </div>
    </div>
  )
}

export default function ProjectShell() {
  return (
    <ProjectProvider>
      <Shell />
    </ProjectProvider>
  )
}
