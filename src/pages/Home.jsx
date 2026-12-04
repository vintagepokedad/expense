import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { getQueue, onQueueChange, processQueue } from '../lib/queue'
import { setPendingPhoto } from '../lib/pendingPhoto'
import { useSettings } from '../lib/settings'
import Header from '../components/Header.jsx'

const money = (n) =>
  Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' })

function shortDate(d) {
  if (!d) return ''
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export default function Home({ session }) {
  const navigate = useNavigate()
  const settings = useSettings()
  const [expenses, setExpenses] = useState([])
  const [queued, setQueued] = useState([])
  const [online, setOnline] = useState(navigator.onLine)

  const load = useCallback(async () => {
    setQueued(await getQueue())
    const { data, error } = await supabase
      .from('expenses')
      .select('id, expense_date, vendor, amount, category, scan_status, receipt_path, report_id, on_hold, created_at')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(100)
    if (!error && data) setExpenses(data)
  }, [session.user.id])

  useEffect(() => {
    load()
    const unsubscribe = onQueueChange(load)
    const goOnline = () => setOnline(true)
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      unsubscribe()
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [load])

  // Refresh again a few seconds later so AI-read values show up
  useEffect(() => {
    if (!expenses.some((e) => e.scan_status === 'pending')) return
    const t = setTimeout(load, 5000)
    return () => clearTimeout(t)
  }, [expenses, load])

  const current = expenses.filter((e) => !e.report_id && !e.on_hold)
  const currentTotal =
    current.reduce((s, e) => s + Number(e.amount || 0), 0) +
    queued.reduce((s, q) => s + Number(q.fields?.amount || 0), 0)
  const currentCount = current.length + queued.length

  function handlePhoto(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPendingPhoto(file)
    navigate('/capture')
  }

  return (
    <div className="page">
      <Header title="Expenses" />
      {!online && <div className="offline-bar">Offline: receipts will upload when you have signal</div>}

      <main className="content">
        <section className="card month-card">
          <div className="muted">Current report</div>
          <div className="month-total">{money(currentTotal)}</div>
          <div className="muted">{currentCount} expense{currentCount === 1 ? '' : 's'}</div>
          <Link to="/reports" className="btn btn-primary btn-block link-as-btn" style={{ marginTop: 12 }}>
            Review and submit
          </Link>
        </section>

        <div className="quick-actions">
          <Link to="/reports" className="btn btn-secondary quick-btn">Reports</Link>
          <Link to="/capture" className="btn btn-secondary quick-btn">No receipt</Link>
          {settings.show_mileage && <Link to="/mileage" className="btn btn-secondary quick-btn">Log mileage</Link>}
          {settings.show_trips && <Link to="/trips" className="btn btn-secondary quick-btn">Trips</Link>}
        </div>

        {queued.length > 0 && (
          <section className="card">
            <div className="section-head">
              <h3>Waiting to upload</h3>
              <span className="badge badge-pending">{queued.length}</span>
            </div>
            <ul className="list">
              {queued.map((q) => (
                <li key={q.client_id} className="list-item static">
                  <div>
                    <div className="item-title">{q.photo ? 'Receipt photo' : q.fields?.vendor || 'Expense'}</div>
                    <div className="muted small">
                      {shortDate(q.fields?.expense_date)} {q.fields?.category ? `· ${q.fields.category}` : ''}
                    </div>
                    {q.last_error && <div className="error-text small">Upload problem: {q.last_error}</div>}
                  </div>
                  <div className="item-amount">{q.fields?.amount ? money(q.fields.amount) : '—'}</div>
                </li>
              ))}
            </ul>
            {online && (
              <button className="btn btn-secondary btn-block" onClick={async () => { await processQueue(); load() }}>
                Upload now
              </button>
            )}
          </section>
        )}

        <section className="card">
          <div className="section-head"><h3>Recent</h3></div>
          {expenses.length === 0 ? (
            <p className="muted">No expenses yet. Tap the + button to snap your first receipt.</p>
          ) : (
            <ul className="list">
              {expenses.slice(0, 30).map((e) => (
                <li key={e.id}>
                  <Link to={`/expense/${e.id}`} className="list-item">
                    <div style={{ minWidth: 0 }}>
                      <div className="item-title">
                        {e.vendor || (e.scan_status === 'pending' ? 'Reading receipt…' : 'Receipt')}
                        {e.receipt_path && e.scan_status === 'done' && <span className="verified" title="Receipt read"> ✓</span>}
                      </div>
                      <div className="muted small">
                        {shortDate(e.expense_date) || 'No date'}
                        {e.category ? ` · ${e.category}` : ''}
                        {e.report_id && <span className="badge badge-done">Submitted</span>}
                        {e.on_hold && !e.report_id && <span className="badge badge-hold">On hold</span>}
                      </div>
                    </div>
                    <div className="item-amount">{e.amount != null ? money(e.amount) : '—'}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      <label className="fab" aria-label="Add receipt">
        <span className="fab-plus">+</span>
        <span className="fab-label">Add receipt</span>
        <input type="file" accept="image/*" capture="environment" onChange={handlePhoto} hidden />
      </label>
    </div>
  )
}
