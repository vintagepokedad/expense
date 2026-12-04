import { supabase } from './supabase'
import { todayLocal } from './image'

const CACHE_KEY = 'fe_trips'
const LAST_TRIP_KEY = 'fe_last_trip'

export function getCachedTrips() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY)) || []
  } catch {
    return []
  }
}

// Fetches trips and caches them so the trip picker works offline
export async function fetchTrips() {
  const { data, error } = await supabase
    .from('trips')
    .select('id, name, start_date, end_date, created_at')
    .order('start_date', { ascending: false, nullsFirst: true })
    .order('created_at', { ascending: false })
  if (error) return getCachedTrips()
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)) } catch { /* ignore */ }
  return data
}

export function isActive(trip) {
  return !trip.end_date || trip.end_date >= todayLocal()
}

export function getLastTripId() {
  try {
    const id = localStorage.getItem(LAST_TRIP_KEY)
    if (!id) return ''
    const trip = getCachedTrips().find((t) => t.id === id)
    return trip && isActive(trip) ? id : ''
  } catch {
    return ''
  }
}

export function setLastTripId(id) {
  try {
    if (id) localStorage.setItem(LAST_TRIP_KEY, id)
    else localStorage.removeItem(LAST_TRIP_KEY)
  } catch { /* ignore */ }
}

export function tripLabel(trip) {
  if (!trip) return ''
  const fmt = (d) => {
    const [y, m, day] = d.split('-').map(Number)
    return new Date(y, m - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }
  if (trip.start_date && trip.end_date) return `${trip.name} (${fmt(trip.start_date)}–${fmt(trip.end_date)})`
  if (trip.start_date) return `${trip.name} (from ${fmt(trip.start_date)})`
  return trip.name
}
