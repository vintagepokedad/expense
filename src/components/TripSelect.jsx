import { useEffect, useState } from 'react'
import { fetchTrips, getCachedTrips, isActive, tripLabel } from '../lib/trips'

// Dropdown of trips. Shows active trips first; works offline from the cached list.
export default function TripSelect({ value, onChange, includeId }) {
  const [trips, setTrips] = useState(getCachedTrips())

  useEffect(() => {
    if (navigator.onLine) fetchTrips().then(setTrips)
  }, [])

  const shown = trips.filter((t) => isActive(t) || t.id === includeId || t.id === value)

  return (
    <label>
      Trip
      <select value={value || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">No trip</option>
        {shown.map((t) => (
          <option key={t.id} value={t.id}>{tripLabel(t)}</option>
        ))}
      </select>
    </label>
  )
}
