import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { submitDraftReport, getReportPdf } from '../lib/reports'
import { getQueue, processQueue } from '../lib/queue'
import { useSettings } from '../lib/settings'
import Header from '../components/Header.jsx'

const money = (n) => Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' })

function shortDate(d) {
  if (!d) return ''
  const [y, m, day] = String(d).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export default function Reports({ session }) {
  const settings = useSettings()
  const [draft, setDraft] = useState([])
  const [held, setHeld] = useState([])
  const [queuedCount, setQueuedCount] = useState(0)
  const [reports, setReports] = useState([])
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState(null) // { type: 'error' | 'ok', text, url }
  const [pdfLinks, setPdfLinks] = useState({})
  const [confirming, setConfirming] = useState(false)

  const load = useCallback(async () => {
    setQueuedCount((await getQueue()).length)
    const [{ data: ex }, { data: reps }] = await Promise.all([
      supabase
        .from('expenses')
        .select('id, expense_date, vendor, amount, category, on_hold, scan_status')
        .eq('user_id', session.user.id)
        .is('report_id', null)
        .order('expense_date', { ascending: false, nullsFirst: true }),
      supabase
        .from('reports')
        .select('id, title, status, submitted_at, total, expense_count')
        .eq('user_id', session.user.id)
        .neq('status', 'draft')
        .order('submitted_at', { ascending: false })
        .limit(24),
    ])
    setDraft((ex || []).filter((e) => !e.on_hold))
    setHeld((ex || []).filter((e) => e.on_hold))
    setReports(reps || [])
  }, [session.user.id])

  useEffect(() => { load() }, [load])

  const total = draft.reduce((s, e) => s + Number(e.amount || 0), 0)
  const incomplete = draft.filter((e) => e.amount == null || !e.expense_date)
  const reading = draft.filter((e) => e.scan_status === 'pending')
  const recipient = settings.report_recipient_email

  function handleAskSubmit() {
    setMessage(null)
    if (queuedCount > 0) {
      setMessage({ type: 'error', text: `${queuedCount} receipt${queuedCount === 1 ? ' is' : 's are'} still waiting to upload. Get signal and upload first.` })
      return
    }
    setConfirming(true)
  }

  async function handleSubmit() {
    setConfirming(false)
    setBusy('submit')
    try {
      const result = await submitDraftReport()
      setMessage({
        type: 'ok',
        text: result.email_sent
          ? `Submitted. ${money(result.total)} sent to ${result.recipient}.`
          : `Submitted, but email isn't set up yet, so nothing was sent. Open the PDF to send it yourself.`,
        url: result.url,
      })
      await load()
    } catch (err) {
      setMessage({ type: 'error', text: err.message })
    }
    setBusy('')
  }

  async function handlePdf(reportId) {
    const key = reportId || 'draft'
    setBusy('pdf-' + key)
    setMessage(null)
    try {
      const { url } = await getReportPdf(reportId)
      setPdfLinks((l) => ({ ...l, [key]: url }))
    } catch (err) {
      setMessage({ type: 'error', text: err.message })
    }
    setBusy('')
  }

  return (
    <div className="page">
      <Header title="Reports" showSignOut={false} back="/" />
      <main className="content content-wide reports-layout">
        <div className="reports-main">
        <section className="card month-card">
          <div className="muted">Current report</div>
          <div className="month-total">{money(total)}</div>
          <div className="muted">
            {draft.length} expense{draft.length === 1 ? '' : 's'}
            {held.length ? ` · ${held.length} on hold` : ''}
          </div>
          {recipient && <div className="muted small" style={{ marginTop: 6 }}>Submits to {recipient}</div>}
        </section>

        {queuedCount > 0 && (
          <section className="card notice notice-error">
            <p style={{ margin: 0 }}>{queuedCount} receipt{queuedCount === 1 ? '' : 's'} still waiting to upload.</p>
            <button className="btn btn-secondary btn-block" onClick={async () => { await processQueue(); load() }}>
              Upload now
            </button>
          </section>
        )}

        {incomplete.length > 0 && (
          <p className="error-text">
            {incomplete.length} expense{incomplete.length === 1 ? ' needs' : 's need'} an amount or date before you can submit.
          </p>
        )}
        {reading.length > 0 && (
          <p className="muted small">{reading.length} receipt{reading.length === 1 ? ' is' : 's are'} still being read…</p>
        )}

        <div className="form">
          {message && (
            <section className={message.type === 'error' ? 'card notice notice-error' : 'card notice notice-ok'}>
              <p style={{ margin: 0 }}>{message.text}</p>
              {message.url && (
                <a className="btn btn-secondary btn-block link-as-btn" href={message.url} target="_blank" rel="noreferrer">
                  Open PDF
                </a>
              )}
            </section>
          )}

          {confirming ? (
            <section className="card notice confirm-card">
              <p style={{ margin: 0 }}>
                Submit <b>{draft.length} expense{draft.length === 1 ? '' : 's'}</b> totaling <b>{money(total)}</b>
                {recipient ? <> to <b>{recipient}</b></> : ''}?
              </p>
              <p className="muted small" style={{ margin: 0 }}>Once submitted, these expenses can't be changed.</p>
              <button className="btn btn-primary btn-block" onClick={handleSubmit}>
                Yes, submit
              </button>
              <button className="btn btn-ghost btn-block" onClick={() => setConfirming(false)}>
                Cancel
              </button>
            </section>
          ) : (
            <button
              className="btn btn-primary btn-block"
              onClick={handleAskSubmit}
              disabled={!draft.length || incomplete.length > 0 || busy === 'submit'}
            >
              {busy === 'submit' ? 'Submitting…' : 'Submit report'}
            </button>
          )}
          {pdfLinks.draft ? (
            <a className="btn btn-secondary btn-block link-as-btn" href={pdfLinks.draft} target="_blank" rel="noreferrer">
              Open preview PDF
            </a>
          ) : (
            <button
              className="btn btn-secondary btn-block"
              onClick={() => handlePdf(null)}
              disabled={!draft.length || busy === 'pdf-draft'}
            >
              {busy === 'pdf-draft' ? 'Building PDF…' : 'Preview PDF'}
            </button>
          )}
        </div>

        </div>
        <div className="reports-side">
        <section className="card">
          <div className="section-head"><h3>In this report</h3></div>
          {draft.length === 0 ? (
            <p className="muted">Nothing to submit. New receipts land here automatically.</p>
          ) : (
            <ul className="list">
              {draft.map((e) => (
                <li key={e.id}>
                  <Link to={`/expense/${e.id}`} className="list-item">
                    <div>
                      <div className="item-title">{e.vendor || (e.scan_status === 'pending' ? 'Reading receipt…' : 'Receipt')}</div>
                      <div className="muted small">
                        {shortDate(e.expense_date) || <span className="error-text">No date</span>}
                        {e.category ? ` · ${e.category}` : ''}
                      </div>
                    </div>
                    <div className="item-amount">
                      {e.amount != null ? money(e.amount) : <span className="error-text">No amount</span>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {held.length > 0 && (
          <section className="card">
            <div className="section-head"><h3>On hold</h3><span className="badge badge-hold">{held.length}</span></div>
            <p className="muted small" style={{ marginTop: 0 }}>These stay out of the report until you take them off hold.</p>
            <ul className="list">
              {held.map((e) => (
                <li key={e.id}>
                  <Link to={`/expense/${e.id}`} className="list-item">
                    <div>
                      <div className="item-title">{e.vendor || 'Receipt'}</div>
                      <div className="muted small">{shortDate(e.expense_date)}{e.category ? ` · ${e.category}` : ''}</div>
                    </div>
                    <div className="item-amount">{e.amount != null ? money(e.amount) : '—'}</div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="card">
          <div className="section-head"><h3>Submitted</h3></div>
          {reports.length === 0 ? (
            <p className="muted">No reports submitted yet.</p>
          ) : (
            <ul className="list">
              {reports.map((r) => (
                <li key={r.id} className="list-item static">
                  <div style={{ minWidth: 0 }}>
                    <div className="item-title">{r.title}</div>
                    <div className="muted small">
                      Submitted {shortDate(r.submitted_at)} · {r.expense_count ?? '—'} expense{r.expense_count === 1 ? '' : 's'}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="item-amount">{money(r.total)}</div>
                    {pdfLinks[r.id] ? (
                      <a className="small-link" href={pdfLinks[r.id]} target="_blank" rel="noreferrer">Open PDF</a>
                    ) : (
                      <button className="link-small" onClick={() => handlePdf(r.id)} disabled={busy === 'pdf-' + r.id}>
                        {busy === 'pdf-' + r.id ? 'Building…' : 'PDF'}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        </div>
      </main>
    </div>
  )
}
