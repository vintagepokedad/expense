import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import Header from '../components/Header.jsx'

function monthRange() {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  const fmt = (d) => d.toISOString().slice(0, 10)
  return { start: fmt(start), end: fmt(end), label: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }) }
}

export default function Home({ session }) {
  const [total, setTotal] = useState(0)
  const [count, setCount] = useState(0)
  const { start, end, label } = monthRange()

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase
        .from('expenses')
        .select('amount')
        .eq('user_id', session.user.id)
        .gte('expense_date', start)
        .lte('expense_date', end)
      if (!error && data) {
        setCount(data.length)
        setTotal(data.reduce((sum, row) => sum + Number(row.amount || 0), 0))
      }
    }
    load()
  }, [session.user.id, start, end])

  return (
    <div className="page">
      <Header title="Expenses" />
      <main className="content">
        <section className="card month-card">
          <div className="muted">{label}</div>
          <div className="month-total">
            {total.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}
          </div>
          <div className="muted">{count} expense{count === 1 ? '' : 's'}</div>
        </section>

        <section className="card">
          <p className="muted">
            Receipt capture is coming next. Tap the + button to add a receipt once it's wired up.
          </p>
        </section>
      </main>

      <button className="fab" aria-label="Add receipt" disabled title="Coming next">
        +
      </button>
    </div>
  )
}
