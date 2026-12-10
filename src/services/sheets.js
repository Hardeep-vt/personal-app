import { getStoredToken, notifyAuthLost } from './googleAuth'

const BASE = 'https://sheets.googleapis.com/v4/spreadsheets'

async function req(url, options = {}) {
  const token = getStoredToken()
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  })
  // The token has expired or been revoked. It can't be renewed without a user
  // gesture, so hand the app back to the reconnect screen rather than letting every
  // subsequent request fail in the background.
  if (res.status === 401) {
    notifyAuthLost()
    throw new Error('Your session expired. Tap reconnect to continue.')
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err?.error?.message || `HTTP ${res.status}`)
  }
  const text = await res.text()
  return text ? JSON.parse(text) : {}
}

export async function getOrCreateSpreadsheet(name, storageKey = 'spreadsheet_id') {
  const stored = localStorage.getItem(storageKey)
  if (stored) {
    await ensureSheets(stored)
    return stored
  }

  const search = await req(
    `https://www.googleapis.com/drive/v3/files?q=name='${name}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`
  )

  if (search.files?.length > 0) {
    const id = search.files[0].id
    localStorage.setItem(storageKey, id)
    await ensureSheets(id)
    return id
  }

  const created = await req('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: name },
      sheets: [
        { properties: { title: 'food_log' } },
        { properties: { title: 'exercise_log' } },
        { properties: { title: 'notes' } },
        { properties: { title: 'todos' } },
        { properties: { title: 'people' } },
        { properties: { title: 'interactions' } },
        { properties: { title: 'meal_times' } },
        { properties: { title: 'trash' } },
        { properties: { title: 'calendar_events' } },
        { properties: { title: 'recurring_templates' } },
        { properties: { title: 'habit_completions' } },
        { properties: { title: 'journal_metrics' } },
        { properties: { title: 'journal_entries' } },
        { properties: { title: 'flashcards' } },
        { properties: { title: 'captures' } },
        { properties: { title: 'meditation_log' } },
        { properties: { title: 'journal_log' } },
      ],
    }),
  })

  await writeHeaders(created.spreadsheetId)
  localStorage.setItem(storageKey, created.spreadsheetId)
  return created.spreadsheetId
}

async function ensureSheets(spreadsheetId) {
  const meta = await req(`${BASE}/${spreadsheetId}`)
  const existing = meta.sheets.map(s => s.properties.title)
  const needed = ['people', 'interactions', 'meal_times', 'trash', 'calendar_events', 'recurring_templates', 'habit_completions', 'journal_metrics', 'journal_entries', 'flashcards', 'captures', 'meditation_log', 'journal_log']
  const toCreate = needed.filter(n => !existing.includes(n))
  if (toCreate.length > 0) {
    await req(`${BASE}/${spreadsheetId}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        requests: toCreate.map(title => ({ addSheet: { properties: { title } } })),
      }),
    })
    if (toCreate.includes('people') || toCreate.includes('interactions')) await writePeopleHeaders(spreadsheetId)
    if (toCreate.includes('meal_times')) await writeMealTimesHeaders(spreadsheetId)
    if (toCreate.includes('trash')) await writeTrashHeaders(spreadsheetId)
    if (toCreate.includes('calendar_events')) await writeCalendarHeaders(spreadsheetId)
    if (toCreate.includes('recurring_templates')) await writeRecurringTemplateHeaders(spreadsheetId)
    if (toCreate.includes('habit_completions')) await writeHabitCompletionHeaders(spreadsheetId)
    if (toCreate.includes('journal_metrics')) await writeJournalMetricsHeaders(spreadsheetId)
    if (toCreate.includes('journal_entries')) await writeJournalEntriesHeaders(spreadsheetId)
    if (toCreate.includes('flashcards')) await writeFlashcardHeaders(spreadsheetId)
    if (toCreate.includes('captures')) await writeCaptureHeaders(spreadsheetId)
    if (toCreate.includes('meditation_log')) await writeHeaderRow(spreadsheetId, 'meditation_log', MEDITATION_HEADERS)
    if (toCreate.includes('journal_log')) await writeHeaderRow(spreadsheetId, 'journal_log', JOURNAL_LOG_HEADERS)
  }
  await ensureFoodMacroHeaders(spreadsheetId)
  await ensureCalendarEventHeaders(spreadsheetId)
  await ensureRecurringTemplateHeaders(spreadsheetId)
  await ensureHabitCompletionHeaders(spreadsheetId)
  await ensureFlashcardHeaders(spreadsheetId)
  await ensureExerciseHeaders(spreadsheetId)
}

// exercise_log: exercise_type holds the category (Strength, Cardio, Yoga, Sports,
// Other); name is the exercise itself (Bench press, Incline walk…). Older rows have
// only a type (Weights, Walk/Run…), which the app maps onto these categories.
export const EXERCISE_HEADERS = ['id', 'date', 'exercise_type', 'duration_min', 'sets', 'reps', 'weight_kg', 'notes', 'name', 'source', 'created_at']
// One row per meditation session. source: timer, manual or voice.
export const MEDITATION_HEADERS = ['id', 'date', 'start_time', 'duration_min', 'type', 'feeling', 'notes', 'source', 'created_at']
// Free-form journal entries (the daily Check-in metrics live in journal_entries).
export const JOURNAL_LOG_HEADERS = ['id', 'date', 'created_at', 'text', 'mood', 'themes', 'source', 'capture_id', 'updated_at']

function colLetter(n) {
  let s = ''
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26) }
  return s
}

async function writeHeaderRow(spreadsheetId, sheet, headers) {
  await req(`${BASE}/${spreadsheetId}/values/${sheet}!A1:${colLetter(headers.length)}1?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [headers] }),
  })
}

