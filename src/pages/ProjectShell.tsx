import { NavLink, Outlet } from 'react-router-dom'
import { KIND_LABEL } from '../lib/labels'
import { ProjectProvider, useProject } from '../lib/ProjectContext'

const cls = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : undefined)

function Shell() {
  const { project, loading, isAdmin } = useProject()

  if (loading) return <main className="page muted">Laden…</main>
  if (!project) return <main className="page">Project niet gevonden, of je bent geen lid van dit project.</main>

  return (
    <div className="project-shell">
      <nav className="project-nav" aria-label="Projectmenu">
        <NavLink to="/projects" className="back">
          ← Alle projecten
        </NavLink>
        <div className="title">{project.name}</div>
        <div className="kind">
          {KIND_LABEL[project.kind]} · {project.code}
        </div>
        <div className="links">
          <NavLink to="meetings" className={cls}>
            Vergaderingen
          </NavLink>
          <NavLink to="actions" className={cls}>
            Acties
          </NavLink>
          <NavLink to="decisions" className={cls}>
            Beslissingen
          </NavLink>
          {project.risks_enabled && (
            <NavLink to="risks" className={cls}>
              Risico's
            </NavLink>
          )}
          <NavLink to="team" className={cls}>
            Team
          </NavLink>
          <NavLink to="dashboard" className={cls}>
            Dashboard
          </NavLink>
          {isAdmin && (
            <NavLink to="settings" className={cls}>
              Instellingen
            </NavLink>
          )}
        </div>
      </nav>
      <main className="project-main">
        <Outlet />
      </main>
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
