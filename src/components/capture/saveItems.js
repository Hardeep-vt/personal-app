// Writes the ticked review items to the sheet, using the same row layouts the
// tabs use when you add things by hand.
//
// Existing data is only ever added to:
//   - chats are new rows on the person's timeline;
//   - "add to notes" appends a dated line after their current notes;
//   - "fill in" writes a field only while it is empty (tags are merged);
//   - journal text is appended; other journal values replace only when you ticked
//     an item the review screen warned about.
// Rows are re-read just before each write, so a change made elsewhere since the
// review screen opened is never overwritten.

import { getRows, appendRow, updateRow, setJournalEntry } from '../../services/sheets'
import { SHEETS } from '../../config'

const genId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
const now = () => new Date().toISOString()

// newIds maps a new person's name to the id their row was given. Pass the same
// object to a retry so chats with a person created on the first try still find them.
export async function saveItems(spreadsheetId, items, context, newIds = {}) {
  const results = []
  for (const item of items) {
    try {
      const message = await saveOne(spreadsheetId, item, context, newIds)
      results.push({ key: item.key, kind: item.kind, ok: true, message: message || '' })
    } catch (e) {
      results.push({ key: item.key, kind: item.kind, ok: false, message: e.message || 'Failed' })
    }
  }
  return results
}

async function saveOne(spreadsheetId, item, context, newIds) {
  switch (item.kind) {
    case 'todo_add':
      await appendRow(spreadsheetId, SHEETS.TODOS, [
        genId(), item.title, item.description, item.horizon, item.context, item.priority, item.due_date, 'active', now(),
      ])
      return ''

    case 'note_add':
      await appendRow(spreadsheetId, SHEETS.NOTES, [genId(), item.title, item.body, item.tags, now(), now()])
      return ''

    case 'person_add': {
      const id = genId()
      await appendRow(spreadsheetId, SHEETS.PEOPLE, [
        id, item.name, '', item.relationship, item.how_met, item.location, item.tags, item.notes, now(), now(),
      ])
      newIds[item.name.toLowerCase()] = id
      return ''
    }

    case 'interaction_add': {
      const personId = personIdFor(item.person, newIds)
      await appendRow(spreadsheetId, SHEETS.INTERACTIONS, [genId(), personId, item.date, item.summary, now()])
      return ''
    }

    case 'person_note_append':
      return updatePerson(spreadsheetId, personIdFor(item.person, newIds), p => {
        const line = `${context.today}: ${item.text}`
        return { ...p, notes: p.notes ? `${p.notes}\n${line}` : line }
      })

    case 'person_fill':
      return updatePerson(spreadsheetId, personIdFor(item.person, newIds), p => {
        if (item.field === 'tags') {
          const tags = [...new Set([...splitTags(p.tags), ...splitTags(item.value)])]
          return { ...p, tags: tags.join(', ') }
        }
        if (String(p[item.field] || '').trim()) return null // already set: never overwrite
        return { ...p, [item.field]: item.value }
      })

    case 'journal_set': {
      const metric = context.metrics.find(m => m.id === item.metric)
      let value = item.value
      if (metric?.type === 'text') {
        const entries = await getRows(spreadsheetId, SHEETS.JOURNAL_ENTRIES)
        const existing = entries.find(e => e.metric_id === item.metric && e.date === item.date)?.value
        if (existing) value = `${existing}\n${value}`
      }
      await setJournalEntry(spreadsheetId, item.metric, item.date, value)
      return ''
    }

    default:
      throw new Error(`Unknown kind ${item.kind}`)
  }
}

function personIdFor(ref, newIds) {
  if (ref.startsWith('new:')) {
    const id = newIds[ref.slice(4).toLowerCase()]
    if (!id) throw new Error(`${ref.slice(4)} wasn't added. Tick and save the new person too.`)
    return id
  }
  return ref
}

// Re-reads the person, applies change(), and writes the whole row back.
// change() returns null to skip. Returns a message for the results list.
async function updatePerson(spreadsheetId, personId, change) {
  const rows = await getRows(spreadsheetId, SHEETS.PEOPLE)
  const idx = rows.findIndex(r => r.id === personId)
  if (idx === -1) throw new Error('That person no longer exists.')
  const next = change(rows[idx])
  if (!next) return 'Skipped: already set'
  await updateRow(spreadsheetId, SHEETS.PEOPLE, idx, [
    next.id, next.name, next.birthday, next.relationship, next.how_met, next.location,
    next.tags, next.notes, next.created_at, now(),
  ])
  return ''
}

function splitTags(s) {
  return String(s || '').split(',').map(t => t.trim()).filter(Boolean)
}