// Adds the name/source/created_at columns to exercise_log sheets made before them.
// Only the header row is written; old rows keep empty cells there.
async function ensureExerciseHeaders(spreadsheetId) {
  const data = await req(`${BASE}/${spreadsheetId}/values/exercise_log!1:1`)
  const headers = data.values?.[0] || []
  if (headers.includes('name')) return
  await writeHeaderRow(spreadsheetId, 'exercise_log', EXERCISE_HEADERS)
}

async function writeTrashHeaders(spreadsheetId) {
  await req(`${BASE}/${spreadsheetId}/values/trash!A1:E1?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [['id', 'sheet', 'original_id', 'data', 'deleted_at']] }),
  })
}

async function writeCalendarHeaders(spreadsheetId) {
  await req(`${BASE}/${spreadsheetId}/values/calendar_events!A1:I1?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [['id', 'title', 'date', 'start_time', 'end_time', 'todo_id', 'status', 'category', 'description']] }),
  })
}

async function writeRecurringTemplateHeaders(spreadsheetId) {
  await req(`${BASE}/${spreadsheetId}/values/recurring_templates!A1:H1?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [['id', 'title', 'days_of_week', 'start_time', 'end_time', 'category', 'active', 'description']] }),
  })
}

// Backfills the description/category columns for calendar_events sheets created before they existed.
async function ensureCalendarEventHeaders(spreadsheetId) {
  const data = await req(`${BASE}/${spreadsheetId}/values/calendar_events!1:1`)
  const headers = data.values?.[0] || []
  if (headers.includes('description') && headers.includes('category')) return
  const newHeaders = ['id', 'title', 'date', 'start_time', 'end_time', 'todo_id', 'status', 'category', 'description']
  await req(`${BASE}/${spreadsheetId}/values/calendar_events!A1:I1?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [newHeaders] }),
  })
}

// Backfills the description column for recurring_templates sheets created before it existed.
async function ensureRecurringTemplateHeaders(spreadsheetId) {
  const data = await req(`${BASE}/${spreadsheetId}/values/recurring_templates!1:1`)
  const headers = data.values?.[0] || []
  if (headers.includes('description')) return
  const newHeaders = ['id', 'title', 'days_of_week', 'start_time', 'end_time', 'category', 'active', 'description']
  await req(`${BASE}/${spreadsheetId}/values/recurring_templates!A1:H1?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [newHeaders] }),
  })
}

async function writeHabitCompletionHeaders(spreadsheetId) {
  await req(`${BASE}/${spreadsheetId}/values/habit_completions!A1:D1?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [['template_id', 'date', 'status', 'updated_at']] }),
  })
}

