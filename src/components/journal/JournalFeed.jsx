import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '../../context/useAuth'
import { getRows, appendRow, updateRow, softDeleteRow, JOURNAL_LOG_HEADERS } from '../../services/sheets'
import { SHEETS } from '../../config'
import { todayStr, addDays } from '../calendar/dateUtils'
import JournalTab from './JournalTab'

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
const MOODS = { 1: '😞', 2: '😕', 3: '😐', 4: '🙂', 5: '😄' }

function dayLabel(date) {
  const t = todayStr()
  if (date === t) return 'Today'
  if (date === addDays(t, -1)) return 'Yesterday'
  return new Date(date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: date.slice(0, 4) === t.slice(0, 4) ? undefined : 'numeric' })
}

function timeOf(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

// Life > Journal: written entries (mostly from voice Capture) and, one tap away,
// the daily Check-in trackers that used to be called Journal.
export default function JournalFeed() {
  const [view, setView] = useState('entries')
  return (
    <div>
      <div className="flex gap-2 px-4 pt-3">
        {[['entries', '📔 Entries'], ['checkin', '✔︎ Check-in']].map(([id, label]) => (
          <button key={id} onClick={() => setView(id)}
            className={`flex-1 py-1.5 rounded-lg text-sm font-medium ${view === id ? 'bg-gray-700 text-white' : 'bg-gray-800/60 text-gray-500'}`}>
            {label}
          </button>
        ))}
      </div>
      {view === 'entries' ? <Entries /> : <JournalTab />}
    </div>
  )
}

function Entries() {
  const { spreadsheetId } = useAuth()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(null)
  const [editing, setEditing] = useState(null) // row | {} for new | null

  // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally run once on mount
  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    try { setRows(await getRows(spreadsheetId, SHEETS.JOURNAL_LOG)) } catch (e) { console.error(e) }
    setLoading(false)
  }

  async function save(form, existing) {
    const t = new Date().toISOString()
    if (existing?.id) {
      const all = await getRows(spreadsheetId, SHEETS.JOURNAL_LOG)
      const idx = all.findIndex(r => r.id === existing.id)
      if (idx === -1) throw new Error('That entry no longer exists.')
      const next = { ...all[idx], ...form, updated_at: t }
      await updateRow(spreadsheetId, SHEETS.JOURNAL_LOG, idx, JOURNAL_LOG_HEADERS.map(h => next[h] ?? ''))
    } else {
      const next = { id: uid(), created_at: t, updated_at: t, source: 'typed', capture_id: '', ...form }
      await appendRow(spreadsheetId, SHEETS.JOURNAL_LOG, JOURNAL_LOG_HEADERS.map(h => next[h] ?? ''))
    }
    setEditing(null)
    await load()
  }

  async function remove(row) {
    if (!window.confirm('Delete this entry? It goes to Trash.')) return
    try {
      const all = await getRows(spreadsheetId, SHEETS.JOURNAL_LOG)
      const idx = all.findIndex(r => r.id === row.id)
      if (idx !== -1) await softDeleteRow(spreadsheetId, SHEETS.JOURNAL_LOG, idx, all[idx])
      setRows(prev => prev.filter(r => r.id !== row.id))
      setEditing(null)
    } catch (e) { console.error(e); alert('Delete failed. Try again.') }
  }

  const days = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = rows
      .filter(r => r.text && (!q || r.text.toLowerCase().includes(q) || (r.themes || '').toLowerCase().includes(q)))
      .sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at))
    const out = []
    for (const r of list) {
      if (out.at(-1)?.date !== r.date) out.push({ date: r.date, entries: [] })
      out.at(-1).entries.push(r)
    }
    return out
  }, [rows, query])

  return (
    <div className="px-4 py-3">
      <input
        placeholder="Search entries or themes…" value={query} onChange={e => setQuery(e.target.value)}
        className="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm border border-gray-700 outline-none focus:border-amber-500 mb-3"
      />
      {loading ? (
        <div className="flex justify-center py-12"><div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : days.length === 0 ? (
        <p className="text-gray-600 text-sm text-center py-10">
          {query ? 'No entries match.' : 'No entries yet. In Capture, say "Journal" and then talk about your day, or tap + to write one.'}
        </p>
      ) : (
        <div className="space-y-4">
          {days.map(day => (
            <div key={day.date}>
              <div className="text-gray-500 text-xs font-semibold uppercase tracking-wider mb-1.5">{dayLabel(day.date)}</div>
              <div className="space-y-2">
                {day.entries.map(r => {
                  const isOpen = open === r.id
                  return (
                    <div key={r.id} className="bg-gray-800 rounded-xl px-4 py-3">
                      <button onClick={() => setOpen(isOpen ? null : r.id)} className="w-full text-left">
                        <div className="flex items-center gap-2 text-xs text-gray-500 mb-1">
                          {r.mood && <span className="text-base leading-none">{MOODS[r.mood] || ''}</span>}
                          <span>{timeOf(r.created_at)}</span>
                          {r.source === 'voice' && <span>🎙️</span>}
                          {r.themes && <span className="text-amber-400/80 truncate">{r.themes.split(',').map(t => `#${t.trim()}`).join(' ')}</span>}
                        </div>
                        <p className={`text-gray-100 text-sm whitespace-pre-wrap ${isOpen ? '' : 'line-clamp-4'}`}>{r.text}</p>
                      </button>
                      {isOpen && (
                        <div className="flex gap-4 mt-2">
                          <button onClick={() => setEditing(r)} className="text-amber-400 text-xs font-medium">Edit</button>
                          <button onClick={() => remove(r)} className="text-gray-500 text-xs active:text-red-400">Delete</button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && <EntrySheet entry={editing} onCancel={() => setEditing(null)} onSave={save} />}

      <button
        onClick={() => setEditing({})}
        aria-label="Write an entry"
        className="fixed bottom-36 right-4 w-12 h-12 bg-amber-600 text-white rounded-full text-2xl flex items-center justify-center shadow-lg active:scale-95 transition-transform"
      >
        +
      </button>
    </div>
  )
}

function EntrySheet({ entry, onCancel, onSave }) {
  const [form, setForm] = useState({ date: entry.date || todayStr(), text: entry.text || '', mood: entry.mood || '', themes: entry.themes || '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const inputCls = 'w-full bg-gray-800 text-white rounded-lg px-3 py-2.5 text-sm border border-gray-700 outline-none focus:border-amber-500'

  async function submit(e) {
    e.preventDefault()
    if (!form.text.trim()) { setError('Write something first.'); return }
    setSaving(true)
    try { await onSave({ ...form, text: form.text.trim() }, entry) } catch (err) { setError(err.message || 'Save failed'); setSaving(false) }
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-end z-50" onClick={onCancel}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} className="bg-gray-900 w-full rounded-t-2xl p-5 space-y-3 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-white font-semibold text-base">{entry.id ? 'Edit entry' : 'New entry'}</h2>
          <button type="button" onClick={onCancel} className="text-gray-400 text-sm">Cancel</button>
        </div>
        <input type="date" value={form.date} onChange={e => set('date', e.target.value)} className={inputCls} />
        <textarea value={form.text} onChange={e => set('text', e.target.value)} rows={8} autoFocus={!entry.id} placeholder="How was today?" className={`${inputCls} resize-none`} />
        <div>
          <label className="text-gray-500 text-xs mb-1 block">Mood (optional)</label>
          <div className="flex gap-1.5">
            {['1', '2', '3', '4', '5'].map(n => (
              <button key={n} type="button" onClick={() => set('mood', form.mood === n ? '' : n)}
                className={`flex-1 py-1.5 rounded-lg text-lg ${form.mood === n ? 'bg-amber-600' : 'bg-gray-800'}`}>{MOODS[n]}</button>
            ))}
          </div>
        </div>
        <input placeholder="Themes, comma separated (optional)" value={form.themes} onChange={e => set('themes', e.target.value)} className={inputCls} />
        {error && <p className="text-red-400 text-sm">{error}</p>}
        <button type="submit" disabled={saving} className="w-full bg-amber-600 text-white font-medium py-3 rounded-xl text-sm active:scale-95 transition-transform disabled:opacity-50">
          {saving ? 'Saving…' : 'Save'}
        </button>
      </form>
    </div>
  )
}
