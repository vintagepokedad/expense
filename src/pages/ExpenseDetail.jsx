import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { requestScan } from '../lib/queue'
import { CATEGORIES } from '../lib/categories'
import { todayLocal } from '../lib/image'
import { useSettings } from '../lib/settings'
import Header from '../components/Header.jsx'
import TripSelect from '../components/TripSelect.jsx'
import Toggle from '../components/Toggle.jsx'

const FIELDS = ['vendor', 'expense_date', 'amount', 'category', 'payment_method', 'notes', 'trip_id', 'miles']
const money = (n) => Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' })

export default function ExpenseDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const settings = useSettings()
  const [expense, setExpense] = useState(null)
  const [report, setReport] = useState(null)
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
    if (data.report_id) {
      const { data: r } = await supabase.from('reports').select('id, title, submitted_at').eq('id', data.report_id).single()
      setReport(r || null)
    } else {
      setReport(null)
    }
    if (data.receipt_path && !imageLoaded.current) {
      imageLoaded.current = true
      const { data: signed } = await supabase.storage.from('receipts').createSignedUrl(data.receipt_path, 3600)
      if (signed) setImageUrl(signed.signedUrl)
    }
  }, [id])

  useEffect(() => { load() }, [load])

  const locked = !!expense?.report_id
  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const isMileage = form?.category === 'Mileage' && expense?.mileage_rate != null

  async function handleSave(e) {
    e.preventDefault()
    if (locked) return
    setBusy(true)
    setMessage('')
    const miles = form.miles !== '' ? Number(form.miles) : null
    const changes = {
      vendor: form.vendor || null,
      expense_date: form.expense_date || null,
      amount: isMileage && miles != null
        ? Math.round(miles * Number(expense.mileage_rate) * 100) / 100
        : form.amount !== '' ? Number(form.amount) : null,
      miles,
      trip_id: form.trip_id || null,
      category: form.category || null,
      payment_method: form.payment_method || 'personal',
      notes: form.notes || null,
    }
    const { error } = await supabase.from('expenses').update(changes).eq('id', id)
    setBusy(false)
    if (error) setMessage(error.message)
    else navigate(-1)
  }

  async function handleHold(on) {
    setBusy(true)
    const { error } = await supabase.from('expenses').update({ on_hold: on }).eq('id', id)
    setBusy(false)
    if (error) setMessage(error.message)
    else setExpense((x) => ({ ...x, on_hold: on }))
  }

  async function handleRescan() {
    setBusy(true)
    setMessage('Reading receipt…')
    const result = await requestScan(id)
    if (result?.skipped) setMessage('Receipt reading is not set up yet.')
    else if (result?.error) setMessage('Could not read receipt: ' + result.error)
    else setMessage('Blank fields were filled in from the receipt.')
    await load()
    setBusy(false)
  }

  async function handleDuplicate() {
    setBusy(true)
    const { data: auth } = await supabase.auth.getUser()
    const { data, error } = await supabase
      .from('expenses')
      .insert({
        client_id: crypto.randomUUID(),
        user_id: auth.user.id,
        vendor: expense.vendor,
        amount: expense.amount,
        category: expense.category,
        payment_method: expense.payment_method,
        notes: expense.notes,
        expense_date: todayLocal(),
        scan_status: 'manual',
      })
      .select('id')
      .single()
    setBusy(false)
    if (error) {
      setMessage(error.message)
      return
    }
    imageLoaded.current = false
    setImageUrl(null)
    navigate(`/expense/${data.id}`, { replace: true })
  }

  async function handleDelete() {
    if (!confirm('Delete this expense?')) return
    setBusy(true)
    const { error } = await supabase.from('expenses').delete().eq('id', id)
    if (!error && expense.receipt_path) {
      await supabase.storage.from('receipts').remove([expense.receipt_path])
    }
    setBusy(false)
    if (error) setMessage(error.message)
    else navigate('/', { replace: true })
  }

  if (!form) {
    return (
      <div className="page">
        <Header title="Expense" showSignOut={false} back="/" />
        <main className="content"><p className="muted">{message || 'Loading…'}</p></main>
      </div>
    )
  }

  return (
    <div className="page">
      <Header title="Expense" showSignOut={false} back="/" />
      <main className="content">
        {locked && (
          <section className="card notice notice-ok">
            <p style={{ margin: 0 }}>
              Submitted on <b>{report?.title || 'a report'}</b>. It can't be changed now.
            </p>
          </section>
        )}
        {!locked && expense.on_hold && (
          <section className="card notice notice-hold">
            <p style={{ margin: 0 }}>On hold: this stays out of your report until you turn hold off.</p>
          </section>
        )}

        {expense.receipt_path && (
          <section className="card photo-card">
            <div className="receipt-label muted small">
              Receipt{expense.scan_status === 'done' && <span className="verified"> · Read ✓</span>}
            </div>
            {imageUrl ? (
              <a href={imageUrl} target="_blank" rel="noreferrer">
                <img src={imageUrl} alt="Receipt" className="receipt-preview" />
              </a>
            ) : (
              <p className="muted">Loading receipt…</p>
            )}
            {!locked && (
              <button className="btn btn-secondary btn-block" onClick={handleRescan} disabled={busy}>
                Fill blanks from receipt
              </button>
            )}
          </section>
        )}

        <form className="card form" onSubmit={handleSave}>
          {message && <p className="muted small">{message}</p>}

          <fieldset disabled={locked} className="plain-fieldset form">
            {isMileage ? (
              <>
                <label>
                  Miles (total)
                  <input type="number" inputMode="decimal" step="0.1" min="0" value={form.miles} onChange={update('miles')} />
                </label>
                <p className="muted small">
                  {Number(form.miles || 0)} mi × ${Number(expense.mileage_rate).toFixed(3)}/mi ={' '}
                  {money(Math.round(Number(form.miles || 0) * Number(expense.mileage_rate) * 100) / 100)}
                </p>
              </>
            ) : (
              <label>
                Amount
                <input type="number" inputMode="decimal" step="0.01" min="0" value={form.amount} onChange={update('amount')} />
              </label>
            )}

            <label>
              Merchant
              <input value={form.vendor} onChange={update('vendor')} placeholder="Chevron" />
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

            <Toggle
              label="Reimbursable"
              hint={form.payment_method === 'personal' ? 'Paid with your own money' : 'Paid with a company card'}
              checked={form.payment_method === 'personal'}
              disabled={locked}
              onChange={(on) => setForm((f) => ({ ...f, payment_method: on ? 'personal' : 'company_card' }))}
            />

            {(settings.show_trips || form.trip_id) && (
              <TripSelect value={form.trip_id} onChange={(v) => setForm((f) => ({ ...f, trip_id: v }))} />
            )}

            <label>
              Description
              <textarea rows={2} value={form.notes} onChange={update('notes')} placeholder="Dinner with Bass Pro buyer" />
            </label>
          </fieldset>

          {!locked && (
            <>
              <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
                Save changes
              </button>
              <Toggle
                label="Hold"
                hint="Keep this out of your next report"
                checked={!!expense.on_hold}
                disabled={busy}
                onChange={handleHold}
              />
            </>
          )}

          <button type="button" className="btn btn-secondary btn-block" onClick={handleDuplicate} disabled={busy}>
            Duplicate expense
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={() => navigate(-1)}>
            Back
          </button>
          {!locked && (
            <button type="button" className="btn btn-danger-ghost btn-block" onClick={handleDelete} disabled={busy}>
              Delete expense
            </button>
          )}
        </form>
      </main>
    </div>
  )
}
