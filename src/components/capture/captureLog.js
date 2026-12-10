// The `captures` tab: one row per capture with the full transcript, each AI's
// answer and what you saved. It's the permanent record of everything you said,
// and the data the Compare card is worked out from.
//
// Logging never blocks the capture itself: if a write fails, it's reported in the
// console and the capture carries on.

import { getRows, appendRow, updateRow, CAPTURE_HEADERS } from '../../services/sheets'
import { SHEETS } from '../../config'

export function newCaptureId() {
  return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
}

export async function logNewCapture(spreadsheetId, id, transcript) {
  const t = new Date().toISOString()
  await appendRow(spreadsheetId, SHEETS.CAPTURES, [id, t, transcript, '', '', '', '', t])
}

// Merges `fields` into the capture's row. Objects are stored as JSON text.
export async function updateCapture(spreadsheetId, id, fields) {
  const rows = await getRows(spreadsheetId, SHEETS.CAPTURES)
  const idx = rows.findIndex(r => r.id === id)
  if (idx === -1) return
  const next = { ...rows[idx], updated_at: new Date().toISOString() }
  for (const [k, v] of Object.entries(fields)) next[k] = typeof v === 'string' ? v : JSON.stringify(v)
  await updateRow(spreadsheetId, SHEETS.CAPTURES, idx, CAPTURE_HEADERS.map(h => next[h] ?? ''))
}

export async function getCaptures(spreadsheetId) {
  const rows = await getRows(spreadsheetId, SHEETS.CAPTURES)
  return rows.map(r => ({
    ...r,
    claude: safeJson(r.claude_result),
    apple: safeJson(r.apple_result),
    savedInfo: safeJson(r.saved),
  }))
}

function safeJson(s) {
  if (!s) return null
  try { return JSON.parse(s) } catch { return null }
}

// The Compare card's numbers, per AI, over every capture so far.
export function compareStats(captures) {
  const stats = {}
  for (const src of ['claude', 'apple']) {
    const ran = captures.filter(c => c[src])
    const ok = ran.filter(c => c[src].ok)
    const chosen = captures.filter(c => c.chosen === src && c.savedInfo)
    const proposed = chosen.reduce((n, c) => n + (c.savedInfo.proposed || 0), 0)
    const kept = chosen.reduce((n, c) => n + (c.savedInfo.saved || 0), 0)
    const edited = chosen.reduce((n, c) => n + (c.savedInfo.edited || 0), 0)
    const times = ok.map(c => c[src].ms).filter(Number.isFinite)
    stats[src] = {
      ran: ran.length,
      failed: ran.length - ok.length,
      avgItems: ok.length ? ok.reduce((n, c) => n + (c[src].items?.length || 0), 0) / ok.length : 0,
      chosen: chosen.length,
      keptPct: proposed ? Math.round((kept / proposed) * 100) : null,
      edited,
      avgSeconds: times.length ? times.reduce((a, b) => a + b, 0) / times.length / 1000 : null,
    }
  }
  return stats
}
