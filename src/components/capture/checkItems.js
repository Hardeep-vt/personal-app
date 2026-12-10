// Turns an AI's raw answer into review items, and checks each item against the
// sheet. Both AIs go through the same checks, so a sloppy answer shows up as
// problems on the review screen rather than as bad rows in the sheet.
//
// Each item gets:
//   problem  — it can't be saved as it stands (tap to fix it); never ticked.
//   warning  — it can be saved, but something deserves a look; may start unticked.
//   ticked   — whether it starts ticked on the review screen.

import {
  HORIZONS, CONTEXTS, PRIORITIES, RELATIONSHIPS, FILL_FIELDS, KIND_ORDER,
  MEAL_TYPES, EXERCISE_CATEGORIES, MEDITATION_TYPES, MOODS,
} from './itemTypes'
import { findExercise } from '../exercise/exerciseLibrary'
import indianFoods from '../../data/indianFoods'
import { cleanSpeech } from './journalCue'

const KINDS = new Set(KIND_ORDER)
const KIND_BY_LETTERS = Object.fromEntries(KIND_ORDER.map(k => [k.replace(/_/g, ''), k]))
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

// Pulls the JSON object out of a model's reply, tolerating ```json fences and
// stray text around it (Apple's model sometimes adds them). If the whole thing
// isn't valid JSON (Apple sometimes wraps items in stray quotes or adds an extra
// brace), each {"kind":…} object is rescued on its own.
export function parseModelText(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('The answer was empty.')
  const t = text.replace(/[“”]/g, '"')
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start === -1 || end <= start) throw new Error("The answer wasn't JSON.")
  try {
    return JSON.parse(t.slice(start, end + 1))
  } catch { /* try rescuing the items one by one */ }
  const items = []
  const re = /\{\s*"kind"/g
  let m
  while ((m = re.exec(t))) {
    const obj = balancedObject(t, m.index)
    if (!obj) continue
    try { items.push(JSON.parse(obj)) } catch { /* skip this one */ }
    re.lastIndex = m.index + obj.length
  }
  if (!items.length) throw new Error("The answer wasn't valid JSON.")
  return { items, unplaced: [] }
}

// The text of the {…} object starting at i, respecting strings, or null.
function balancedObject(t, i) {
  let depth = 0
  let inStr = false
  for (let j = i; j < t.length; j++) {
    const c = t[j]
    if (inStr) {
      if (c === '\\') j++
      else if (c === '"') inStr = false
    } else if (c === '"') inStr = true
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) return t.slice(i, j + 1)
  }
  return null
}

let keySeq = 0
const nextKey = () => `i${Date.now().toString(36)}${(keySeq++).toString(36)}`

const str = v => (v == null ? '' : String(v).trim())