// Migrates habit_completions from the old binary schema (row present = done) to an explicit
// status column ('done' | 'not_done'), preserving existing done-markings.
async function ensureHabitCompletionHeaders(spreadsheetId) {
  const data = await req(`${BASE}/${spreadsheetId}/values/habit_completions!1:1`)
  const headers = data.values?.[0] || []
  if (headers.includes('status')) return
  const allData = await req(`${BASE}/${spreadsheetId}/values/habit_completions`)
  const rows = (allData.values || []).slice(1)
  const newHeaders = ['template_id', 'date', 'status', 'updated_at']
  const newRows = rows.map(r => [r[0] || '', r[1] || '', 'done', r[2] || new Date().toISOString()])
  await req(`${BASE}/${spreadsheetId}/values/habit_completions!A1:D${newRows.length + 1}?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [newHeaders, ...newRows] }),
  })
}

async function writeJournalMetricsHeaders(spreadsheetId) {
  await req(`${BASE}/${spreadsheetId}/values/journal_metrics!A1:F1?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [['id', 'name', 'type', 'unit', 'sort_order', 'active']] }),
  })
}

async function writeJournalEntriesHeaders(spreadsheetId) {
  await req(`${BASE}/${spreadsheetId}/values/journal_entries!A1:E1?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [['id', 'date', 'metric_id', 'value', 'updated_at']] }),
  })
}

const FLASHCARD_HEADERS = ['id', 'deck', 'front', 'back', 'created_at', 'last_reviewed', 'review_count', 'weight', 'flagged']

async function writeFlashcardHeaders(spreadsheetId) {
  await req(`${BASE}/${spreadsheetId}/values/flashcards!A1:I1?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [FLASHCARD_HEADERS] }),
  })
}

// Adds the weight/flagged columns to flashcards sheets created before they existed.
// Only the header row is written — existing cards keep empty cells, which the app
// reads as weight 1 / not flagged.
async function ensureFlashcardHeaders(spreadsheetId) {
  const data = await req(`${BASE}/${spreadsheetId}/values/flashcards!1:1`)
  const headers = data.values?.[0] || []
  if (headers.includes('weight') && headers.includes('flagged')) return
  await req(`${BASE}/${spreadsheetId}/values/flashcards!A1:I1?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [FLASHCARD_HEADERS] }),
  })
}

// One row per voice capture: the full transcript, each AI's answer, and what was saved.
export const CAPTURE_HEADERS = ['id', 'created_at', 'transcript', 'claude_result', 'apple_result', 'chosen', 'saved', 'updated_at']

async function writeCaptureHeaders(spreadsheetId) {
  await req(`${BASE}/${spreadsheetId}/values/captures!A1:H1?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [CAPTURE_HEADERS] }),
  })
}

async function writeMealTimesHeaders(spreadsheetId) {
  await req(`${BASE}/${spreadsheetId}/values/meal_times!A1:C1?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [['date', 'meal_type', 'time']] }),
  })
}

async function ensureFoodMacroHeaders(spreadsheetId) {
  const data = await req(`${BASE}/${spreadsheetId}/values/food_log!1:1`)
  const headers = data.values?.[0] || []
  if (headers.includes('health')) return
  const newHeaders = ['id', 'date', 'meal_type', 'food_name', 'quantity', 'unit', 'calories', 'protein', 'fat', 'carbs', 'health']
  await req(`${BASE}/${spreadsheetId}/values/food_log!A1:K1?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [newHeaders] }),
  })
}

