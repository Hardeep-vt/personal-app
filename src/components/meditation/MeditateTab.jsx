import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '../../context/useAuth'
import { getRows, appendRow, softDeleteRow, MEDITATION_HEADERS } from '../../services/sheets'
import { SHEETS } from '../../config'
import { todayStr, addDays, toDateStr } from '../calendar/dateUtils'
import { meditationStreak, MEDITATION_TYPES } from '../health/activity'

const PRESETS = [null, 5, 10, 15, 20] // null = free flow
const TIMER_KEY = 'meditation_timer_v1'
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5)

// The timer is a start time saved on the phone, not a running count, so it stays
// right if the screen locks or the app is closed mid-session. It makes no sound.
function loadTimer() {
  try { return JSON.parse(localStorage.getItem(TIMER_KEY) || 'null') } catch { return null }
}

function clock(totalSec) {
  const s = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

function hhmm(d) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function dayLabel(date) {
  const t = todayStr()
  if (date === t) return 'Today'
  if (date === addDays(t, -1)) return 'Yesterday'
  return new Date(date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

export default function MeditateTab() {
  const { spreadsheetId } = useAuth()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [timer, setTimerState] = useState(loadTimer) // { startedAt, target } | null
  const [preset, setPreset] = useState(null)
  const [now, setNow] = useState(() => Date.now())
  const [logSheet, setLogSheet] = useState(null) // prefilled form | null

  // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally run once on mount
  useEffect(() => { load() }, [])

  useEffect(() => {
    if (!timer) return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [timer])

  function setTimer(t) {
    setTimerState(t)
    if (t) localStorage.setItem(TIMER_KEY, JSON.stringify(t))
    else localStorage.removeItem(TIMER_KEY)
  }

  async function load() {
    setLoading(true)
    try { setRows(await getRows(spreadsheetId, SHEETS.MEDITATION)) } catch (e) { console.error(e) }
    setLoading(false)
  }

  function start() {
    const t = Date.now()
    setNow(t)
    setTimer({ startedAt: t, target: preset })
  }

  function finish() {
    const started = new Date(timer.startedAt)
    const minutes = Math.max(1, Math.round((Date.now() - timer.startedAt) / 60000))
    setLogSheet({ date: toDateStr(started), start_time: hhmm(started), duration_min: String(minutes), type: 'Breath', feeling: '', notes: '', source: 'timer' })
  }

  function cancelTimer() {
    if (!window.confirm('Stop without saving this session?')) return
    setTimer(null)
  }

  async function save(form) {
    const next = { id: uid(), ...form, created_at: new Date().toISOString() }
    await appendRow(spreadsheetId, SHEETS.MEDITATION, MEDITATION_HEADERS.map(h => next[h] ?? ''))
    if (form.source === 'timer') setTimer(null)
    setLogSheet(null)
    await load()
  }

  async function remove(row) {
    if (!window.confirm(`Delete this ${row.duration_min} min session? It goes to Trash.`)) return
    try {
      const all = await getRows(spreadsheetId, SHEETS.MEDITATION)
      const idx = all.findIndex(r => r.id === row.id)
      if (idx !== -1) await softDeleteRow(spreadsheetId, SHEETS.MEDITATION, idx, all[idx])
      setRows(prev => prev.filter(r => r.id !== row.id))
    } catch (e) { console.error(e); alert('Delete failed. Try again.') }
  }

  const today = todayStr()
  const stats = useMemo(() => {
    const week = new Set(Array.from({ length: 7 }, (_, i) => addDays(today, -i)))
    return {
      streak: meditationStreak(rows, today, addDays),
      weekMin: Math.round(rows.filter(r => week.has(r.date)).reduce((s, r) => s + (parseFloat(r.duration_min) || 0), 0)),
      todayMin: Math.round(rows.filter(r => r.date === today).reduce((s, r) => s + (parseFloat(r.duration_min) || 0), 0)),
    }
  }, [rows, today])
  const history = useMemo(
    () => [...rows].sort((a, b) => (b.date + b.start_time + b.created_at).localeCompare(a.date + a.start_time + a.created_at)).slice(0, 40),
    [rows],
  )

  const elapsed = timer ? (now - timer.startedAt) / 1000 : 0
  const remaining = timer?.target ? timer.target * 60 - elapsed : null

  return (
    <div className="px-4 py-4">
      {/* Timer */}
      <div className="bg-gray-800/70 rounded-2xl px-4 py-6 mb-4 text-center">
        {timer ? (
          <>
            <div className="text-gray-500 text-xs mb-1">
              {timer.target ? (remaining > 0 ? `${timer.target} min session` : `${timer.target} min reached, keep going or finish`) : 'Free flow'}
            </div>
            <div className={`text-6xl font-light tabular-nums ${remaining != null && remaining <= 0 ? 'text-violet-300' : 'text-white'}`}>
              {remaining != null && remaining > 0 ? clock(remaining) : clock(elapsed)}
            </div>
            {remaining != null && remaining > 0 && <div className="text-gray-600 text-xs mt-1">{clock(elapsed)} so far</div>}
            <div className="flex gap-2 mt-6">
              <button onClick={cancelTimer} className="flex-1 bg-gray-700 text-gray-300 py-3 rounded-xl text-sm">Cancel</button>
              <button onClick={finish} className="flex-[2] bg-violet-600 text-white py-3 rounded-xl text-base font-medium active:scale-95 transition-transform">Finish</button>
            </div>
          </>
        ) : (
          <>
            <div className="text-6xl font-light text-gray-500 tabular-nums">{preset ? `${preset}:00` : '0:00'}</div>
            <div className="flex gap-1.5 justify-center mt-5">
              {PRESETS.map(p => (
                <button key={String(p)} onClick={() => setPreset(p)}
                  className={`px-3 py-1.5 rounded-full text-sm font-medium ${preset === p ? 'bg-violet-600 text-white' : 'bg-gray-700 text-gray-400'}`}>
                  {p ? `${p}m` : 'Free'}
                </button>
              ))}
            </div>
            <button onClick={start} className="w-full bg-violet-600 text-white py-3.5 rounded-xl text-base font-medium mt-5 active:scale-95 transition-transform">
              Start
            </button>
            <p className="text-gray-600 text-[11px] mt-2">Silent: no sounds. It keeps time even if the screen locks.</p>
          </>
        )}
      </div>

      <button onClick={() => setLogSheet({ date: today, start_time: '', duration_min: '', type: 'Breath', feeling: '', notes: '', source: 'manual' })}
        className="w-full bg-gray-800 text-violet-300 py-2.5 rounded-xl text-sm font-medium mb-4 active:bg-gray-700">
        + Log a session I already did
      </button>

      <div className="grid grid-cols-3 gap-2 mb-4">
        <MiniStat value={stats.todayMin} unit="min" label="Today" />
        <MiniStat value={stats.weekMin} unit="min" label="Last 7 days" />
        <MiniStat value={stats.streak} unit={stats.streak === 1 ? 'day' : 'days'} label="Streak" />
      </div>

      {loading ? (
        <div className="flex justify-center py-8"><div className="w-6 h-6 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : history.length === 0 ? (
        <p className="text-gray-600 text-sm text-center py-6">No sessions yet.</p>
      ) : (
        <div className="space-y-1.5">
          {history.map(r => (
            <div key={r.id} className="bg-gray-800 rounded-xl px-4 py-2.5 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="text-white text-sm"><span className="font-medium">{r.duration_min} min</span> <span className="text-gray-400">{r.type}</span></div>
                <div className="text-gray-500 text-xs truncate">
                  {dayLabel(r.date)}{r.start_time ? ` · ${r.start_time}` : ''}{r.feeling ? ` · felt ${r.feeling}/5` : ''}{r.source === 'voice' ? ' · 🎙️' : ''}{r.notes ? ` · ${r.notes}` : ''}
                </div>
              </div>
              <button onClick={() => remove(r)} aria-label="Delete" className="text-gray-600 active:text-red-400 text-base px-1">🗑</button>
            </div>
          ))}
        </div>
      )}

      {logSheet && <LogSheet initial={logSheet} onCancel={() => setLogSheet(null)} onSave={save} />}
    </div>
  )
}

function MiniStat({ value, unit, label }) {
  return (
    <div className="bg-gray-800 rounded-xl px-2 py-2 text-center">
      <div className="text-xl font-bold text-violet-300">{value}<span className="text-xs font-normal text-gray-500 ml-1">{unit}</span></div>
      <div className="text-gray-500 text-[11px]">{label}</div>
    </div>
  )
}

function LogSheet({ initial, onCancel, onSave }) {
  const [form, setForm] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const inputCls = 'w-full bg-gray-800 text-white rounded-lg px-3 py-2.5 text-sm border border-gray-700 outline-none focus:border-violet-500'

  async function submit(e) {
    e.preventDefault()
    if (!(parseFloat(form.duration_min) > 0)) { setError('How many minutes?'); return }
    setSaving(true)
    try { await onSave(form) } catch (err) { setError(err.message || 'Save failed'); setSaving(false) }
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-end z-50" onClick={onCancel}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} className="bg-gray-900 w-full rounded-t-2xl p-5 space-y-3 max-h-[88vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-white font-semibold text-base">{initial.source === 'timer' ? 'Nice. Save this session?' : 'Log a session'}</h2>
          <button type="button" onClick={onCancel} className="text-gray-400 text-sm">{initial.source === 'timer' ? 'Back' : 'Cancel'}</button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="text-gray-500 text-xs mb-0.5 block">Minutes</label>
            <input type="number" inputMode="decimal" value={form.duration_min} onChange={e => set('duration_min', e.target.value)} className={inputCls} autoFocus={initial.source !== 'timer'} />
          </div>
          <div>
            <label className="text-gray-500 text-xs mb-0.5 block">Date</label>
            <input type="date" value={form.date} onChange={e => set('date', e.target.value)} className={`${inputCls} px-2`} />
          </div>
          <div>
            <label className="text-gray-500 text-xs mb-0.5 block">Start</label>
            <input type="time" value={form.start_time} onChange={e => set('start_time', e.target.value)} className={`${inputCls} px-2`} />
          </div>
        </div>
        <div>
          <label className="text-gray-500 text-xs mb-1 block">Type</label>
          <div className="flex gap-1.5 flex-wrap">
            {MEDITATION_TYPES.map(t => (
              <button key={t} type="button" onClick={() => set('type', t)}
                className={`px-3 py-1 rounded-full text-xs font-medium ${form.type === t ? 'bg-violet-600 text-white' : 'bg-gray-800 text-gray-400'}`}>{t}</button>
            ))}
          </div>
        </div>
        <div>
          <label className="text-gray-500 text-xs mb-1 block">How do you feel? (optional)</label>
          <div className="flex gap-1.5">
            {['1', '2', '3', '4', '5'].map(n => (
              <button key={n} type="button" onClick={() => set('feeling', form.feeling === n ? '' : n)}
                className={`flex-1 py-1.5 rounded-lg text-sm font-medium ${form.feeling === n ? 'bg-violet-600 text-white' : 'bg-gray-800 text-gray-400'}`}>{n}</button>
            ))}
          </div>
        </div>
        <input placeholder="Note (optional)" value={form.notes} onChange={e => set('notes', e.target.value)} className={inputCls} />
        {error && <p className="text-red-400 text-sm">{error}</p>}
        <button type="submit" disabled={saving} className="w-full bg-violet-600 text-white font-medium py-3 rounded-xl text-sm active:scale-95 transition-transform disabled:opacity-50">
          {saving ? 'Saving…' : 'Save'}
        </button>
      </form>
    </div>
  )
}
