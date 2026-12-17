import { NavLink } from 'react-router-dom'
import { useCompany } from '../lib/CompanyContext'

const linkStyle = ({ isActive }: { isActive: boolean }) => ({ fontWeight: isActive ? 'bold' : 'normal' })

// Links between the company-wide screens, shown above the project list and on each admin page.
export default function AdminNav() {
  const { isCompanyStaff, isCompanyAdmin } = useCompany()
  if (!isCompanyStaff) return null
  return (
    <nav style={{ display: 'flex', gap: '1rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
      <NavLink to="/projects" style={linkStyle} end>
        Projecten
      </NavLink>
      <NavLink to="/my-actions" style={linkStyle}>
        Mijn acties
      </NavLink>
      <NavLink to="/clients" style={linkStyle}>
        Klanten
      </NavLink>
      <NavLink to="/contacts" style={linkStyle}>
        Contacten
      </NavLink>
      <NavLink to="/meeting-types" style={linkStyle}>
        Vergadertypes
      </NavLink>
      {isCompanyAdmin && (
        <NavLink to="/users" style={linkStyle}>
          Gebruikers
        </NavLink>
      )}
    </nav>
  )
}