async function writeHeaders(spreadsheetId) {
  const headers = [
    { range: 'food_log!A1', values: [['id', 'date', 'meal_type', 'food_name', 'quantity', 'unit', 'calories', 'protein', 'fat', 'carbs', 'health']] },
    { range: 'exercise_log!A1', values: [EXERCISE_HEADERS] },
    { range: 'notes!A1', values: [['id', 'title', 'body', 'tags', 'created_at', 'updated_at']] },
    { range: 'todos!A1', values: [['id', 'title', 'description', 'horizon', 'context', 'priority', 'due_date', 'status', 'created_at']] },
    { range: 'people!A1', values: [['id', 'name', 'birthday', 'relationship', 'how_met', 'location', 'tags', 'notes', 'created_at', 'updated_at']] },
    { range: 'interactions!A1', values: [['id', 'person_id', 'date', 'summary', 'created_at']] },
    { range: 'meal_times!A1', values: [['date', 'meal_type', 'time']] },
    { range: 'trash!A1', values: [['id', 'sheet', 'original_id', 'data', 'deleted_at']] },
    { range: 'calendar_events!A1', values: [['id', 'title', 'date', 'start_time', 'end_time', 'todo_id', 'status', 'category', 'description']] },
    { range: 'recurring_templates!A1', values: [['id', 'title', 'days_of_week', 'start_time', 'end_time', 'category', 'active', 'description']] },
    { range: 'habit_completions!A1', values: [['template_id', 'date', 'status', 'updated_at']] },
    { range: 'journal_metrics!A1', values: [['id', 'name', 'type', 'unit', 'sort_order', 'active']] },
    { range: 'journal_entries!A1', values: [['id', 'date', 'metric_id', 'value', 'updated_at']] },
    { range: 'flashcards!A1', values: [['id', 'deck', 'front', 'back', 'created_at', 'last_reviewed', 'review_count', 'weight', 'flagged']] },
    { range: 'captures!A1', values: [CAPTURE_HEADERS] },
    { range: 'meditation_log!A1', values: [MEDITATION_HEADERS] },
    { range: 'journal_log!A1', values: [JOURNAL_LOG_HEADERS] },
  ]
  await req(`${BASE}/${spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ valueInputOption: 'RAW', data: headers }),
  })
}

async function writePeopleHeaders(spreadsheetId) {
  const headers = [
    { range: 'people!A1', values: [['id', 'name', 'birthday', 'relationship', 'how_met', 'location', 'tags', 'notes', 'created_at', 'updated_at']] },
    { range: 'interactions!A1', values: [['id', 'person_id', 'date', 'summary', 'created_at']] },
  ]
  await req(`${BASE}/${spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ valueInputOption: 'RAW', data: headers }),
  })
}

export async function getRows(spreadsheetId, sheet) {
  const data = await req(`${BASE}/${spreadsheetId}/values/${sheet}`)
  const rows = data.values || []
  if (rows.length < 2) return []
  const [headers, ...body] = rows
  return body.map(row => Object.fromEntries(headers.map((h, i) => [h, row[i] ?? ''])))
}

export async function appendRow(spreadsheetId, sheet, row) {
  await req(`${BASE}/${spreadsheetId}/values/${sheet}!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    body: JSON.stringify({ values: [row] }),
  })
}

export async function updateRow(spreadsheetId, sheet, rowIndex, row) {
  const sheetRow = rowIndex + 2
  const colLetter = String.fromCharCode(64 + row.length)
  await req(`${BASE}/${spreadsheetId}/values/${sheet}!A${sheetRow}:${colLetter}${sheetRow}?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [row] }),
  })
}

