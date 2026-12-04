// Shared server code for building report PDFs and sending email.
// Files in api/_lib are not routes (Vercel ignores folders starting with "_").
import { createClient } from '@supabase/supabase-js'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

const OLIVE = rgb(0x73 / 255, 0x71 / 255, 0x45 / 255)
const OLIVE_DARK = rgb(0x55 / 255, 0x53 / 255, 0x2f / 255)
const RUST = rgb(0xaf / 255, 0x52 / 255, 0x38 / 255)
const TEXT = rgb(0x2b / 255, 0x2a / 255, 0x1f / 255)
const MUTED = rgb(0x6b / 255, 0x6a / 255, 0x5c / 255)
const LINE = rgb(0xd8 / 255, 0xd6 / 255, 0xc6 / 255)

// ---------- auth ----------
export async function getUserClient(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  if (!token) return { error: 'Not signed in' }
  const supabase = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data?.user) return { error: 'Your session expired. Sign in again.' }
  return { supabase, user: data.user }
}

// ---------- formatting ----------
export const money = (n) =>
  Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' })

export function fmtDate(d) {
  if (!d) return ''
  const [y, m, day] = String(d).slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
}

// The built-in PDF font only supports basic Latin characters
function clean(text) {
  return String(text ?? '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/→/g, '->')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
}

function fit(text, font, size, maxWidth) {
  let t = clean(text)
  if (font.widthOfTextAtSize(t, size) <= maxWidth) return t
  while (t.length > 1 && font.widthOfTextAtSize(t + '...', size) > maxWidth) t = t.slice(0, -1)
  return t + '...'
}

export function reportTitle(expenses) {
  const dates = expenses.map((e) => e.expense_date).filter(Boolean).sort()
  if (!dates.length) return 'Expense Report'
  const first = fmtDate(dates[0])
  const last = fmtDate(dates[dates.length - 1])
  return first === last ? `Expense Report - ${first}` : `Expense Report - ${first} to ${last}`
}

// ---------- data ----------
export async function loadDraftExpenses(supabase, userId) {
  const { data, error } = await supabase
    .from('expenses')
    .select('*')
    .eq('user_id', userId)
    .is('report_id', null)
    .eq('on_hold', false)
    .order('expense_date', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true })
  if (error) throw error
  return data || []
}

async function downloadImage(supabase, path) {
  try {
    const { data, error } = await supabase.storage.from('receipts').download(path)
    if (error || !data) return null
    const bytes = new Uint8Array(await data.arrayBuffer())
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return { type: 'jpg', bytes }
    if (bytes[0] === 0x89 && bytes[1] === 0x50) return { type: 'png', bytes }
    return null
  } catch {
    return null
  }
}

async function fetchLogo(origin) {
  try {
    const res = await fetch(`${origin}/jra-logo.png`)
    if (!res.ok) return null
    return new Uint8Array(await res.arrayBuffer())
  } catch {
    return null
  }
}

