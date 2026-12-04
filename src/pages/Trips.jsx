import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { fetchTrips, isActive } from '../lib/trips'
import { todayLocal } from '../lib/image'
import Header from '../components/Header.jsx'

function dateRange(t) {
  const fmt = (d) => {
    const [y, m, day] = d.split('-').map(Number)
    return new Date(y, m - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }
  if (t.start_date && t.end_date) return `${fmt(t.start_date)} – ${fmt(t.end_date)}`
  if (t.start_date) return `From ${fmt(t.start_date)}`
  return 'No dates'
}

const money = (n) => Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' })

export default function Trips({ session }) {
  const [trips, setTrips] = useState([])
  const [totals, setTotals] = useState({})
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ name: '', start_date: todayLocal(), end_date: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setTrips(await fetchTrips())
    const { data } = await supabase
      .from('expenses')
      .select('trip_id, amount')
      .eq('user_id', session.user.id)
      .not('trip_id', 'is', null)
    const t = {}
    ;(data || []).forEach((e) => {
      t[e.trip_id] = t[e.trip_id] || { count: 0, total: 0 }
      t[e.trip_id].count += 1
      t[e.trip_id].total += Number(e.amount || 0)
    })
    setTotals(t)
  }, [session.user.id])

  useEffect(() => { load() }, [load])

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  async function handleCreate(e) {
    e.preventDefault()
    if (!form.name.trim()) {
      setError('Give the trip a name.')
      return
    }
    if (form.end_date && form.start_date && form.end_date < form.start_date) {
      setError('End date is before the start date.')
      return
    }
    setBusy(true)
    setError('')
    const { error: err } = await supabase.from('trips').insert({
      user_id: session.user.id,
      name: form.name.trim(),
      start_date: form.start_date || null,
      end_date: form.end_date || null,
    })
    setBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    setForm({ name: '', start_date: todayLocal(), end_date: '' })
    setShowForm(false)
    load()
  }

  const active = trips.filter(isActive)
  const past = trips.filter((t) => !isActive(t))

  const renderList = (list) => (
    <ul className="list">
      {list.map((t) => (
        <li key={t.id}>
          <Link to={`/trips/${t.id}`} className="list-item">
            <div>
              <div className="item-title">{t.name}</div>
              <div className="muted small">
                {dateRange(t)}
                {totals[t.id] ? ` · ${totals[t.id].count} expense${totals[t.id].count === 1 ? '' : 's'}` : ''}
              </div>
            </div>
            <div className="item-amount">{money(totals[t.id]?.total)}</div>
          </Link>
        </li>
      ))}
    </ul>
  )

  return (
    <div className="page">
      <Header title="Trips" showSignOut={false} back="/" />
      <main className="content">
        {showForm ? (
          <form className="card form" onSubmit={handleCreate}>
            <label>
              Trip name
              <input value={form.name} onChange={update('name')} placeholder="ICAST 2027, Lake Havasu tournament" autoFocus />
            </label>
            <label>
              Start date
              <input type="date" value={form.start_date} onChange={update('start_date')} />
            </label>
            <label>
              End date (optional)
              <input type="date" value={form.end_date} onChange={update('end_date')} />
            </label>
            {error && <p className="error-text">{error}</p>}
            <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Create trip'}
            </button>
            <button type="button" className="btn btn-ghost btn-block" onClick={() => setShowForm(false)}>
              Cancel
            </button>
          </form>
        ) : (
          <button className="btn btn-primary btn-block" onClick={() => setShowForm(true)}>
            + New trip
          </button>
        )}

        <section className="card">
          <div className="section-head"><h3>Current trips</h3></div>
          {active.length ? renderList(active) : <p className="muted">No current trips.</p>}
        </section>

        {past.length > 0 && (
          <section className="card">
            <div className="section-head"><h3>Past trips</h3></div>
            {renderList(past)}
          </section>
        )}
      </main>
    </div>
  )
}
