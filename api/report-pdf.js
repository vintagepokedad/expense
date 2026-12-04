// Returns a link to a report PDF.
// With report_id: the stored PDF for that submitted report.
// Without: a fresh preview of the rep's current draft (not submitted).
import {
  getUserClient, loadDraftExpenses, buildReportPdf, savePdf, signedUrl, reportTitle,
} from './_lib/report.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const { supabase, user, error: authError } = await getUserClient(req)
  if (authError) return res.status(401).json({ error: authError })

  const origin = `https://${req.headers.host}`
  const reportId = req.body?.report_id

  try {
    if (reportId) {
      const { data: report, error } = await supabase.from('reports').select('*').eq('id', reportId).single()
      if (error || !report) return res.status(404).json({ error: 'Report not found' })

      if (report.pdf_path) return res.status(200).json({ url: await signedUrl(supabase, report.pdf_path) })

      // No stored PDF (older report): build one now
      const [{ data: expenses }, { data: profile }] = await Promise.all([
        supabase.from('expenses').select('*').eq('report_id', reportId).order('expense_date'),
        supabase.from('profiles').select('full_name, email').eq('id', report.user_id).single(),
      ])
      const { bytes } = await buildReportPdf({
        supabase, origin, profile, title: report.title, expenses: expenses || [],
        status: report.status, submittedAt: report.submitted_at,
      })
      const path = await savePdf(supabase, report.user_id, `${reportId}-${Date.now()}`, bytes)
      await supabase.from('reports').update({ pdf_path: path }).eq('id', reportId)
      return res.status(200).json({ url: await signedUrl(supabase, path) })
    }

    // Draft preview
    const expenses = await loadDraftExpenses(supabase, user.id)
    if (!expenses.length) return res.status(400).json({ error: 'There are no expenses in your current report.' })
    const { data: profile } = await supabase.from('profiles').select('full_name, email').eq('id', user.id).single()
    const { bytes } = await buildReportPdf({
      supabase, origin, profile, title: reportTitle(expenses), expenses, status: 'draft',
    })
    const path = await savePdf(supabase, user.id, `preview-${Date.now()}`, bytes)
    return res.status(200).json({ url: await signedUrl(supabase, path) })
  } catch (err) {
    console.error(err)
    return res.status(500).json({ error: String(err?.message || err) })
  }
}
