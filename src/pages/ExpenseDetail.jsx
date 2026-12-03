import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { requestScan } from '../lib/queue'
import { CATEGORIES } from '../lib/categories'
import Header from '../components/Header.jsx'

const FIELDS = ['vendor', 'expense_date', 'amount', 'category', 'payment_method', 'notes']

export default function ExpenseDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [expense, setExpense] = useState(null)
  const [form, setForm] = useState(null)
  const [imageUrl, setImageUrl] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const imageLoaded = useRef(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('expenses').select('*').eq('id', id).single()
    if (error || !data) {
      setMessage('Expense not found.')
      return
    }
    setExpense(data)
    const f = {}
    FIELDS.forEach((k) => { f[k] = data[k] ?? '' })
    setForm(f)
    if (data.receipt_path && !imageLoaded.current) {
      imageLoaded.current = true
      const { data: signed } = await supabase.storage.from('receipts').createSignedUrl(data.receipt_path, 3600)
      if (signed) setImageUrl(signed.signedUrl)
    }
  }, [id])

  useEffect(() => { load() }, [load])

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  async function handleSave(e) {
    e.preventDefault()
    setBusy(true)
    setMessage('')
    const changes = {
      vendor: form.vendor || null,
      expense_date: form.expense_date || null,
      amount: form.amount !== '' ? Number(form.amount) : null,
      category: form.category || null,
      payment_method: form.payment_method || 'personal',
      notes: form.notes || null,
    }
    const { error } = await supabase.from('expenses').update(changes).eq('id', id)
    setBusy(false)
    if (error) setMessage(error.message)
    else navigate('/', { replace: true })
  }

  async function handleRescan() {
    setBusy(true)
    setMessage('Reading receipt…')
    const result = await requestScan(id)
    if (result?.skipped) setMessage('Receipt reading is not set up yet (no AI key).')
    else if (result?.error) setMessage('Could not read receipt: ' + result.error)
    else setMessage('Blank fields were filled in from the receipt.')
    await load()
    setBusy(false)
  }

  async function handleDelete() {
    if (!confirm('Delete this expense?')) return
    setBusy(true)
    if (expense.receipt_path) {
      await supabase.storage.from('receipts').remove([expense.receipt_path])
    }
    const { error } = await supabase.from('expenses').delete().eq('id', id)
    setBusy(false)
    if (error) setMessage(error.message)
    else navigate('/', { replace: true })
  }

  if (!form) {
    return (
      <div className="page">
        <Header title="Expense" showSignOut={false} />
        <main className="content"><p className="muted">{message || 'Loading…'}</p></main>
      </div>
    )
  }

  return (
    <div className="page">
      <Header title="Expense" showSignOut={false} />
      <main className="content">
        {expense.receipt_path && (
          <section className="card photo-card">
            {imageUrl ? (
              <a href={imageUrl} target="_blank" rel="noreferrer">
                <img src={imageUrl} alt="Receipt" className="receipt-preview" />
              </a>
            ) : (
              <p className="muted">Loading receipt…</p>
            )}
            <button className="btn btn-secondary btn-block" onClick={handleRescan} disabled={busy}>
              Fill blanks from receipt
            </button>
          </section>
        )}

        <form className="card form" onSubmit={handleSave}>
          {message && <p className="muted small">{message}</p>}

          <label>
            Vendor
            <input value={form.vendor} onChange={update('vendor')} placeholder="e.g. Chevron" />
          </label>

          <label>
            Amount
            <input type="number" inputMode="decimal" step="0.01" min="0" value={form.amount} onChange={update('amount')} />
          </label>

          <label>
            Date
            <input type="date" value={form.expense_date} onChange={update('expense_date')} />
          </label>

          <label>
            Category
            <select value={form.category} onChange={update('category')}>
              <option value="">Choose…</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>

          <div className="field">
            <span className="field-label">Paid with</span>
            <div className="seg">
              <button
                type="button"
                className={form.payment_method === 'personal' ? 'seg-btn active' : 'seg-btn'}
                onClick={() => setForm((f) => ({ ...f, payment_method: 'personal' }))}
              >
                Personal card
              </button>
              <button
                type="button"
                className={form.payment_method === 'company_card' ? 'seg-btn active' : 'seg-btn'}
                onClick={() => setForm((f) => ({ ...f, payment_method: 'company_card' }))}
              >
                Company card
              </button>
            </div>
          </div>

          <label>
            Notes
            <textarea rows={2} value={form.notes} onChange={update('notes')} />
          </label>

          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            Save changes
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={() => navigate('/')}>
            Back
          </button>
          <button type="button" className="btn btn-danger-ghost btn-block" onClick={handleDelete} disabled={busy}>
            Delete expense
          </button>
        </form>
      </main>
    </div>
  )
}