// Raw answer ({items, unplaced}) → { items, unplaced } ready for review.
export function normalizeAnswer(raw, context) {
  const rawItems = Array.isArray(raw?.items) ? raw.items : []
  const unplaced = (Array.isArray(raw?.unplaced) ? raw.unplaced : []).map(str).filter(Boolean)

  const items = []
  for (let r of rawItems) {
    // Apple's model sometimes sends each item as a JSON string, or drops the
    // underscore from a kind ("noteadd"): accept both.
    if (typeof r === 'string') { try { r = JSON.parse(r) } catch { /* reported below */ } }
    if (r && typeof r === 'object' && !KINDS.has(r.kind)) {
      const k = KIND_BY_LETTERS[String(r.kind || '').toLowerCase().replace(/[^a-z]/g, '')]
      if (k) r = { ...r, kind: k }
    }
    if (!r || !KINDS.has(r.kind)) {
      unplaced.push(`(not understood) ${JSON.stringify(r).slice(0, 200)}`)
      continue
    }
    const item = { key: nextKey(), kind: r.kind }
    for (const [k, v] of Object.entries(r)) if (k !== 'kind') item[k] = str(v)
    items.push(item)
  }

  // With a spoken journal cue, the entry is your own words after the cue; the
  // AI's journal item only adds a mood and themes.
  if (context.journalText) mergeCueJournal(items, context.journalText)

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

    case 'food_add': {
      fixDate('date', today)
      fixChoice('meal_type', MEAL_TYPES, guessMeal())
      if (!item.food_name) { item.problem = 'Which food?'; break }
      if (!item.edited) applyFoodList(item)
      for (const k of ['quantity', 'calories', 'protein', 'fat', 'carbs']) item[k] = num(item[k])
      if (!item.quantity) item.quantity = '1'
      if (!item.calories) item.problem = 'How many calories? Tap to add.'
      break
    }

    case 'exercise_add': {
      fixDate('date', today)
      const lib = findExercise(item.name)
      if (lib && !item.edited) { item.name = lib.name; item.category = lib.category }
      fixChoice('category', EXERCISE_CATEGORIES, lib?.category || 'Other')
      for (const k of ['sets', 'weight_kg', 'duration_min']) item[k] = num(item[k])
      item.reps = str(item.reps).replace(/[^0-9,x ]/gi, '').replace(/\s+/g, '')
      if (!item.name) item.problem = 'Which exercise?'
      else if (!item.sets && !item.reps && !item.duration_min) item.problem = 'Add sets and reps, or minutes.'
      break
    }

    case 'meditation_add':
      fixDate('date', today)
      fixChoice('type', MEDITATION_TYPES, 'Other')
      item.minutes = num(item.minutes)
      if (!item.minutes) item.problem = 'How many minutes?'
      break

    case 'journal_add':
      fixDate('date', today)
      fixChoice('mood', MOODS, '')
      item.themes = str(item.themes)
      if (!item.text) item.problem = 'Empty entry'
      break

    default:
      item.problem = 'Unknown kind'
  }

  item.ticked = !item.problem && !startUnticked
  return item
}

const num = v => {
  const n = parseFloat(str(v).replace(/[^0-9.]/g, ''))
  return Number.isFinite(n) && n > 0 ? String(Math.round(n * 10) / 10) : ''
}

function guessMeal() {
  const h = new Date().getHours()
  if (h < 11) return 'Breakfast'
  if (h < 16) return 'Lunch'
  if (h < 21) return 'Dinner'
  return 'Snack'
}

// Uses the app's food list (the one the Food tab searches) when the food is on
// it: its calories and macros, scaled to the amount. Otherwise the AI's estimate stays.
function applyFoodList(item) {
  const name = item.food_name.toLowerCase()
  const match = indianFoods.find(f => f.name.toLowerCase() === name)
    || indianFoods.find(f => f.name.toLowerCase().replace(/\s*\(.*\)/, '') === name)
  if (!match) { item.source = 'estimate'; return }
  const qty = parseFloat(item.quantity) || 1
  const sameUnit = !item.unit || item.unit.toLowerCase().replace(/s$/, '') === match.unit.toLowerCase()
  item.food_name = match.name
  item.health = match.health || ''
  if (!sameUnit) { item.source = 'estimate'; return }
  const ratio = qty / (match.quantity || 1)
  item.unit = match.unit
  item.calories = String(Math.round(match.calories * ratio))
  item.protein = String(Math.round(match.protein * ratio))
  item.fat = String(Math.round(match.fat * ratio))
  item.carbs = String(Math.round(match.carbs * ratio))
  item.source = 'list'
}

function mergeCueJournal(items, journalText) {
  const journals = items.filter(i => i.kind === 'journal_add')
  const head = journalText.slice(0, 40).toLowerCase()
  const main = journals[0] || { key: nextKey(), kind: 'journal_add', date: '', mood: '', themes: '' }
  main.text = journalText
  main.fromCue = true
  // Drop other journal items that just repeat the cued entry.
  for (const j of journals.slice(1)) {
    const t = cleanSpeech(j.text).slice(0, 40).toLowerCase()
    if (!t || journalText.toLowerCase().includes(t) || head.includes(t)) items.splice(items.indexOf(j), 1)
  }
  if (!journals.length) items.push(main)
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
