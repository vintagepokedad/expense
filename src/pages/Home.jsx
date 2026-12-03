import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { getQueue, onQueueChange, processQueue } from '../lib/queue'
import { setPendingPhoto } from '../lib/pendingPhoto'
import Header from '../components/Header.jsx'

const money = (n) =>
  Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' })

function monthInfo() {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), 1).toLocaleDateString('en-CA')
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0).toLocaleDateString('en-CA')
  const label = now.toLocaleString('en-US', { month: 'long', year: 'numeric' })
  return { start, end, label }
}

function shortDate(d) {
  if (!d) return ''
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export default function Home({ session }) {
  const navigate = useNavigate()
  const [expenses, setExpenses] = useState([])
  const [queued, setQueued] = useState([])
  const [online, setOnline] = useState(navigator.onLine)
  const { start, end, label } = monthInfo()

  const load = useCallback(async () => {
    setQueued(await getQueue())
    const { data, error } = await supabase
      .from('expenses')
      .select('id, expense_date, vendor, amount, category, scan_status, receipt_path, created_at')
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

  // Refresh again a few seconds after load, so AI-read values show up
  useEffect(() => {
    if (!expenses.some((e) => e.scan_status === 'pending')) return
    const t = setTimeout(load, 5000)
    return () => clearTimeout(t)
  }, [expenses, load])

  const thisMonth = expenses.filter((e) => {
    const d = e.expense_date || e.created_at.slice(0, 10)
    return d >= start && d <= end
  })
  const monthTotal = thisMonth.reduce((sum, e) => sum + Number(e.amount || 0), 0)
  const queuedTotal = queued.reduce((sum, q) => sum + Number(q.fields?.amount || 0), 0)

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
          <div className="muted">{label}</div>
          <div className="month-total">{money(monthTotal + queuedTotal)}</div>
          <div className="muted">
            {thisMonth.length + queued.length} expense{thisMonth.length + queued.length === 1 ? '' : 's'}
          </div>
        </section>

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
                    <div className="item-title">{q.photo ? 'Receipt photo' : 'Expense'}</div>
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
          <div className="section-head">
            <h3>Recent</h3>
            <Link to="/capture" className="small-link">+ Add without receipt</Link>
          </div>
          {expenses.length === 0 ? (
            <p className="muted">No expenses yet. Tap the + button to snap your first receipt.</p>
          ) : (
            <ul className="list">
              {expenses.slice(0, 30).map((e) => (
                <li key={e.id}>
                  <Link to={`/expense/${e.id}`} className="list-item">
                    <div>
                      <div className="item-title">
                        {e.vendor || (e.scan_status === 'pending' ? 'Reading receipt…' : 'Receipt')}
                      </div>
                      <div className="muted small">
                        {shortDate(e.expense_date) || 'No date'}
                        {e.category ? ` · ${e.category}` : ''}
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
        +
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePhoto}
          hidden
        />
      </label>
    </div>
  )
}