export async function deleteRow(spreadsheetId, sheet, rowIndex) {
  const meta = await req(`${BASE}/${spreadsheetId}`)
  const sheetMeta = meta.sheets.find(s => s.properties.title === sheet)
  const sheetId = sheetMeta.properties.sheetId

  await req(`${BASE}/${spreadsheetId}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [{
        deleteDimension: {
          range: { sheetId, dimension: 'ROWS', startIndex: rowIndex + 1, endIndex: rowIndex + 2 },
        },
      }],
    }),
  })
}

function trashId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }

// Moves a row to the trash sheet instead of permanently deleting it.
export async function softDeleteRow(spreadsheetId, sheet, rowIndex, rowObj) {
  const trashRow = [trashId(), sheet, rowObj.id || '', JSON.stringify(rowObj), new Date().toISOString()]
  await appendRow(spreadsheetId, 'trash', trashRow)
  await deleteRow(spreadsheetId, sheet, rowIndex)
}

export async function getTrash(spreadsheetId) {
  return getRows(spreadsheetId, 'trash')
}

// Restores a trashed row back to its original sheet, then removes it from trash.
export async function restoreTrashRow(spreadsheetId, trashRowIndex, trashRowObj) {
  const data = JSON.parse(trashRowObj.data)
  const headerData = await req(`${BASE}/${spreadsheetId}/values/${trashRowObj.sheet}!1:1`)
  const headers = headerData.values?.[0] || Object.keys(data)
  const row = headers.map(h => data[h] ?? '')
  await appendRow(spreadsheetId, trashRowObj.sheet, row)
  await deleteRow(spreadsheetId, 'trash', trashRowIndex)
}

export async function purgeTrashRow(spreadsheetId, trashRowIndex) {
  await deleteRow(spreadsheetId, 'trash', trashRowIndex)
}

// Permanently removes trash entries older than maxAgeDays.
export async function purgeOldTrash(spreadsheetId, maxAgeDays = 30) {
  const rows = await getTrash(spreadsheetId)
  const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000
  const toDelete = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => new Date(r.deleted_at).getTime() < cutoff)
    .sort((a, b) => b.i - a.i)
  for (const { i } of toDelete) {
    await deleteRow(spreadsheetId, 'trash', i)
  }
}

function genId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }

// --- calendar_events ---

export async function createCalendarEvent(spreadsheetId, { title, date, start_time, end_time, todo_id = '', category = '', description = '' }) {
  const row = [genId(), title, date, start_time, end_time, todo_id, 'pending', category, description]
  await appendRow(spreadsheetId, 'calendar_events', row)
}

export async function updateCalendarEvent(spreadsheetId, rowIndex, row) {
  await updateRow(spreadsheetId, 'calendar_events', rowIndex, [
    row.id, row.title, row.date, row.start_time, row.end_time, row.todo_id || '', row.status || 'pending', row.category || '', row.description || '',
  ])
}

export async function setCalendarEventStatus(spreadsheetId, rowIndex, row, status) {
  await updateCalendarEvent(spreadsheetId, rowIndex, { ...row, status })
}

// --- recurring_templates ---

export async function createRecurringTemplate(spreadsheetId, { title, days_of_week, start_time, end_time, category = '', description = '' }) {
  const row = [genId(), title, days_of_week.join(','), start_time, end_time, category, 'true', description]
  await appendRow(spreadsheetId, 'recurring_templates', row)
}

export async function updateRecurringTemplate(spreadsheetId, rowIndex, row) {
  const days = Array.isArray(row.days_of_week) ? row.days_of_week.join(',') : row.days_of_week
  await updateRow(spreadsheetId, 'recurring_templates', rowIndex, [
    row.id, row.title, days, row.start_time, row.end_time, row.category || '', String(row.active), row.description || '',
  ])
}

// --- habit_completions ---

// Sets (or clears, via status='pending') the explicit done/not_done status of one occurrence.
export async function setHabitStatus(spreadsheetId, templateId, date, status) {
  const rows = await getRows(spreadsheetId, 'habit_completions')
  const idx = rows.findIndex(r => r.template_id === templateId && r.date === date)
  if (status === 'pending') {
    if (idx !== -1) await deleteRow(spreadsheetId, 'habit_completions', idx)
    return
  }
  const row = [templateId, date, status, new Date().toISOString()]
  if (idx !== -1) await updateRow(spreadsheetId, 'habit_completions', idx, row)
  else await appendRow(spreadsheetId, 'habit_completions', row)
}

// Expands active recurring_templates into virtual occurrence tiles for each date in [startDate, endDate] (inclusive, 'YYYY-MM-DD' strings).
// status is 'done' | 'not_done' | 'pending', based on a matching habit_completions row (absent = pending).
export function expandRecurringOccurrences(templates, completions, startDate, endDate) {
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const occurrences = []
  const start = new Date(startDate + 'T00:00:00')
  const end = new Date(endDate + 'T00:00:00')

  for (const tmpl of templates.filter(t => t.active === 'true' || t.active === true)) {
    const days = (tmpl.days_of_week || '').split(',').map(d => d.trim()).filter(Boolean)
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const dayLabel = DOW[d.getDay()]
      if (!days.includes(dayLabel)) continue
      const date = d.toISOString().slice(0, 10)
      const completion = completions.find(c => c.template_id === tmpl.id && c.date === date)
      occurrences.push({
        templateId: tmpl.id,
        title: tmpl.title,
        date,
        start_time: tmpl.start_time,
        end_time: tmpl.end_time,
        category: tmpl.category,
        description: tmpl.description,
        status: completion?.status || 'pending',
      })
    }
  }
  return occurrences
}

// --- journal_metrics ---

export async function createJournalMetric(spreadsheetId, { name, type, unit = '', sort_order = 0 }) {
  const row = [genId(), name, type, unit, String(sort_order), 'true']
  await appendRow(spreadsheetId, 'journal_metrics', row)
}

export async function updateJournalMetric(spreadsheetId, rowIndex, row) {
  await updateRow(spreadsheetId, 'journal_metrics', rowIndex, [
    row.id, row.name, row.type, row.unit || '', String(row.sort_order ?? 0), String(row.active),
  ])
}

// --- journal_entries ---

// Sets (or clears, via value='') a metric's value for one date.
export async function setJournalEntry(spreadsheetId, metricId, date, value) {
  const rows = await getRows(spreadsheetId, 'journal_entries')
  const idx = rows.findIndex(r => r.metric_id === metricId && r.date === date)
  if (value === '') {
    if (idx !== -1) await deleteRow(spreadsheetId, 'journal_entries', idx)
    return
  }
  const row = [rows[idx]?.id || genId(), date, metricId, value, new Date().toISOString()]
  if (idx !== -1) await updateRow(spreadsheetId, 'journal_entries', idx, row)
  else await appendRow(spreadsheetId, 'journal_entries', row)
}

// --- flashcards ---

export async function getFlashcards(spreadsheetId) {
  return getRows(spreadsheetId, 'flashcards')
}

export async function createFlashcard(spreadsheetId, { deck, front, back }) {
  const row = [genId(), deck, front, back, new Date().toISOString(), '', '0', '1', '']
  await appendRow(spreadsheetId, 'flashcards', row)
}

// Appends many cards in one request — used for bulk-pasting a deck.
export async function createFlashcards(spreadsheetId, cards) {
  const stamp = new Date().toISOString()
  const rows = cards.map(c => [genId(), c.deck, c.front, c.back, stamp, '', '0', '1', ''])
  await req(`${BASE}/${spreadsheetId}/values/flashcards!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    body: JSON.stringify({ values: rows }),
  })
}

