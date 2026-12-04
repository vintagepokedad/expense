// Offline upload queue.
// Every new expense is saved on the phone first (IndexedDB), then uploaded
// whenever there's signal. Nothing is lost if the rep is out of coverage.
import { get, set, del, keys, createStore } from 'idb-keyval'
import { supabase } from './supabase'

const store = createStore('field-expenses', 'upload-queue')
const listeners = new Set()
let running = false

export function onQueueChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function notify() {
  listeners.forEach((fn) => {
    try { fn() } catch (e) { console.error(e) }
  })
}

export async function addToQueue(item) {
  await set(item.client_id, item, store)
  notify()
  processQueue()
}

export async function getQueue() {
  const ids = await keys(store)
  const items = await Promise.all(ids.map((id) => get(id, store)))
  return items
    .filter(Boolean)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
}

export async function processQueue() {
  if (running || !navigator.onLine) return
  running = true
  try {
    const { data } = await supabase.auth.getSession()
    const session = data.session
    if (!session) return

    const items = await getQueue()
    for (const item of items) {
      try {
        await uploadItem(item, session)
        await del(item.client_id, store)
        notify()
      } catch (err) {
        console.warn('Upload failed, will retry later', err)
        item.last_error = String(err?.message || err?.error || JSON.stringify(err))
        await set(item.client_id, item, store)
      }
    }
  } finally {
    running = false
  }
}

async function uploadItem(item, session) {
  const userId = session.user.id
  let receiptPath = null

  if (item.photo) {
    receiptPath = `${userId}/${item.client_id}.jpg`
    const { error } = await supabase.storage
      .from('receipts')
      .upload(receiptPath, item.photo, {
        contentType: item.photo.type || 'image/jpeg',
        upsert: false,
      })
    // If a previous attempt already uploaded the photo, that's fine
    if (error && !/exist|duplicate/i.test(error.message)) throw error
  }

  const f = item.fields || {}
  const row = {
    client_id: item.client_id,
    user_id: userId,
    expense_date: f.expense_date || null,
    amount: f.amount !== '' && f.amount != null ? Number(f.amount) : null,
    category: f.category || null,
    vendor: f.vendor || null,
    trip_id: f.trip_id || null,
    miles: f.miles != null && f.miles !== '' ? Number(f.miles) : null,
    mileage_rate: f.mileage_rate != null ? Number(f.mileage_rate) : null,
    start_location: f.start_location || null,
    end_location: f.end_location || null,
    round_trip: !!f.round_trip,
    payment_method: f.payment_method || 'personal',
    notes: f.notes || null,
    receipt_path: receiptPath,
    scan_status: receiptPath ? 'pending' : 'manual',
  }

  let expenseId
  const { data, error } = await supabase.from('expenses').insert(row).select('id').single()
  if (error) {
    // 23505 = already inserted by an earlier attempt (same client_id)
    if (error.code === '23505') {
      const existing = await supabase.from('expenses').select('id').eq('client_id', item.client_id).single()
      if (existing.error) throw existing.error
      expenseId = existing.data.id
    } else {
      throw error
    }
  } else {
    expenseId = data.id
  }

  if (receiptPath) {
    // Don't wait on this; the expense is saved either way
    requestScan(expenseId)
  }
}

export async function requestScan(expenseId) {
  const { data } = await supabase.auth.getSession()
  const session = data.session
  if (!session) return null
  try {
    const res = await fetch('/api/scan-receipt', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ expense_id: expenseId }),
    })
    const json = await res.json().catch(() => null)
    notify()
    return json
  } catch (err) {
    console.warn('Scan request failed', err)
    return null
  }
}

// Retry uploads when signal comes back or the app is reopened
export function startQueueWatchers() {
  window.addEventListener('online', processQueue)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') processQueue()
  })
  processQueue()
}
