// Turns an AI's raw answer into review items, and checks each item against the
// sheet. Both AIs go through the same checks, so a sloppy answer shows up as
// problems on the review screen rather than as bad rows in the sheet.
//
// Each item gets:
//   problem  — it can't be saved as it stands (tap to fix it); never ticked.
//   warning  — it can be saved, but something deserves a look; may start unticked.
//   ticked   — whether it starts ticked on the review screen.

import { HORIZONS, CONTEXTS, PRIORITIES, RELATIONSHIPS, FILL_FIELDS, KIND_ORDER } from './itemTypes'

const KINDS = new Set(KIND_ORDER)
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

// Pulls the JSON object out of a model's reply, tolerating ```json fences and
// stray text around it (Apple's model sometimes adds them).
export function parseModelText(text) {
  if (typeof text !== 'string') throw new Error('The answer was empty.')
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start) throw new Error("The answer wasn't JSON.")
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    throw new Error("The answer wasn't valid JSON.")
  }
}

let keySeq = 0
const nextKey = () => `i${Date.now().toString(36)}${(keySeq++).toString(36)}`

const str = v => (v == null ? '' : String(v).trim())

// Raw answer ({items, unplaced}) → { items, unplaced } ready for review.
export function normalizeAnswer(raw, context) {
  const rawItems = Array.isArray(raw?.items) ? raw.items : []
  const unplaced = (Array.isArray(raw?.unplaced) ? raw.unplaced : []).map(str).filter(Boolean)

  const items = []
  for (const r of rawItems) {
    if (!r || !KINDS.has(r.kind)) {
      unplaced.push(`(not understood) ${JSON.stringify(r).slice(0, 200)}`)
      continue
    }
    const item = { key: nextKey(), kind: r.kind }
    for (const [k, v] of Object.entries(r)) if (k !== 'kind') item[k] = str(v)
    items.push(item)
  }

  // Names of people this same answer adds, so chats with them can point at them.
  const newNames = items.filter(i => i.kind === 'person_add' && i.name).map(i => i.name)
  const checked = items.map(i => checkItem(i, context, newNames))
  checked.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
  return { items: checked, unplaced }
}

// Re-checks one item (after an edit, or when the answer first arrives).
export function checkItem(input, context, newNames) {
  const item = { ...input, problem: '', warning: '' }
  const { people, metrics, entries, today } = context
  let startUnticked = false

  const fixChoice = (key, options, fallback) => {
    const match = options.find(o => o.toLowerCase() === str(item[key]).toLowerCase())
    item[key] = match || fallback
  }
  const fixDate = (key, fallback) => {
    if (!DATE_RE.test(str(item[key]))) item[key] = fallback
  }

  switch (item.kind) {
    case 'todo_add':
      if (!item.title) item.problem = 'No title'
      fixChoice('horizon', HORIZONS, 'Short-term')
      fixChoice('context', CONTEXTS, 'Personal')
      fixChoice('priority', PRIORITIES, 'Medium')
      fixDate('due_date', '')
      break

    case 'note_add':
      if (!item.title && item.body) item.title = item.body.split(/\s+/).slice(0, 6).join(' ')
      if (!item.title && !item.body) item.problem = 'Empty note'
      break

    case 'person_add': {
      fixChoice('relationship', RELATIONSHIPS, 'Friend')
      if (!item.name) { item.problem = 'No name'; break }
      fixDate('birthday', '')
      const same = people.find(p => p.name.toLowerCase() === item.name.toLowerCase())
      if (same) {
        item.warning = `You already have a ${same.name}. Same person? Untick this and log the chat to them instead.`
        startUnticked = true
      }
      break
    }

    case 'interaction_add':
    case 'person_note_append':
    case 'person_fill': {
      item.person = resolvePerson(item.person, people, newNames)
      if (!item.person) item.problem = 'Who is this? Tap to pick the person.'

      if (item.kind === 'interaction_add') {
        fixDate('date', today)
        if (!item.summary) item.problem = item.problem || 'Nothing to log'
      }
      if (item.kind === 'person_note_append' && !item.text) item.problem = item.problem || 'Nothing to add'

      if (item.kind === 'person_fill') {
        fixChoice('field', FILL_FIELDS, '')
        if (!item.field) item.problem = item.problem || 'Unknown field'
        else if (!item.value) item.problem = item.problem || 'No value'
        else if (item.field === 'birthday' && !DATE_RE.test(item.value)) item.problem = item.problem || 'Birthday must be a date'
        const person = people.find(p => p.id === item.person)
        if (!item.problem && person && item.field !== 'tags' && str(person[item.field])) {
          item.warning = `Already set to "${person[item.field]}". Existing values are never changed, so this will be skipped.`
          startUnticked = true
        }
      }
      break
    }

    case 'journal_set': {
      const metric = resolveMetric(item.metric, metrics)
      if (!metric) { item.problem = 'Unknown journal metric. Tap to pick one.'; break }
      item.metric = metric.id
      fixDate('date', today)
      const value = coerceMetricValue(metric, item.value)
      if (value == null) { item.problem = `"${item.value}" isn't a valid ${metric.name} value`; break }
      item.value = value
      const existing = entries[`${metric.id}|${item.date}`]
      if (existing) {
        if (metric.type === 'text') {
          item.warning = 'Will be added after the text already there.'
        } else if (existing !== value) {
          item.warning = `Already ${existing} that day. Tick to replace it.`
          startUnticked = true
        } else {
          item.warning = 'Already has this value.'
          startUnticked = true
        }
      }
      break
    }

    default:
      item.problem = 'Unknown kind'
  }

  item.ticked = !item.problem && !startUnticked
  return item
}

// Accepts an id, a new person's name from this same answer, or a name that
// matches exactly one existing person. Returns an id, 'new:<name>', or ''.
function resolvePerson(ref, people, newNames) {
  const r = str(ref)
  if (!r) return ''
  if (r.startsWith('new:')) return r
  if (people.some(p => p.id === r)) return r
  const lower = r.toLowerCase()
  const newName = newNames.find(n => n.toLowerCase() === lower)
  if (newName) return `new:${newName}`
  const exact = people.filter(p => p.name.toLowerCase() === lower)
  if (exact.length === 1) return exact[0].id
  const first = people.filter(p => p.name.toLowerCase().split(' ')[0] === lower)
  if (first.length === 1) return first[0].id
  return ''
}

function resolveMetric(ref, metrics) {
  const r = str(ref)
  return metrics.find(m => m.id === r) || metrics.find(m => m.name.toLowerCase() === r.toLowerCase()) || null
}

// The value in the form the Journal tab stores it, or null if it doesn't fit.
function coerceMetricValue(metric, raw) {
  const v = str(raw).toLowerCase()
  if (!v) return null
  if (metric.type === 'boolean') {
    if (['yes', 'y', 'true', '1'].includes(v)) return 'yes'
    if (['no', 'n', 'false', '0'].includes(v)) return 'no'
    return null
  }
  if (metric.type === 'scale') {
    const n = Math.round(parseFloat(v))
    return n >= 1 && n <= 5 ? String(n) : null
  }
  if (metric.type === 'text') return str(raw)
  const n = parseFloat(v.replace(/[^0-9.-]/g, ''))
  return Number.isFinite(n) ? String(n) : null
}

// Human-readable name for a person reference, for the review cards.
export function personLabel(ref, people) {
  if (!ref) return '?'
  if (ref.startsWith('new:')) return `${ref.slice(4)} (new)`
  return people.find(p => p.id === ref)?.name || '?'
}
