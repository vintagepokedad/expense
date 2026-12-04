// Vercel serverless function: reads a receipt photo with Claude and fills in
// any blank fields on the expense (vendor, date, amount, category).
// Never overwrites anything the rep already typed in.
//
// Vercel environment variables used:
//   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY  (already set for the app)
//   ANTHROPIC_API_KEY                           (add this to turn on receipt reading)
//   ANTHROPIC_MODEL                             (optional, defaults below)

import { createClient } from '@supabase/supabase-js'
import { CATEGORIES } from '../src/lib/categories.js'

const DEFAULT_MODEL = 'claude-haiku-5-5'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  if (!token) return res.status(401).json({ error: 'Not signed in' })

  const expenseId = req.body?.expense_id
  if (!expenseId) return res.status(400).json({ error: 'Missing expense_id' })

  // Acts as the signed-in user, so all the normal security rules apply
  const supabase = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: expense, error: loadError } = await supabase
    .from('expenses')
    .select('*')
    .eq('id', expenseId)
    .single()

  if (loadError || !expense) return res.status(404).json({ error: 'Expense not found' })
  if (!expense.receipt_path) return res.status(400).json({ error: 'No receipt photo on this expense' })

  if (!process.env.ANTHROPIC_API_KEY) {
    await supabase.from('expenses').update({ scan_status: 'manual' }).eq('id', expenseId)
    return res.status(200).json({ skipped: true, reason: 'ANTHROPIC_API_KEY is not set' })
  }

  try {
    const { data: file, error: dlError } = await supabase.storage
      .from('receipts')
      .download(expense.receipt_path)
    if (dlError || !file) throw new Error('Could not load receipt photo')

    const base64 = Buffer.from(await file.arrayBuffer()).toString('base64')
    const mediaType = file.type && file.type.startsWith('image/') ? file.type : 'image/jpeg'

    const prompt = `Read this receipt and reply with ONLY a JSON object, no other text:
{
  "is_receipt": true or false,
  "vendor": business name or null,
  "date": "YYYY-MM-DD" or null,
  "total": final amount paid as a number (including tax and tip) or null,
  "category": one of ${JSON.stringify(CATEGORIES)} or null
}`

    const aiRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || DEFAULT_MODEL,
        max_tokens: 400,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } },
              { type: 'text', text: prompt },
            ],
          },
        ],
      }),
    })

    if (!aiRes.ok) {
      const detail = await aiRes.text()
      throw new Error(`AI request failed (${aiRes.status}): ${detail.slice(0, 200)}`)
    }

    const aiJson = await aiRes.json()
    const text = (aiJson.content || []).map((c) => c.text || '').join('')
    const match = text.match(/\{[\s\S]*\}/)
    if (!match) throw new Error('AI reply had no JSON')
    const parsed = JSON.parse(match[0])

    if (parsed.is_receipt === false) {
      await supabase.from('expenses').update({ scan_status: 'failed' }).eq('id', expenseId)
      return res.status(200).json({ error: "That photo doesn't look like a receipt" })
    }

    // Only fill fields the rep left blank
    const changes = { scan_status: 'done' }
    if (!expense.vendor && parsed.vendor) changes.vendor = String(parsed.vendor).slice(0, 120)
    if (!expense.expense_date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date || '')) changes.expense_date = parsed.date
    if (expense.amount == null && typeof parsed.total === 'number' && parsed.total >= 0) changes.amount = Math.round(parsed.total * 100) / 100
    if (!expense.category) {
      // Prefer the category this rep used last time at the same merchant
      const vendorName = changes.vendor || expense.vendor
      let remembered = null
      if (vendorName) {
        const pattern = vendorName.replace(/[%_\\]/g, (c) => '\\' + c)
        const { data: past } = await supabase
          .from('expenses')
          .select('category')
          .eq('user_id', expense.user_id)
          .ilike('vendor', pattern)
          .not('category', 'is', null)
          .neq('id', expenseId)
          .order('created_at', { ascending: false })
          .limit(1)
        remembered = past?.[0]?.category || null
      }
      if (remembered) changes.category = remembered
      else if (CATEGORIES.includes(parsed.category)) changes.category = parsed.category
    }

    const { error: updateError } = await supabase.from('expenses').update(changes).eq('id', expenseId)
    if (updateError) throw updateError

    return res.status(200).json({ ok: true, filled: changes })
  } catch (err) {
    console.error(err)
    await supabase.from('expenses').update({ scan_status: 'failed' }).eq('id', expenseId)
    return res.status(200).json({ error: String(err?.message || err) })
  }
}
