import { supabase } from '../lib/supabase'

export default function Header({ title = 'Expenses', showSignOut = true }) {
  return (
    <>
      <header className="app-header">
        <h1 className="app-title">{title}</h1>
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