export async function updateFlashcard(spreadsheetId, rowIndex, row) {
  await updateRow(spreadsheetId, 'flashcards', rowIndex, [
    row.id, row.deck, row.front, row.back, row.created_at || '', row.last_reviewed || '', String(row.review_count ?? 0),
    row.weight ?? '1', row.flagged || '',
  ])
}

// Persists one swipe: the new draw weight, the flag state, and a review stamp.
// Written per swipe (one row) rather than batched at the end, so nothing is lost
// when the session is closed mid-review.
export async function recordFlashcardSwipe(spreadsheetId, cardId, { weight, flagged }) {
  const rows = await getFlashcards(spreadsheetId)
  const i = rows.findIndex(r => r.id === cardId)
  if (i === -1) return
  const row = rows[i]
  const sheetRow = i + 2
  await req(`${BASE}/${spreadsheetId}/values/flashcards!A${sheetRow}:I${sheetRow}?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [[
      row.id, row.deck, row.front, row.back, row.created_at || '',
      new Date().toISOString(),
      String((parseInt(row.review_count, 10) || 0) + 1),
      weight == null ? (row.weight || '1') : String(Math.round(weight * 1000) / 1000),
      flagged == null ? (row.flagged || '') : (flagged ? '1' : ''),
    ]] }),
  })
}

// Updates the `back` text of cards in a deck to match the bundled deck, matching on
// question text. Everything else on the row — weight, flag, review counts — is left
// untouched. Returns how many cards changed. Used by the "Refresh card text" button
// so edits to the shipped decks reach a sheet that already imported them.
export async function refreshFlashcardBacks(spreadsheetId, deck, bundleCards) {
  const backByFront = new Map(bundleCards.map(c => [c.front, c.back]))
  const rows = await getFlashcards(spreadsheetId)
  const data = []
  rows.forEach((row, i) => {
    if (row.deck !== deck) return
    const next = backByFront.get(row.front)
    if (next == null || next === row.back) return
    const r = i + 2
    data.push({
      range: `flashcards!A${r}:I${r}`,
      values: [[
        row.id, row.deck, row.front, next, row.created_at || '',
        row.last_reviewed || '', String(parseInt(row.review_count, 10) || 0),
        row.weight ?? '1', row.flagged || '',
      ]],
    })
  })
  if (data.length === 0) return 0
  await req(`${BASE}/${spreadsheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ valueInputOption: 'RAW', data }),
  })
  return data.length
}

