import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'

export default function Header({ title = 'Expenses', showSignOut = true, back }) {
  return (
    <>
      <header className="app-header">
        <div className="header-left">
          {back && (
            <Link to={back} className="link-btn back-link" aria-label="Back">
              ‹
            </Link>
          )}
          <Link to="/" className="header-logo-link" aria-label="Home">
            <img src="/jra-logo-white.png" alt="JRA" className="header-logo" />
          </Link>
          <span className="header-divider" aria-hidden="true" />
          <h1 className="app-title">{title}</h1>
        </div>
        {showSignOut && (
          <button className="link-btn" onClick={() => supabase.auth.signOut()}>
            Sign out
          </button>
        )}
      </header>
      <div className="accent-bar" />
    </>
  )
}
