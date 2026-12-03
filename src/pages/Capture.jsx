import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { takePendingPhoto } from '../lib/pendingPhoto'
import { compressImage, todayLocal } from '../lib/image'
import { addToQueue } from '../lib/queue'
import { CATEGORIES } from '../lib/categories'
import Header from '../components/Header.jsx'

export default function Capture() {
  const navigate = useNavigate()
  const [photo, setPhoto] = useState(() => takePendingPhoto())
  const [preview, setPreview] = useState(null)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [fields, setFields] = useState({
    amount: '',
    expense_date: todayLocal(),
    category: '',
    payment_method: 'personal',
    notes: '',
  })

  useEffect(() => {
    if (!photo) {
      setPreview(null)
      return
    }
    const url = URL.createObjectURL(photo)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  const update = (key) => (e) => setFields((f) => ({ ...f, [key]: e.target.value }))

  function handlePhoto(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) setPhoto(file)
  }

  async function handleSave(e) {
    e.preventDefault()
    if (savingRef.current) return // ignore double-taps
    savingRef.current = true
    setSaving(true)
    try {
      const compressed = photo ? await compressImage(photo) : null
      await addToQueue({
        client_id: crypto.randomUUID(),
        created_at: new Date().toISOString(),
        photo: compressed,
        fields,
      })
      navigate('/', { replace: true })
    } catch (err) {
      alert('Could not save this expense: ' + (err?.message || err))
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <div className="page">
      <Header title={photo ? 'New receipt' : 'New expense'} showSignOut={false} />
      <main className="content">
        <section className="card photo-card">
          {preview ? (
            <img src={preview} alt="Receipt" className="receipt-preview" />
          ) : (
            <p className="muted">No receipt photo</p>
          )}
          <label className="btn btn-secondary btn-block file-btn">
            {photo ? 'Retake photo' : 'Take photo'}
            <input type="file" accept="image/*" capture="environment" onChange={handlePhoto} hidden />
          </label>
        </section>

        <form className="card form" onSubmit={handleSave}>
          {photo && (
            <p className="muted small">
              Everything below is optional. Blank fields get filled in from the receipt.
            </p>
          )}

          <label>
            Amount
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              placeholder="0.00"
              value={fields.amount}
              onChange={update('amount')}
            />
          </label>

          <label>
            Date
            <input type="date" value={fields.expense_date} onChange={update('expense_date')} />
          </label>

          <label>
            Category
            <select value={fields.category} onChange={update('category')}>
              <option value="">{photo ? 'Fill in from receipt' : 'Choose…'}</option>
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
                className={fields.payment_method === 'personal' ? 'seg-btn active' : 'seg-btn'}
                onClick={() => setFields((f) => ({ ...f, payment_method: 'personal' }))}
              >
                Personal card
              </button>
              <button
                type="button"
                className={fields.payment_method === 'company_card' ? 'seg-btn active' : 'seg-btn'}
                onClick={() => setFields((f) => ({ ...f, payment_method: 'company_card' }))}
              >
                Company card
              </button>
            </div>
          </div>

          <label>
            Notes
            <textarea
              rows={2}
              placeholder="e.g. Dinner with buyer"
              value={fields.notes}
              onChange={update('notes')}
            />
          </label>

          <button className="btn btn-primary btn-block" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={() => navigate('/')}>
            Cancel
          </button>
        </form>
      </main>
    </div>
  )
}
