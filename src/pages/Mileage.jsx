import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { todayLocal } from '../lib/image'
import { addToQueue } from '../lib/queue'
import { getMileageRateSync, refreshMileageRate } from '../lib/settings'
import { getLastTripId, setLastTripId } from '../lib/trips'
import Header from '../components/Header.jsx'
import TripSelect from '../components/TripSelect.jsx'

const money = (n) => Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' })

export default function Mileage() {
  const navigate = useNavigate()
  const [rate, setRate] = useState(getMileageRateSync())
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({
    expense_date: todayLocal(),
    start_location: '',
    end_location: '',
    one_way_miles: '',
    round_trip: false,
    trip_id: getLastTripId(),
    notes: '',
  })

  useEffect(() => {
    if (navigator.onLine) refreshMileageRate().then(setRate)
  }, [])

  const update = (key) => (e) => {
    setError('')
    setForm((f) => ({ ...f, [key]: e.target.value }))
  }

  const oneWay = parseFloat(form.one_way_miles) || 0
  const totalMiles = Math.round(oneWay * (form.round_trip ? 2 : 1) * 10) / 10
  const amount = Math.round(totalMiles * rate * 100) / 100

  const mapsUrl =
    form.start_location && form.end_location
      ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(form.start_location)}&destination=${encodeURIComponent(form.end_location)}&travelmode=driving`
      : null

  async function handleSave(e) {
    e.preventDefault()
    if (savingRef.current) return
    if (!(totalMiles > 0)) {
      setError('Enter the miles driven.')
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      const from = form.start_location.trim()
      const to = form.end_location.trim()
      setLastTripId(form.trip_id)
      await addToQueue({
        client_id: crypto.randomUUID(),
        created_at: new Date().toISOString(),
        photo: null,
        fields: {
          expense_date: form.expense_date,
          category: 'Mileage',
          vendor: from || to ? `${from || '?'} → ${to || '?'}${form.round_trip ? ' (round trip)' : ''}` : 'Mileage',
          amount,
          miles: totalMiles,
          mileage_rate: rate,
          start_location: from || null,
          end_location: to || null,
          round_trip: form.round_trip,
          trip_id: form.trip_id || null,
          payment_method: 'personal',
          notes: form.notes,
        },
      })
      navigate('/', { replace: true })
    } catch (err) {
      setError('Could not save: ' + (err?.message || err))
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <div className="page">
      <Header title="Log mileage" showSignOut={false} back="/" />
      <main className="content">
        <form className="card form" onSubmit={handleSave}>
          <label>
            Date
            <input type="date" value={form.expense_date} onChange={update('expense_date')} />
          </label>

          <label>
            From
            <input value={form.start_location} onChange={update('start_location')} placeholder="Home, office or address" />
          </label>

          <label>
            To
            <input value={form.end_location} onChange={update('end_location')} placeholder="Store, lake or address" />
          </label>

          {mapsUrl && (
            <a className="small-link" href={mapsUrl} target="_blank" rel="noreferrer">
              Check distance in Google Maps ›
            </a>
          )}

          <label>
            Miles (one way)
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              placeholder="0.0"
              value={form.one_way_miles}
              onChange={update('one_way_miles')}
            />
          </label>

          <div className="field">
            <span className="field-label">Trip type</span>
            <div className="seg">
              <button
                type="button"
                className={!form.round_trip ? 'seg-btn active' : 'seg-btn'}
                onClick={() => setForm((f) => ({ ...f, round_trip: false }))}
              >
                One way
              </button>
              <button
                type="button"
                className={form.round_trip ? 'seg-btn active' : 'seg-btn'}
                onClick={() => setForm((f) => ({ ...f, round_trip: true }))}
              >
                Round trip
              </button>
            </div>
          </div>

          <TripSelect value={form.trip_id} onChange={(v) => setForm((f) => ({ ...f, trip_id: v }))} />

          <label>
            Purpose
            <textarea rows={2} value={form.notes} onChange={update('notes')} placeholder="Store visit, tournament, buyer meeting" />
          </label>

          <div className="mileage-summary">
            <div>
              <div className="muted small">{totalMiles} mi × ${rate.toFixed(3)}/mi</div>
              <div className="mileage-amount">{money(amount)}</div>
            </div>
          </div>

          {error && <p className="error-text">{error}</p>}

          <button className="btn btn-primary btn-block" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save mileage'}
          </button>
        </form>
      </main>
    </div>
  )
}
