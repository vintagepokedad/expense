import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { fetchTrips } from '../lib/trips'
import Header from '../components/Header.jsx'

const money = (n) => Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' })

function shortDate(d) {
  if (!d) return ''
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export default function TripDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [trip, setTrip] = useState(null)
  const [form, setForm] = useState(null)
  const [expenses, setExpenses] = useState([])
  const [editing, setEditing] = useState(false)
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('trips').select('*').eq('id', id).single()
    if (error || !data) {
      setMessage('Trip not found.')
      return
    }
    setTrip(data)
    setForm({ name: data.name, start_date: data.start_date || '', end_date: data.end_date || '' })
    const { data: ex } = await supabase
      .from('expenses')
      .select('id, expense_date, vendor, amount, category, miles')
      .eq('trip_id', id)
      .order('expense_date', { ascending: true, nullsFirst: false })
    setExpenses(ex || [])
  }, [id])

  useEffect(() => { load() }, [load])

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  async function handleSave(e) {
    e.preventDefault()
    if (!form.name.trim()) {
      setMessage('Give the trip a name.')
      return
    }
    const { error } = await supabase
      .from('trips')
      .update({ name: form.name.trim(), start_date: form.start_date || null, end_date: form.end_date || null })
      .eq('id', id)
    if (error) {
      setMessage(error.message)
      return
    }
    setEditing(false)
    setMessage('')
    await fetchTrips()
    load()
  }

  async function handleDelete() {
    if (!confirm('Delete this trip? Its expenses are kept, just no longer grouped under the trip.')) return
    const { error } = await supabase.from('trips').delete().eq('id', id)
    if (error) {
      setMessage(error.message)
      return
    }
    await fetchTrips()
    navigate('/trips', { replace: true })
  }

  if (!trip) {
    return (
      <div className="page">
        <Header title="Trip" showSignOut={false} back="/trips" />
        <main className="content"><p className="muted">{message || 'Loading…'}</p></main>
      </div>
    )
  }

  const total = expenses.reduce((s, e) => s + Number(e.amount || 0), 0)
  const miles = expenses.reduce((s, e) => s + Number(e.miles || 0), 0)

  return (
    <div className="page">
      <Header title={trip.name} showSignOut={false} back="/trips" />
      <main className="content">
        <section className="card month-card">
          <div className="muted">
            {trip.start_date ? shortDate(trip.start_date) : 'No start date'}
            {trip.end_date ? ` – ${shortDate(trip.end_date)}` : ''}
          </div>
          <div className="month-total">{money(total)}</div>
          <div className="muted">
            {expenses.length} expense{expenses.length === 1 ? '' : 's'}
            {miles > 0 ? ` · ${Math.round(miles * 10) / 10} mi` : ''}
          </div>
        </section>

        <section className="card">
          <div className="section-head"><h3>Expenses</h3></div>
          {expenses.length === 0 ? (
            <p className="muted">Nothing on this trip yet. Pick this trip when you add a receipt or mileage.</p>
          ) : (
            <ul className="list">
              {expenses.map((e) => (
                <li key={e.id}>
                  <Link to={`/expense/${e.id}`} className="list-item">
                    <div>
                      <div className="item-title">{e.vendor || 'Receipt'}</div>
                      <div className="muted small">
                        {shortDate(e.expense_date) || 'No date'}{e.category ? ` · ${e.category}` : ''}
                      </div>
                    </div>
                    <div className="item-amount">{e.amount != null ? money(e.amount) : '—'}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {editing ? (
          <form className="card form" onSubmit={handleSave}>
            <label>
              Trip name
              <input value={form.name} onChange={update('name')} />
            </label>
            <label>
              Start date
              <input type="date" value={form.start_date} onChange={update('start_date')} />
            </label>
            <label>
              End date
              <input type="date" value={form.end_date} onChange={update('end_date')} />
            </label>
            {message && <p className="error-text">{message}</p>}
            <button className="btn btn-primary btn-block" type="submit">Save trip</button>
            <button type="button" className="btn btn-ghost btn-block" onClick={() => setEditing(false)}>Cancel</button>
          </form>
        ) : (
          <div className="form">
            <button className="btn btn-secondary btn-block" onClick={() => setEditing(true)}>Edit trip</button>
            <button className="btn btn-danger-ghost btn-block" onClick={handleDelete}>Delete trip</button>
          </div>
        )}
      </main>
    </div>
  )
}
