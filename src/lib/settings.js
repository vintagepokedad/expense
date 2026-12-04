import { useEffect, useState } from 'react'
import { supabase } from './supabase'

const DEFAULTS = {
  mileage_rate: 0.725, // IRS 2026 business rate
  show_mileage: false,
  show_trips: false,
  report_recipient_email: null,
  report_cc_rep: true,
}
const CACHE_KEY = 'fe_settings'

export function getSettingsSync() {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(CACHE_KEY)) || {}) }
  } catch {
    return { ...DEFAULTS }
  }
}

export async function refreshSettings() {
  const { data, error } = await supabase.from('app_settings').select('*').eq('id', 1).single()
  if (error || !data) return getSettingsSync()
  const merged = { ...DEFAULTS, ...data, mileage_rate: Number(data.mileage_rate ?? DEFAULTS.mileage_rate) }
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(merged)) } catch { /* ignore */ }
  return merged
}

// React hook: cached settings right away (works offline), refreshed when online
export function useSettings() {
  const [settings, setSettings] = useState(getSettingsSync())
  useEffect(() => {
    if (navigator.onLine) refreshSettings().then(setSettings)
  }, [])
  return settings
}

// Kept for the (hidden) mileage screen
export function getMileageRateSync() {
  return getSettingsSync().mileage_rate
}

export async function refreshMileageRate() {
  return (await refreshSettings()).mileage_rate
}
