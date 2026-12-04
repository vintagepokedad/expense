// Submits all of the signed-in rep's unreported, not-on-hold expenses as one report:
// builds the PDF, emails it to the approver, then locks the expenses onto the report.
import {
  getUserClient, loadDraftExpenses, buildReportPdf, savePdf, signedUrl,
  sendEmail, reportEmailHtml, reportTitle, money,
} from './_lib/report.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const { supabase, user, error: authError } = await getUserClient(req)
  if (authError) return res.status(401).json({ error: authError })

  const origin = `https://${req.headers.host}`
  let reportId = null
  let pdfPath = null

  try {
    const [{ data: profile }, { data: settings }] = await Promise.all([
      supabase.from('profiles').select('id, full_name, email').eq('id', user.id).single(),
      supabase.from('app_settings').select('*').eq('id', 1).single(),
    ])

    const recipient = settings?.report_recipient_email
    if (!recipient) {
      return res.status(400).json({ error: 'No approver email is set up yet. Ask your admin to add one.' })
    }

    const expenses = await loadDraftExpenses(supabase, user.id)
    if (!expenses.length) return res.status(400).json({ error: 'There are no expenses to submit.' })

    const incomplete = expenses.filter((e) => e.amount == null || !e.expense_date)
    if (incomplete.length) {
      return res.status(400).json({
        error: `${incomplete.length} expense${incomplete.length === 1 ? ' is' : 's are'} missing an amount or date. Fix or hold ${incomplete.length === 1 ? 'it' : 'them'} first.`,
      })
    }

    const title = reportTitle(expenses)
    const dates = expenses.map((e) => e.expense_date).sort()
    const submittedAt = new Date().toISOString()

    // 1. Create the report record (still a draft until the email goes out)
    const { data: report, error: insertError } = await supabase
      .from('reports')
      .insert({
        user_id: user.id,
        title,
        period_start: dates[0],
        period_end: dates[dates.length - 1],
        status: 'draft',
      })
      .select('id')
      .single()
    if (insertError) throw insertError
    reportId = report.id

    // 2. Build and store the PDF
    const { bytes, total, reimbursable } = await buildReportPdf({
      supabase, origin, profile, title, expenses, status: 'submitted', submittedAt,
    })
    pdfPath = await savePdf(supabase, user.id, reportId, bytes)

    // 3. Email the approver (copy to the rep if enabled)
    const safeName = (profile?.full_name || 'expense-report').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')
    const email = await sendEmail({
      to: recipient,
      cc: settings?.report_cc_rep !== false ? [profile?.email] : [],
      replyTo: profile?.email,
      subject: `Expense report: ${profile?.full_name || profile?.email || 'Team member'} - ${money(total)}`,
      html: reportEmailHtml({ profile, title, expenses, total, reimbursable }),
      filename: `${safeName}-${dates[0]}-to-${dates[dates.length - 1]}.pdf`,
      pdfBytes: bytes,
    })

    // 4. Lock the expenses onto the report and mark it submitted
    const ids = expenses.map((e) => e.id)
    const { error: linkError } = await supabase
      .from('expenses')
      .update({ report_id: reportId })
      .in('id', ids)
      .is('report_id', null)
    if (linkError) throw linkError

    const { error: updateError } = await supabase
      .from('reports')
      .update({
        status: 'submitted',
        submitted_at: submittedAt,
        pdf_path: pdfPath,
        total,
        expense_count: expenses.length,
      })
      .eq('id', reportId)
    if (updateError) throw updateError

    return res.status(200).json({
      ok: true,
      report_id: reportId,
      total,
      count: expenses.length,
      recipient,
      email_sent: !!email.sent,
      url: await signedUrl(supabase, pdfPath),
    })
  } catch (err) {
    console.error(err)
    // Undo the half-made report so the rep can try again
    if (pdfPath) await supabase.storage.from('receipts').remove([pdfPath]).catch(() => {})
    if (reportId) await supabase.from('reports').delete().eq('id', reportId).eq('status', 'draft')
    return res.status(500).json({ error: String(err?.message || err) })
  }
}
