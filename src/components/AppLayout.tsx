import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useCompany } from '../lib/CompanyContext'
import { supabase } from '../lib/supabase'

const cls = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : undefined)

/** Header with the company-wide menu and the signed-in user, around every page after login. */
export default function AppLayout() {
  const { isCompanyStaff, isCompanyAdmin, fullName, email, loading } = useCompany()
  const { pathname } = useLocation()

  return (
    <>
      <header className="app-header">
        <Link to="/projects" className="brand">
          PM Tool
        </Link>
        <nav aria-label="Hoofdmenu">
          <NavLink to="/projects" className={cls} end>
            Projecten
          </NavLink>
          <NavLink to="/my-actions" className={cls}>
            Mijn acties
          </NavLink>
          {isCompanyStaff && (
            <>
              <NavLink to="/clients" className={cls}>
                Klanten
              </NavLink>
              <NavLink to="/contacts" className={cls}>
                Contacten
              </NavLink>
              <NavLink to="/meeting-types" className={cls}>
                Vergadertypes
              </NavLink>
            </>
          )}
          {isCompanyAdmin && (
            <NavLink to="/users" className={cls}>
              Gebruikers
            </NavLink>
          )}
        </nav>
        <div className="user">
          <Link to="/profile" title="Mijn profiel" className="name">
            {fullName || email}
          </Link>
          <button onClick={() => supabase.auth.signOut()}>Afmelden</button>
        </div>
      </header>
      {!loading && !fullName && pathname !== '/profile' && (
        <div className="name-prompt">
          <p className="warning" role="status">
            Je naam is nog niet ingevuld, daardoor zien collega's enkel je e-mailadres. <Link to="/profile">Vul je naam in</Link>.
          </p>
        </div>
      )}
      <Outlet />
    </>
  )
}
