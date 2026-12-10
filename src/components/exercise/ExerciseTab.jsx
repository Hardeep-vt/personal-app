import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '../../context/useAuth'
import { getRows, appendRow, updateRow, softDeleteRow, EXERCISE_HEADERS } from '../../services/sheets'
import { SHEETS, WHOOP_CLIENT_ID } from '../../config'
import {
  isWhoopConnected, startWhoopAuth, disconnectWhoop,
  fetchWhoopWorkouts, fetchWhoopRecovery, fetchWhoopSleep,
} from '../../services/whoop'
import { todayStr, addDays } from '../calendar/dateUtils'
import { EXERCISES, GROUPS, CATEGORIES, findExercise, searchExercises } from './exerciseLibrary'
import { categoryOf, exerciseMinutes, exerciseSummary } from '../health/activity'

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5)

const CATEGORY_STYLE = {
  Strength: 'text-emerald-400',
  Cardio: 'text-orange-400',
  Yoga: 'text-teal-300',
  Sports: 'text-sky-400',
  Other: 'text-gray-400',
}

function recoveryColor(score) {
  if (score >= 67) return 'text-emerald-400'
  if (score >= 34) return 'text-yellow-400'
  return 'text-red-400'
}

function dayLabel(date) {
  const t = todayStr()
  if (date === t) return 'Today'
  if (date === addDays(t, -1)) return 'Yesterday'
  return new Date(date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

const EMPTY_FORM = { name: '', category: 'Strength', mode: 'sets', duration_min: '', sets: '', reps: '', weight_kg: '', notes: '' }

export default function ExerciseTab() {
  const { spreadsheetId } = useAuth()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [sheet, setSheet] = useState(null) // null | { editing: row|null }
  const [selectedDate, setSelectedDate] = useState(todayStr())
  const [whoopConnected, setWhoopConnected] = useState(isWhoopConnected)
  const [whoopWorkouts, setWhoopWorkouts] = useState([])
  const [recovery, setRecovery] = useState(null)
  const [sleep, setSleep] = useState(null)
  const [whoopLoading, setWhoopLoading] = useState(false)
  const whoopEnabled = !!WHOOP_CLIENT_ID

  // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally run once on mount
  useEffect(() => { load() }, [])

  useEffect(() => {
    if (whoopConnected) loadWhoopData(selectedDate)
  }, [whoopConnected, selectedDate])

  async function load() {
    setLoading(true)
    try {
      setRows(await getRows(spreadsheetId, SHEETS.EXERCISE))
    } catch (e) { console.error(e) }
    setLoading(false)
  }

  async function loadWhoopData(date) {
    setWhoopLoading(true)
    try {
      const [workouts, rec, slp] = await Promise.all([
        fetchWhoopWorkouts(date),
        fetchWhoopRecovery(date),
        fetchWhoopSleep(date),
      ])
      setWhoopWorkouts(workouts)
      setRecovery(rec)
      setSleep(slp)
    } catch (e) {
      console.error('Whoop fetch error', e)
      if (e.message?.includes('Not connected')) setWhoopConnected(false)
    }
    setWhoopLoading(false)
  }

  async function handleDelete(row) {
    if (!window.confirm(`Delete ${row.name || row.exercise_type}? It goes to Trash.`)) return
    try {
      const all = await getRows(spreadsheetId, SHEETS.EXERCISE)
      const idx = all.findIndex(r => r.id === row.id)
      if (idx !== -1) await softDeleteRow(spreadsheetId, SHEETS.EXERCISE, idx, all[idx])
      setRows(prev => prev.filter(r => r.id !== row.id))
      setSheet(null)
    } catch (e) { console.error(e); alert('Delete failed. Try again.') }
  }

  async function handleSave(form, editing) {
    const base = editing || { id: uid(), date: selectedDate, source: 'manual', created_at: new Date().toISOString() }
    const next = {
      ...base,
      exercise_type: form.category, name: form.name.trim(),
      duration_min: form.duration_min, sets: form.sets, reps: form.reps, weight_kg: form.weight_kg, notes: form.notes,
    }
    const row = EXERCISE_HEADERS.map(h => next[h] ?? '')
    if (editing) {
      const all = await getRows(spreadsheetId, SHEETS.EXERCISE)
      const idx = all.findIndex(r => r.id === editing.id)
      if (idx === -1) throw new Error('That entry no longer exists.')
      await updateRow(spreadsheetId, SHEETS.EXERCISE, idx, row)
    } else {
      await appendRow(spreadsheetId, SHEETS.EXERCISE, row)
    }
    await load()
    setSheet(null)
  }

  function handleDisconnectWhoop() {
    if (!window.confirm('Disconnect Whoop?')) return
    disconnectWhoop()
    setWhoopConnected(false)
    setWhoopWorkouts([])
    setRecovery(null)
    setSleep(null)
  }

  const dayRows = rows.filter(r => r.date === selectedDate)
  const totals = useMemo(() => {
    const t = { Strength: 0, Cardio: 0, Yoga: 0, Sports: 0, Other: 0, sets: 0 }
    for (const r of dayRows) {
      const c = categoryOf(r)
      t[c] += parseFloat(r.duration_min) || 0
      t.sets += parseFloat(r.sets) || 0
    }
    return t
  }, [dayRows])
  // Recent distinct exercises, newest first, with their last values: one tap repeats them.
  const recent = useMemo(() => {
    const seen = new Map()
    for (const r of [...rows].reverse()) {
      const key = (r.name || r.exercise_type || '').toLowerCase()
      if (key && !seen.has(key)) seen.set(key, r)
    }
    return [...seen.values()].slice(0, 10)
  }, [rows])

  return (
    <div className="px-4 py-4">
      {/* Wellness banner */}
      {whoopConnected && (recovery || sleep) && (
        <div className="bg-gray-800 rounded-2xl px-4 py-3 mb-4 flex gap-4 items-center">
          {recovery?.score != null && (
            <div className="text-center flex-1">
              <div className={`text-2xl font-bold ${recoveryColor(recovery.score)}`}>{recovery.score}%</div>
              <div className="text-gray-500 text-xs">Recovery</div>
            </div>
          )}
          {recovery?.hrv != null && (
            <div className="text-center flex-1">
              <div className="text-2xl font-bold text-blue-400">{recovery.hrv}</div>
              <div className="text-gray-500 text-xs">HRV ms</div>
            </div>
          )}
          {recovery?.rhr != null && (
            <div className="text-center flex-1">
              <div className="text-2xl font-bold text-purple-400">{recovery.rhr}</div>
              <div className="text-gray-500 text-xs">RHR bpm</div>
            </div>
          )}
          {sleep?.score != null && (
            <div className="text-center flex-1">
              <div className="text-2xl font-bold text-indigo-400">{sleep.score}%</div>
              <div className="text-gray-500 text-xs">Sleep {sleep.total_hours && `${sleep.total_hours}h`}</div>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-1">
          <button onClick={() => setSelectedDate(addDays(selectedDate, -1))} className="text-gray-400 active:text-white px-2 py-1 text-lg">‹</button>
          <span className="text-white text-sm font-medium min-w-[92px] text-center">{dayLabel(selectedDate)}</span>
          <button onClick={() => setSelectedDate(addDays(selectedDate, 1))} className="text-gray-400 active:text-white px-2 py-1 text-lg">›</button>
        </div>
        {whoopEnabled && (
          whoopConnected ? (
            <button onClick={handleDisconnectWhoop} className="text-xs text-gray-500 active:text-gray-300">Whoop ✓</button>
          ) : (
            <button
              onClick={startWhoopAuth}
              className="text-xs bg-red-900/40 text-red-400 px-2.5 py-1 rounded-lg active:scale-95 transition-transform"
            >
              Connect Whoop
            </button>
          )
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4">
        <Stat value={totals.sets} unit="sets" label="Strength" color="text-emerald-400" />
        <Stat value={Math.round(totals.Cardio + totals.Sports)} unit="min" label="Cardio" color="text-orange-400" />
        <Stat value={Math.round(totals.Yoga)} unit="min" label="Yoga & stretch" color="text-teal-300" />
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="space-y-2">
          {dayRows.length === 0 && whoopWorkouts.length === 0 && (
            <p className="text-gray-600 text-sm text-center py-10">Nothing logged. Tap + or say it in Capture.</p>
          )}
          {dayRows.map(r => {
            const cat = categoryOf(r)
            const { estimated, minutes } = exerciseMinutes(r)
            return (
              <button key={r.id} onClick={() => setSheet({ editing: r })} className="w-full text-left bg-gray-800 rounded-xl px-4 py-3 active:bg-gray-700">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white font-medium text-sm truncate">{r.name || r.exercise_type}</span>
                  <span className={`text-[11px] shrink-0 ${CATEGORY_STYLE[cat]}`}>{cat}</span>
                </div>
                <div className="flex gap-2 mt-0.5 text-gray-400 text-xs flex-wrap">
                  <span>{exerciseSummary(r) || (estimated ? `≈${minutes} min` : '')}</span>
                  {r.source === 'voice' && <span className="text-gray-600">🎙️</span>}
                  {r.notes && <span className="text-gray-500 truncate">{r.notes}</span>}
                </div>
              </button>
            )
          })}
          {whoopLoading && (
            <div className="flex items-center gap-2 text-gray-600 text-xs px-1">
              <div className="w-3 h-3 border border-gray-600 border-t-transparent rounded-full animate-spin" />
              Loading Whoop data…
            </div>
          )}
          {whoopWorkouts.map(r => (
            <div key={r.id} className="bg-gray-800/60 rounded-xl px-4 py-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-red-400 bg-red-900/30 px-1.5 py-0.5 rounded">WHOOP</span>
                  <span className="text-white font-medium text-sm">{r.exercise_type}</span>
                </div>
                {r.duration_min && <span className="text-gray-400 text-sm">{r.duration_min} min</span>}
              </div>
              <div className="flex gap-3 mt-1 text-gray-500 text-xs flex-wrap">
                {r.strain && <span>Strain {r.strain}</span>}
                {r.avg_hr && <span>{r.avg_hr} bpm avg</span>}
              </div>
            </div>
          ))}
          {whoopWorkouts.length > 0 && (
            <p className="text-gray-600 text-[11px] px-1">Whoop workouts are shown for reference and not counted in the dashboard, so nothing is counted twice.</p>
          )}
        </div>
      )}

      {sheet && (
        <ExerciseSheet
          editing={sheet.editing}
          recent={recent}
          onCancel={() => setSheet(null)}
          onSave={handleSave}
          onDelete={handleDelete}
        />
      )}

      <button
        onClick={() => setSheet({ editing: null })}
        aria-label="Log exercise"
        className="fixed bottom-36 right-4 w-12 h-12 bg-emerald-600 text-white rounded-full text-2xl flex items-center justify-center shadow-lg active:scale-95 transition-transform"
      >
        +
      </button>
    </div>
  )
}

function Stat({ value, unit, label, color }) {
  return (
    <div className="bg-gray-800 rounded-xl px-2 py-2 text-center">
      <div className={`text-xl font-bold ${color}`}>{value}<span className="text-xs font-normal text-gray-500 ml-1">{unit}</span></div>
      <div className="text-gray-500 text-[11px]">{label}</div>
    </div>
  )
}

function formFromRow(r) {
  const lib = findExercise(r.name)
  const cat = categoryOf(r)
  return {
    name: r.name || r.exercise_type || '',
    category: cat,
    mode: lib?.mode || (r.sets || r.reps ? 'sets' : cat === 'Strength' ? 'sets' : 'time'),
    duration_min: r.duration_min || '', sets: r.sets || '', reps: r.reps || '', weight_kg: r.weight_kg || '', notes: r.notes || '',
  }
}

function ExerciseSheet({ editing, recent, onCancel, onSave, onDelete }) {
  const [form, setForm] = useState(() => (editing ? formFromRow(editing) : EMPTY_FORM))
  const [picked, setPicked] = useState(!!editing)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const inputCls = 'w-full bg-gray-800 text-white rounded-lg px-3 py-2.5 text-sm border border-gray-700 outline-none focus:border-emerald-500'

  function pick(ex, last) {
    setForm({
      ...EMPTY_FORM,
      name: ex.name, category: ex.category, mode: ex.mode,
      ...(last ? { sets: last.sets || '', reps: last.reps || '', weight_kg: last.weight_kg || '', duration_min: last.duration_min || '' } : {}),
    })
    setPicked(true)
  }

  function pickCustom() {
    setForm({ ...EMPTY_FORM, name: query.trim(), category: 'Other', mode: 'time' })
    setPicked(true)
  }

  async function submit(e) {
    e.preventDefault()
    if (!form.name.trim()) { setError('Give the exercise a name.'); return }
    if (!form.duration_min && !form.sets && !form.reps) { setError(form.mode === 'sets' ? 'Add sets and reps (or minutes).' : 'Add the minutes.'); return }
    setSaving(true)
    setError('')
    try { await onSave(form, editing) } catch (err) { setError(err.message || 'Save failed') }
    setSaving(false)
  }

  const results = searchExercises(query)
  const groupList = group ? EXERCISES.filter(e => e.group === group) : []

  return (
    <div className="fixed inset-0 bg-black/70 flex items-end z-50" onClick={onCancel}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} className="bg-gray-900 w-full rounded-t-2xl p-5 space-y-3 max-h-[88vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-white font-semibold text-base">{editing ? 'Edit exercise' : 'Log exercise'}</h2>
          <button type="button" onClick={onCancel} className="text-gray-400 text-sm">Cancel</button>
        </div>

        {!picked ? (
          <>
            <input autoFocus placeholder="Search: bench, incline walk, yoga…" value={query} onChange={e => setQuery(e.target.value)} className={inputCls} />
            {query.trim() ? (
              <div className="rounded-lg bg-gray-800 border border-gray-700 divide-y divide-gray-700">
                {results.map(ex => (
                  <button key={ex.name} type="button" onClick={() => pick(ex)} className="w-full text-left px-3 py-2.5 flex justify-between active:bg-gray-700">
                    <span className="text-white text-sm">{ex.name}</span>
                    <span className={`text-xs ${CATEGORY_STYLE[ex.category]}`}>{ex.group}</span>
                  </button>
                ))}
                <button type="button" onClick={pickCustom} className="w-full text-left px-3 py-2.5 text-emerald-400 text-sm active:bg-gray-700">
                  + Log "{query.trim()}" as a new exercise
                </button>
              </div>
            ) : (
              <>
                {recent.length > 0 && (
                  <div>
                    <div className="text-gray-500 text-xs mb-1.5">Repeat recent</div>
                    <div className="flex flex-wrap gap-1.5">
                      {recent.map(r => {
                        const lib = findExercise(r.name) || { name: r.name || r.exercise_type, category: categoryOf(r), mode: r.sets ? 'sets' : 'time' }
                        return (
                          <button key={r.id} type="button" onClick={() => pick(lib, r)} className="px-3 py-1.5 bg-gray-800 border border-gray-700 rounded-full text-xs text-white active:bg-gray-700">
                            {lib.name} <span className="text-gray-500">{exerciseSummary(r)}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
                <div>
                  <div className="text-gray-500 text-xs mb-1.5">Browse</div>
                  <div className="flex flex-wrap gap-1.5">
                    {GROUPS.map(g => (
                      <button key={g} type="button" onClick={() => setGroup(group === g ? null : g)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium ${group === g ? 'bg-emerald-600 text-white' : 'bg-gray-800 text-gray-400'}`}>
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
                {group && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {groupList.map(ex => (
                      <button key={ex.name} type="button" onClick={() => pick(ex)} className="text-left px-3 py-2 bg-gray-800 rounded-lg text-sm text-white active:bg-gray-700">
                        {ex.name}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <div className="flex items-center justify-between bg-gray-800 rounded-lg px-3 py-2">
              <input value={form.name} onChange={e => set('name', e.target.value)} className="bg-transparent text-white text-sm font-medium outline-none flex-1 min-w-0" />
              {!editing && <button type="button" onClick={() => { setPicked(false); setQuery('') }} className="text-gray-500 text-xs ml-2">Change</button>}
            </div>
            <div className="flex gap-1.5 flex-wrap">
              {CATEGORIES.map(c => (
                <button key={c} type="button" onClick={() => set('category', c)}
                  className={`px-3 py-1 rounded-full text-xs font-medium ${form.category === c ? 'bg-emerald-600 text-white' : 'bg-gray-800 text-gray-400'}`}>
                  {c === 'Yoga' ? 'Yoga & stretch' : c}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              {[['sets', 'Sets × reps'], ['time', 'Minutes']].map(([m, label]) => (
                <button key={m} type="button" onClick={() => set('mode', m)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-medium ${form.mode === m ? 'bg-gray-700 text-white' : 'bg-gray-800/60 text-gray-500'}`}>
                  {label}
                </button>
              ))}
            </div>
            {form.mode === 'sets' ? (
              <div className="grid grid-cols-3 gap-2">
                <NumField label="Sets" value={form.sets} onChange={v => set('sets', v)} />
                <NumField label="Reps" value={form.reps} onChange={v => set('reps', v)} text placeholder="12 or 12,10,8" />
                <NumField label="Weight (kg)" value={form.weight_kg} onChange={v => set('weight_kg', v)} />
              </div>
            ) : (
              <NumField label="Minutes" value={form.duration_min} onChange={v => set('duration_min', v)} />
            )}
            {form.mode === 'sets' && (
              <NumField label="Minutes (optional)" value={form.duration_min} onChange={v => set('duration_min', v)} />
            )}
            <input placeholder="Notes (optional)" value={form.notes} onChange={e => set('notes', e.target.value)} className={inputCls} />
            {error && <p className="text-red-400 text-sm">{error}</p>}
            <button type="submit" disabled={saving} className="w-full bg-emerald-600 text-white font-medium py-3 rounded-xl text-sm active:scale-95 transition-transform disabled:opacity-50">
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Add'}
            </button>
            {editing && (
              <button type="button" onClick={() => onDelete(editing)} className="w-full text-red-400 text-sm py-2">Delete</button>
            )}
          </>
        )}
      </form>
    </div>
  )
}

function NumField({ label, value, onChange, text, placeholder }) {
  return (
    <div>
      <label className="text-gray-500 text-xs mb-0.5 block">{label}</label>
      <input
        type={text ? 'text' : 'number'} inputMode={text ? 'text' : 'decimal'} step="any"
        placeholder={placeholder || '0'} value={value} onChange={e => onChange(e.target.value)}
        className="w-full bg-gray-800 text-white rounded-lg px-3 py-2.5 text-sm border border-gray-700 outline-none focus:border-emerald-500"
      />
    </div>
  )
}
