import { supabase } from './supabase'

async function callApi(path, body) {
  const { data } = await supabase.auth.getSession()
  const session = data.session
  if (!session) throw new Error('You are signed out. Sign in again.')
  const res = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(body || {}),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || json.error) throw new Error(json.error || `Request failed (${res.status})`)
  return json
}

// Submits every unreported, not-on-hold expense as one report
export function submitDraftReport() {
  return callApi('/api/submit-report', {})
}

// Returns { url } for a submitted report's PDF, or a preview of the current draft when reportId is empty
export function getReportPdf(reportId) {
  return callApi('/api/report-pdf', { report_id: reportId || null })
}