// Toggles just the flagged column for one card.
export async function setFlashcardFlag(spreadsheetId, cardId, flagged) {
  const rows = await getFlashcards(spreadsheetId)
  const i = rows.findIndex(r => r.id === cardId)
  if (i === -1) return
  await req(`${BASE}/${spreadsheetId}/values/flashcards!I${i + 2}?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [[flagged ? '1' : '']] }),
  })
}

export async function deleteFlashcard(spreadsheetId, cardId) {
  const rows = await getFlashcards(spreadsheetId)
  const idx = rows.findIndex(r => r.id === cardId)
  if (idx === -1) return
  await softDeleteRow(spreadsheetId, 'flashcards', idx, rows[idx])
}

// Renames a deck across every card belonging to it.
export async function renameFlashcardDeck(spreadsheetId, oldDeck, newDeck) {
  const rows = await getFlashcards(spreadsheetId)
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].deck === oldDeck) {
      await updateFlashcard(spreadsheetId, i, { ...rows[i], deck: newDeck })
    }
  }
}

// Deletes every card in a deck. Iterates back-to-front so earlier row indices stay valid.
export async function deleteFlashcardDeck(spreadsheetId, deck) {
  const rows = await getFlashcards(spreadsheetId)
  const targets = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.deck === deck).sort((a, b) => b.i - a.i)
  for (const { r, i } of targets) {
    await softDeleteRow(spreadsheetId, 'flashcards', i, r)
  }
}

// --- Drive backups ---

const DRIVE_BASE = 'https://www.googleapis.com/drive/v3/files'
const BACKUP_FOLDER_NAME = 'personal-app-backups'
const BACKUP_KEEP = 14

async function getOrCreateBackupFolder() {
  const q = `name='${BACKUP_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  const search = await req(`${DRIVE_BASE}?q=${encodeURIComponent(q)}`)
  if (search.files?.length > 0) return search.files[0].id
  const created = await req(DRIVE_BASE, {
    method: 'POST',
    body: JSON.stringify({ name: BACKUP_FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
  })
  return created.id
}

async function pruneOldBackups(folderId) {
  const q = `'${folderId}' in parents and trashed=false`
  const list = await req(`${DRIVE_BASE}?q=${encodeURIComponent(q)}&orderBy=createdTime&fields=files(id,createdTime)`)
  const files = list.files || []
  const toDelete = files.slice(0, Math.max(0, files.length - BACKUP_KEEP))
  for (const f of toDelete) {
    await req(`${DRIVE_BASE}/${f.id}`, { method: 'DELETE' })
  }
}

// Copies the spreadsheet into a Drive backups folder and prunes old copies beyond BACKUP_KEEP.
export async function backupSpreadsheet(spreadsheetId, spreadsheetName) {
  const folderId = await getOrCreateBackupFolder()
  const stamp = localDateStr()
  await req(`${DRIVE_BASE}/${spreadsheetId}/copy`, {
    method: 'POST',
    body: JSON.stringify({ name: `${spreadsheetName} backup ${stamp}`, parents: [folderId] }),
  })
  await pruneOldBackups(folderId)
}

// The calendar day on this phone (not UTC), so a "day" of backups starts at local midnight.
function localDateStr() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const backupKey = spreadsheetId => `last_backup_${spreadsheetId}`

// Runs backupSpreadsheet at most once per calendar day per spreadsheet, tracked in localStorage.
// Returns true if a backup exists for today (made now or earlier), false if it failed.
export async function maybeRunDailyBackup(spreadsheetId, spreadsheetName) {
  const key = backupKey(spreadsheetId)
  const today = localDateStr()
  if (localStorage.getItem(key) === today) return true
  try {
    await backupSpreadsheet(spreadsheetId, spreadsheetName)
    localStorage.setItem(key, today)
    return true
  } catch (e) {
    console.error('Daily backup failed', e)
    return false
  }
}

// The date ('YYYY-MM-DD') of the last successful backup made from this device, or null.
export function getLastBackupDate(spreadsheetId) {
  return localStorage.getItem(backupKey(spreadsheetId))
}
