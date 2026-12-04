import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { takePendingPhoto } from '../lib/pendingPhoto'
import { compressImage, todayLocal } from '../lib/image'
import { addToQueue } from '../lib/queue'
import { CATEGORIES } from '../lib/categories'
import { useSettings } from '../lib/settings'
import { getLastTripId, setLastTripId } from '../lib/trips'
import Header from '../components/Header.jsx'
import TripSelect from '../components/TripSelect.jsx'
import Toggle from '../components/Toggle.jsx'

export default function Capture() {
  const navigate = useNavigate()
  const settings = useSettings()
  const [photo, setPhoto] = useState(() => takePendingPhoto())
  const [preview, setPreview] = useState(null)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [fields, setFields] = useState({
    amount: '',
    vendor: '',
    expense_date: todayLocal(),
    category: '',
    payment_method: 'personal',
    trip_id: settings.show_trips ? getLastTripId() : '',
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
      if (settings.show_trips) setLastTripId(fields.trip_id)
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
      <Header title={photo ? 'New receipt' : 'New expense'} showSignOut={false} back="/" />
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

          {!photo && (
            <label>
              Merchant
              <input value={fields.vendor} onChange={update('vendor')} placeholder="Chevron" />
            </label>
          )}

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

          <Toggle
            label="Reimbursable"
            hint={fields.payment_method === 'personal' ? 'Paid with your own money' : 'Paid with a company card'}
            checked={fields.payment_method === 'personal'}
            onChange={(on) => setFields((f) => ({ ...f, payment_method: on ? 'personal' : 'company_card' }))}
          />

          {settings.show_trips && (
            <TripSelect value={fields.trip_id} onChange={(v) => setFields((f) => ({ ...f, trip_id: v }))} />
          )}

          <label>
            Description
            <textarea
              rows={2}
              placeholder="Dinner with Bass Pro buyer"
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
