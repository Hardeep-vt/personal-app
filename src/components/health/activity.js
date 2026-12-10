// Shared sums for the Today dashboard and the Exercise and Meditate tabs.

import { findExercise, CATEGORIES } from '../exercise/exerciseLibrary'

// Rows logged before categories existed used these types.
const LEGACY_TYPES = { weights: 'Strength', 'walk/run': 'Cardio' }

// A strength exercise logged as sets × reps has no minutes. For the dashboard it
// counts as about this many minutes per set, rest included.
export const MINUTES_PER_SET = 3

export function categoryOf(row) {
  const t = String(row.exercise_type || '').trim()
  const known = CATEGORIES.find(c => c.toLowerCase() === t.toLowerCase())
  if (known) return known
  if (LEGACY_TYPES[t.toLowerCase()]) return LEGACY_TYPES[t.toLowerCase()]
  return findExercise(row.name)?.category || 'Other'
}

// { minutes, estimated } for one exercise row.
export function exerciseMinutes(row) {
  const mins = parseFloat(row.duration_min)
  if (mins > 0) return { minutes: mins, estimated: false }
  const sets = parseFloat(row.sets)
  if (sets > 0) return { minutes: sets * MINUTES_PER_SET, estimated: true }
  return { minutes: 0, estimated: false }
}

// The dashboard's three buckets. Yoga and stretching count with strength (body
// work), and sports with cardio.
export const BUCKETS = [
  { id: 'cardio', label: 'Cardio', color: 'bg-orange-400', text: 'text-orange-400', goal: 30 },
  { id: 'strength', label: 'Strength & yoga', color: 'bg-emerald-400', text: 'text-emerald-400', goal: 45 },
  { id: 'meditation', label: 'Meditation', color: 'bg-violet-400', text: 'text-violet-400', goal: 15 },
]

function bucketOf(category) {
  if (category === 'Cardio' || category === 'Sports') return 'cardio'
  if (category === 'Strength' || category === 'Yoga') return 'strength'
  return 'strength'
}

// Minutes per bucket for one date, plus how many strength sets were logged.
export function dayActivity(date, exerciseRows, meditationRows) {
  const out = { cardio: 0, strength: 0, meditation: 0, sets: 0, estimated: false, sessions: 0 }
  for (const r of exerciseRows) {
    if (r.date !== date) continue
    const { minutes, estimated } = exerciseMinutes(r)
    const b = bucketOf(categoryOf(r))
    out[b] += minutes
    if (estimated) out.estimated = true
    out.sets += parseFloat(r.sets) || 0
  }
  for (const m of meditationRows) {
    if (m.date !== date) continue
    out.meditation += parseFloat(m.duration_min) || 0
    out.sessions += 1
  }
  for (const k of ['cardio', 'strength', 'meditation']) out[k] = Math.round(out[k])
  return out
}

// Days in a row with at least one meditation, ending today (or yesterday, so the
// streak doesn't drop to 0 before you've had a chance to sit today).
export function meditationStreak(rows, today, addDays) {
  const days = new Set(rows.filter(r => parseFloat(r.duration_min) > 0).map(r => r.date))
  let d = days.has(today) ? today : addDays(today, -1)
  let n = 0
  while (days.has(d)) { n++; d = addDays(d, -1) }
  return n
}

// "3 × 12 @ 40 kg · 10 min" or "30 min"
export function exerciseSummary(r) {
  const parts = []
  if (r.sets || r.reps) {
    let p = r.sets && r.reps ? `${r.sets} × ${r.reps}` : r.sets ? `${r.sets} sets` : `${r.reps} reps`
    if (r.weight_kg) p += ` @ ${r.weight_kg} kg`
    parts.push(p)
  } else if (r.weight_kg) parts.push(`${r.weight_kg} kg`)
  if (r.duration_min) parts.push(`${r.duration_min} min`)
  return parts.join(' · ')
}

export { MEDITATION_TYPES } from '../capture/itemTypes'
