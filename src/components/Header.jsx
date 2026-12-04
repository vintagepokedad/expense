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