// ---------- PDF ----------
export async function buildReportPdf({ supabase, origin, profile, title, expenses, status, submittedAt }) {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const W = 612
  const H = 792
  const M = 40

  let logo = null
  const logoBytes = await fetchLogo(origin)
  if (logoBytes) {
    try { logo = await pdf.embedPng(logoBytes) } catch { logo = null }
  }

  const total = expenses.reduce((s, e) => s + Number(e.amount || 0), 0)
  const reimbursable = expenses
    .filter((e) => e.payment_method !== 'company_card')
    .reduce((s, e) => s + Number(e.amount || 0), 0)

  // --- summary page(s) ---
  let page = pdf.addPage([W, H])
  let y = H - M

  function header() {
    page.drawRectangle({ x: 0, y: H - 70, width: W, height: 70, color: OLIVE })
    page.drawRectangle({ x: 0, y: H - 74, width: W, height: 4, color: RUST })
    page.drawText('Expense Report', { x: M, y: H - 45, size: 20, font: bold, color: rgb(1, 1, 1) })
    if (logo) {
      const h = 34
      const w = (logo.width / logo.height) * h
      page.drawRectangle({ x: W - M - w - 8, y: H - 56, width: w + 16, height: h + 8, color: rgb(1, 1, 1) })
      page.drawImage(logo, { x: W - M - w, y: H - 52, width: w, height: h })
    }
    y = H - 100
  }
  header()

  const info = [
    ['Submitted by', `${profile?.full_name || ''}${profile?.email ? ` (${profile.email})` : ''}`],
    ['Report', title],
    ['Status', status === 'submitted' ? `Submitted ${fmtDate(submittedAt)}` : 'Draft preview - not submitted'],
    ['Expenses', String(expenses.length)],
    ['Total', money(total)],
    ['Reimbursable to employee', money(reimbursable)],
  ]
  for (const [label, value] of info) {
    page.drawText(clean(label), { x: M, y, size: 10, font, color: MUTED })
    page.drawText(fit(value, bold, 11, W - M - 200), { x: M + 160, y, size: 11, font: bold, color: TEXT })
    y -= 18
  }
  y -= 10

  // table
  const cols = [
    { key: 'date', label: 'Date', w: 70 },
    { key: 'vendor', label: 'Merchant', w: 130 },
    { key: 'category', label: 'Category', w: 90 },
    { key: 'notes', label: 'Description', w: 132 },
    { key: 'reimb', label: 'Reimb.', w: 42 },
    { key: 'amount', label: 'Amount', w: 68, right: true },
  ]

  function tableHeader() {
    page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 20, color: rgb(0xe9 / 255, 0xe8 / 255, 0xdc / 255) })
    let x = M + 4
    for (const c of cols) {
      const tx = c.right ? x + c.w - 8 - bold.widthOfTextAtSize(c.label, 9) : x
      page.drawText(c.label, { x: tx, y, size: 9, font: bold, color: OLIVE_DARK })
      x += c.w
    }
    y -= 22
  }
  tableHeader()

  for (const e of expenses) {
    if (y < M + 40) {
      page = pdf.addPage([W, H])
      header()
      tableHeader()
    }
    const row = {
      date: fmtDate(e.expense_date),
      vendor: e.vendor || '',
      category: e.category || '',
      notes: e.notes || '',
      reimb: e.payment_method === 'company_card' ? 'No' : 'Yes',
      amount: money(e.amount),
    }
    let x = M + 4
    for (const c of cols) {
      const f = c.key === 'amount' ? bold : font
      const t = fit(row[c.key], f, 9, c.w - 8)
      const tx = c.right ? x + c.w - 8 - f.widthOfTextAtSize(t, 9) : x
      page.drawText(t, { x: tx, y, size: 9, font: f, color: TEXT })
      x += c.w
    }
    page.drawLine({ start: { x: M, y: y - 6 }, end: { x: W - M, y: y - 6 }, thickness: 0.5, color: LINE })
    y -= 18
  }

  // totals by category
  const byCat = {}
  for (const e of expenses) {
    const k = e.category || 'Uncategorized'
    byCat[k] = (byCat[k] || 0) + Number(e.amount || 0)
  }
  const catRows = Object.entries(byCat).sort((a, b) => b[1] - a[1])
  if (y < M + 40 + catRows.length * 16 + 30) {
    page = pdf.addPage([W, H])
    header()
  }
  y -= 14
  page.drawText('Totals by category', { x: M, y, size: 11, font: bold, color: OLIVE_DARK })
  y -= 18
  for (const [cat, amt] of catRows) {
    page.drawText(fit(cat, font, 10, 300), { x: M, y, size: 10, font, color: TEXT })
    const t = money(amt)
    page.drawText(t, { x: W - M - 4 - bold.widthOfTextAtSize(t, 10), y, size: 10, font: bold, color: TEXT })
    y -= 16
  }
  page.drawLine({ start: { x: M, y: y + 10 }, end: { x: W - M, y: y + 10 }, thickness: 0.5, color: LINE })
  y -= 4
  page.drawText('Total', { x: M, y, size: 11, font: bold, color: TEXT })
  const tt = money(total)
  page.drawText(tt, { x: W - M - 4 - bold.widthOfTextAtSize(tt, 11), y, size: 11, font: bold, color: TEXT })

  // --- one page per receipt ---
  for (const e of expenses) {
    if (!e.receipt_path) continue
    const img = await downloadImage(supabase, e.receipt_path)
    const p = pdf.addPage([W, H])
    const caption = `${fmtDate(e.expense_date)}  -  ${e.vendor || 'Receipt'}  -  ${money(e.amount)}`
    p.drawRectangle({ x: 0, y: H - 50, width: W, height: 50, color: OLIVE })
    p.drawText(fit(caption, bold, 13, W - 2 * M), { x: M, y: H - 32, size: 13, font: bold, color: rgb(1, 1, 1) })
    if (!img) {
      p.drawText('Receipt image could not be included.', { x: M, y: H - 90, size: 11, font, color: MUTED })
      continue
    }
    let embedded
    try {
      embedded = img.type === 'jpg' ? await pdf.embedJpg(img.bytes) : await pdf.embedPng(img.bytes)
    } catch {
      p.drawText('Receipt image could not be included.', { x: M, y: H - 90, size: 11, font, color: MUTED })
      continue
    }
    const maxW = W - 2 * M
    const maxH = H - 50 - 2 * M
    const scale = Math.min(maxW / embedded.width, maxH / embedded.height, 1.5)
    const w = embedded.width * scale
    const h = embedded.height * scale
    p.drawImage(embedded, { x: (W - w) / 2, y: (H - 50 - M - h), width: w, height: h })
  }

  return { bytes: await pdf.save(), total, reimbursable }
}

export async function savePdf(supabase, userId, name, bytes) {
  const path = `${userId}/reports/${name}.pdf`
  const { error } = await supabase.storage
    .from('receipts')
    .upload(path, bytes, { contentType: 'application/pdf', upsert: false })
  if (error) throw new Error('Could not save PDF: ' + error.message)
  return path
}

export async function signedUrl(supabase, path) {
  const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 60 * 60)
  if (error || !data) throw new Error('Could not create PDF link')
  return data.signedUrl
}

// ---------- email ----------
// Works with Resend (RESEND_API_KEY) or Mailgun (MAILGUN_API_KEY + MAILGUN_DOMAIN).
// EMAIL_FROM sets the sender, e.g. "JRA Expenses <expenses@yourdomain.com>".
export async function sendEmail({ to, cc, replyTo, subject, html, filename, pdfBytes }) {
  const from = process.env.EMAIL_FROM
  const toList = [to]
  const ccList = (cc || []).filter((x) => x && x.toLowerCase() !== String(to).toLowerCase())

  if (process.env.RESEND_API_KEY) {
    if (!from) throw new Error('EMAIL_FROM is not set')
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: toList,
        cc: ccList.length ? ccList : undefined,
        reply_to: replyTo || undefined,
        subject,
        html,
        attachments: [{ filename, content: Buffer.from(pdfBytes).toString('base64') }],
      }),
    })
    if (!res.ok) throw new Error(`Email failed (${res.status}): ${(await res.text()).slice(0, 200)}`)
    return { sent: true }
  }

  if (process.env.MAILGUN_API_KEY && process.env.MAILGUN_DOMAIN) {
    if (!from) throw new Error('EMAIL_FROM is not set')
    const base = process.env.MAILGUN_BASE_URL || 'https://api.mailgun.net'
    const form = new FormData()
    form.append('from', from)
    toList.forEach((t) => form.append('to', t))
    ccList.forEach((c) => form.append('cc', c))
    if (replyTo) form.append('h:Reply-To', replyTo)
    form.append('subject', subject)
    form.append('html', html)
    form.append('attachment', new Blob([pdfBytes], { type: 'application/pdf' }), filename)
    const res = await fetch(`${base}/v3/${process.env.MAILGUN_DOMAIN}/messages`, {
      method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(`api:${process.env.MAILGUN_API_KEY}`).toString('base64') },
      body: form,
    })
    if (!res.ok) throw new Error(`Email failed (${res.status}): ${(await res.text()).slice(0, 200)}`)
    return { sent: true }
  }

  return { sent: false, skipped: true }
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

export function reportEmailHtml({ profile, title, expenses, total, reimbursable }) {
  const rows = expenses
    .map(
      (e) => `<tr>
        <td style="padding:6px 8px;border-bottom:1px solid #e9e8dc">${escapeHtml(fmtDate(e.expense_date))}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e9e8dc">${escapeHtml(e.vendor || '')}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e9e8dc">${escapeHtml(e.category || '')}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e9e8dc;text-align:right">${escapeHtml(money(e.amount))}</td>
      </tr>`
    )
    .join('')
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#2b2a1f;max-width:640px">
    <div style="background:#737145;color:#fff;padding:16px 20px;font-size:18px;font-weight:bold">Expense report submitted</div>
    <div style="height:4px;background:#af5238"></div>
    <div style="padding:16px 4px">
      <p style="margin:0 0 12px"><b>${escapeHtml(profile?.full_name || profile?.email || 'A team member')}</b> submitted <b>${escapeHtml(title)}</b>.</p>
      <p style="margin:0 0 4px">Total: <b>${escapeHtml(money(total))}</b></p>
      <p style="margin:0 0 16px">Reimbursable to employee: <b>${escapeHtml(money(reimbursable))}</b></p>
      <table style="border-collapse:collapse;width:100%;font-size:14px">
        <tr style="background:#e9e8dc;color:#55532f;text-align:left">
          <th style="padding:6px 8px">Date</th><th style="padding:6px 8px">Merchant</th><th style="padding:6px 8px">Category</th><th style="padding:6px 8px;text-align:right">Amount</th>
        </tr>
        ${rows}
      </table>
      <p style="margin:16px 0 0;color:#6b6a5c;font-size:13px">The full report with every receipt is attached as a PDF. Reply to this email to reach ${escapeHtml(profile?.full_name || 'the submitter')}.</p>
    </div>
  </div>`
}
